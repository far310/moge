import { translationLanguages } from "@/features/resume/translation/translation";
import { inlineImprovements, inlineTones } from "@/features/editor/ai/inline-actions";
import { z } from "zod";
import { body } from "@/server/http/body";
import { runAI } from "@/server/services/editor/ai";
import { json, str, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 校验并提交简历 AI 任务。 未命中时交给后续路由处理。 */
export async function aiRoute(
  { request, route, method }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  if (route === "ai" && method === "POST") {
    const b = z
      .object({
        task: z.enum(["diagnose", "polish", "translate"]),
        text: str,
        consent: z.literal(true),
        revision: z.string().length(64),
        targetLanguage: z.enum(translationLanguages).optional(),
        // 正文生成与选区改写沿用润色通道配置；续改可以保留原来的任务选项。
        writingMode: z.enum(["continue", "ask"]).optional(),
        inline: z.object({
          improvement: z.enum(inlineImprovementsKeys()).optional(),
          tone: z.enum(inlineToneKeys()).optional(),
          instruction: z.string().trim().min(1).max(1000).optional(),
        }).optional(),
        // 追加修改沿用原任务的服务配置，只接收可见建议和手动输入的短要求。
        refinement: z.object({ suggestion: z.string().trim().min(1).max(150000), instruction: z.string().trim().min(1).max(1000) }).optional(),
      })
      .refine((input) => (!input.refinement || input.task !== "diagnose")
        && (!input.writingMode || (input.task === "polish" && !input.targetLanguage && !input.inline?.improvement))
        && (!input.inline || (input.task === "polish"
          && (input.inline.improvement === "custom") === !!input.inline.instruction
          && (input.inline.tone ? !!input.writingMode || !!input.inline.improvement : input.inline.improvement !== "tone"))))
      .parse(await body(request));
    return json(
      await runAI(
        user,
        b.task,
        b.text
          .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
          .replace(/<img\b[^>]*>/gi, "")
          .replace(/data:image\/[^\s"'<>]+/gi, ""),
        b.revision,
        b.task === "translate" ? b.targetLanguage : undefined,
        b.refinement,
        b.writingMode,
        b.inline,
        request.signal,
      ),
    );
  }
}

/** 从共享选项对象提取路由校验使用的改写白名单。 */
function inlineImprovementsKeys() {
  return Object.keys(inlineImprovements) as (keyof typeof inlineImprovements)[];
}

/** 从共享语气标签提取路由校验使用的语气白名单。 */
function inlineToneKeys() {
  return Object.keys(inlineTones) as (keyof typeof inlineTones)[];
}
