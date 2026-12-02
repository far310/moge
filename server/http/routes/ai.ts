import { translationLanguages } from "@/features/resume/translation/translation";
import { translationBlocksSchema } from "@/features/resume/translation/document-protocol";
import { usesSelectionContext } from "@/features/editor/ai/selection-context";
import {
  inlineImprovements,
  inlineTones,
} from "@/features/editor/ai/inline-actions";
import { z } from "zod";
import { body } from "@/server/http/body";
import { getDailyAIQuota, runAI } from "@/server/services/editor/ai";
import { aiStreamType, type AIStreamEvent } from "@/features/editor/ai/stream";
import { Problem } from "@/server/http/problem";
import { templateGenerationRequest } from "@/features/templates/config/generation";
import { json, str, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 校验并提交简历 AI 任务。 未命中时交给后续路由处理。 */
export async function aiRoute(
  { request, route, method }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  // 所有生成入口读取同一账号余额，客户端无法自行计次或重置次数。
  if (route === "ai/quota" && method === "GET")
    return json(await getDailyAIQuota(user));
  if (route === "ai/generate-template" && method === "POST") {
    const { revision, consent: _consent, ...input } = templateGenerationRequest.extend({
      consent: z.literal(true),
      revision: z.string().length(64),
    }).parse(await body(request));
    // 生成模板沿用平台润色通道的服务商、额度、超时和用量记录。
    return json(await runAI(user, "polish", [input.role, input.brief].join("\n"), {
      expectedRevision: revision,
      signal: request.signal,
      templateRequest: input,
    }));
  }
  if (route === "ai/translate-document" && method === "POST") {
    const input = z
      .strictObject({
        blocks: translationBlocksSchema,
        consent: z.literal(true),
        revision: z.string().length(64),
        targetLanguage: z.enum(translationLanguages),
      })
      .parse(await body(request));
    // 整篇翻译只接收正文片段，避免把版式、图片和整个 Markdown 交给模型。
    return json(
      await runAI(user, "translate", JSON.stringify(input.blocks), {
        expectedRevision: input.revision,
        targetLanguage: input.targetLanguage,
        signal: request.signal,
        documentBlocks: input.blocks,
      }),
    );
  }
  if (route === "ai" && method === "POST") {
    const b = z
      .object({
        task: z.enum(["diagnose", "polish", "translate"]),
        text: str,
        // 整份简历正文与选区分别传入，仅供润色和扩写参考。
        context: str.trim().min(1).optional(),
        consent: z.literal(true),
        revision: z.string().length(64),
        targetLanguage: z.enum(translationLanguages).optional(),
        // 正文生成与选区改写沿用润色通道配置；续改可以保留原来的任务选项。
        writingMode: z.enum(["continue", "ask"]).optional(),
        // 多片段选区复用整篇翻译的编号校验，模型只看到可替换的文字。
        selectionBlocks: translationBlocksSchema.optional(),
        inline: z
          .object({
            improvement: z.enum(inlineImprovementsKeys()).optional(),
            tone: z.enum(inlineToneKeys()).optional(),
            instruction: z.string().trim().min(1).max(1000).optional(),
          })
          .optional(),
        // 追加修改沿用原任务的服务配置，只接收可见建议和手动输入的短要求。
        refinement: z
          .object({
            suggestion: z.string().trim().min(1).max(150000),
            instruction: z.string().trim().min(1).max(1000),
          })
          .optional(),
      })
      .refine(
        (input) =>
          (!input.context || usesSelectionContext(input.inline?.improvement)) &&
          (!input.refinement || input.task !== "diagnose") &&
          (!input.selectionBlocks || (!input.writingMode && input.task !== "diagnose")) &&
          (!input.writingMode ||
            (input.task === "polish" &&
              !input.targetLanguage &&
              !input.inline?.improvement)) &&
          (!input.inline ||
            (input.task === "polish" &&
              (input.inline.improvement === "custom") ===
                !!input.inline.instruction &&
              (input.inline.tone
                ? !!input.writingMode || !!input.inline.improvement
                : input.inline.improvement !== "tone"))),
      )
      .parse(await body(request));
    /** 两种响应共用任务校验、额度预留与模型调用。 */
    function generate(signal: AbortSignal, onChunk?: (text: string) => void) {
      return runAI(
        user,
        b.task,
        (b.selectionBlocks?.map((block) => block.map(({ text }) => text).join(" ")).join("\n") ?? b.text)
          .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
          .replace(/<img\b[^>]*>/gi, "")
          .replace(/data:image\/[^\s"'<>]+/gi, ""),
        {
          expectedRevision: b.revision,
          targetLanguage: b.task === "translate" ? b.targetLanguage : undefined,
          refinement: b.refinement,
          writingMode: b.writingMode,
          selectionBlocks: b.selectionBlocks,
          inline: b.inline,
          context: b.context,
          signal,
          onChunk,
        },
      );
    }
    if (
      b.task !== "diagnose" &&
      request.headers.get("accept")?.includes(aiStreamType)
    )
      return streamAIResponse(request.signal, generate);
    return json(await generate(request.signal));
  }
}

/** 将正文片段转为同源 SSE；关闭面板或连接时同步终止上游读取。 */
function streamAIResponse(
  requestSignal: AbortSignal,
  generate: (
    signal: AbortSignal,
    onChunk: (text: string) => void,
  ) => Promise<unknown>,
) {
  const cancelled = new AbortController();
  const signal = AbortSignal.any([requestSignal, cancelled.signal]);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      /** 仅在连接有效时写出一条完整事件。 */
      function send(event: AIStreamEvent) {
        if (!signal.aborted)
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
      }
      void generate(signal, (text) => send({ type: "delta", text }))
        .then(() => send({ type: "done" }))
        .catch((cause: unknown) => {
          const error =
            cause instanceof Problem
              ? cause
              : new Problem(502, "AI 服务未完成，请重试。");
          send({
            type: "error",
            message: error.message,
            status: error.status,
            code: error.code,
          });
        })
        .finally(() => {
          if (!cancelled.signal.aborted) controller.close();
        });
    },
    cancel() {
      cancelled.abort();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": `${aiStreamType}; charset=utf-8`,
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

/** 从共享选项对象提取路由校验使用的改写白名单。 */
function inlineImprovementsKeys() {
  return Object.keys(inlineImprovements) as (keyof typeof inlineImprovements)[];
}

/** 从共享语气标签提取路由校验使用的语气白名单。 */
function inlineToneKeys() {
  return Object.keys(inlineTones) as (keyof typeof inlineTones)[];
}
