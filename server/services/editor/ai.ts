import { and, count, eq, gte, lt, or, sql } from "drizzle-orm";
import { db, lock } from "@/server/db/index";
import { aiJobs } from "@/server/db/schema";
import { getConfig } from "../settings/config";
import { decrypt, hash } from "@/server/security/crypto";
import { requireThat, Problem } from "@/server/http/problem";
import { shanghaiDay } from "@/utils/shanghai-day";
import type { User } from "@/server/auth/session";
import { isAdmin } from "@/server/auth/permissions";
import { readAICompletion } from "./ai-stream";
import { prepareResumeAgent } from "./agents/resume-agent";
import { prepareTemplateGenerationAgent } from "./agents/template-generation-agent";
import type { TemplateGenerationRequest } from "@/features/templates/config/generation";
import type { EditorAgentInput, EditorAITask } from "./agents/types";

/** AI 服务入口选项，包含经用户确认的任务材料、配置版本和流式回调。 */
type AIOptions = Omit<EditorAgentInput, "task" | "text" | "streaming"> & {
  expectedRevision?: string;
  signal?: AbortSignal;
  onChunk?: (text: string) => void;
  templateRequest?: TemplateGenerationRequest;
};

/** 五分钟后回收失联预留，晚于模板请求的四分钟超时。 */
const aiReservationMs = 300000;

/** 统一查询当天仍占个人次数的任务，失败与过期预留可再次使用。 */
function dailyAIJobs(user: User, day: string, reservationCutoff: Date) {
  return and(eq(aiJobs.day, day), eq(aiJobs.userId, user.id), or(
    eq(aiJobs.status, "success"),
    and(eq(aiJobs.status, "reserved"), gte(aiJobs.createdAt, reservationCutoff)),
  ));
}

/** 返回会员对应的每日任务上限；管理员只受平台预算约束。 */
function dailyAILimit(user: User, quotas: Awaited<ReturnType<typeof getConfig>>["quotas"]) {
  return isAdmin(user.wallet) ? null : user.vip ? quotas.vipAI : quotas.freeAI;
}

/** 读取当前账号的共享 AI 余额，生成时仍由事务重新校验。 */
export async function getDailyAIQuota(user: User) {
  const { quotas } = await getConfig();
  const limit = dailyAILimit(user, quotas);
  if (limit === null) return { limit, remaining: null };
  const [row] = await db().select({ used: count() }).from(aiJobs)
    .where(dailyAIJobs(user, shanghaiDay(), new Date(Date.now() - aiReservationMs)));
  return { limit, remaining: Math.max(0, limit - row.used) };
}

/** 按任务配置提交 AI 请求，整篇翻译、生成和续改共用平台配额及用量记录。 */
export async function runAI(
  user: User,
  task: EditorAITask,
  text: string,
  {
    expectedRevision,
    context,
    targetLanguage,
    refinement,
    writingMode,
    inline,
    signal,
    documentBlocks,
    selectionBlocks,
    onChunk,
    templateRequest,
  }: AIOptions,
) {
  const config = await getConfig(),
    route = config.ai[task];
  requireThat(
    route.enabled && route.endpoint && route.apiKey,
    503,
    "该 AI 任务尚未配置",
  );
  const inputLength = documentBlocks
    ? documentBlocks.reduce(
        (sum, block) =>
          sum +
          block.reduce((length, fragment) => length + fragment.text.length, 0),
        0,
      )
    : text.length +
      (context?.length ?? 0) +
      (inline?.instruction?.length ?? 0) +
      (refinement
        ? refinement.suggestion.length + refinement.instruction.length
        : 0);
  requireThat(
    text.trim() && inputLength <= route.inputLimit,
    400,
    `请输入内容，最多 ${route.inputLimit} 字符`,
  );
  requireThat(
    !expectedRevision || expectedRevision === hash(JSON.stringify(route)),
    409,
    "AI 配置已更新，请重新确认服务商和发送范围",
  );
  // Agent 按请求选择 Skill，额度预估使用实际发送的规则、材料和片段编号。
  const outputLimit = templateRequest ? config.ai.polish.templateOutputLimit : route.outputLimit;
  const agent = templateRequest ? prepareTemplateGenerationAgent(templateRequest, outputLimit) : prepareResumeAgent(
    {
      task,
      text,
      context,
      targetLanguage,
      refinement,
      writingMode,
      inline,
      documentBlocks,
      selectionBlocks,
      streaming: !!onChunk,
    },
    route.prompt,
  );
  const { estimatedInput } = agent;
  const reserve = estimatedInput + outputLimit;
  const cost =
    (estimatedInput * route.inputRate) / 1e6 +
    (outputLimit * route.outputRate) / 1e6;
  const job = await db().transaction(async (tx) => {
    await lock(tx, "ai:budget");
    const day = shanghaiDay();
    const reservationCutoff = new Date(Date.now() - aiReservationMs);
    await tx
      .update(aiJobs)
      .set({
        status: "failed",
        tokens: sql.raw('"reservedTokens"'),
        cost: sql.raw('"reservedCost"'),
      })
      .where(
        and(
          eq(aiJobs.status, "reserved"),
          // 模板允许最多四分钟完成，预留任务在五分钟后才视为失联。
          lt(aiJobs.createdAt, reservationCutoff),
        ),
      );
    // 管理员沿用后台身份判定，只跳过个人次数检查，调用仍计入平台预算。
    const limit = dailyAILimit(user, config.quotas);
    if (limit !== null) {
      const [mine] = await tx.select({ used: count() }).from(aiJobs)
        .where(dailyAIJobs(user, day, reservationCutoff));
      requireThat(
        mine.used < limit,
        429,
        "今日 AI 次数已用完",
        "AI_DAILY_QUOTA",
      );
    }
    const all = await tx.select().from(aiJobs).where(eq(aiJobs.day, day));
    const tokens = all.reduce(
      (s, j) => s + (j.status === "reserved" ? j.reservedTokens : j.tokens),
      0,
    );
    const spent = all.reduce(
      (s, j) => s + Number(j.status === "reserved" ? j.reservedCost : j.cost),
      0,
    );
    requireThat(
      all.length < config.budget.calls &&
        tokens + reserve <= config.budget.tokens &&
        spent + cost <= config.budget.cost,
      429,
      "平台今日 AI 预算已达上限",
    );
    const [j] = await tx
      .insert(aiJobs)
      .values({
        userId: user.id,
        day,
        task,
        reservedTokens: reserve,
        reservedCost: String(cost),
      })
      .returning();
    return j;
  });
  const timeout = AbortSignal.timeout(templateRequest ? 240000 : 90000);
  try {
    // 客户端连接断开时尝试终止上游；若上游已开始计费，仍按原有规则保留预算记录。
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    // 额度预留后由 Agent 调用模型，并在登记成功前验收返回的正文。
    const result = await agent.run(
      async (messages) => {
        const result = await fetch(
          `${route.endpoint.replace(/\/$/, "")}/chat/completions`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${decrypt(route.apiKey)}`,
            },
            body: JSON.stringify({
              model: route.model,
              messages,
              max_tokens: outputLimit,
              // 模板在服务端累积 SSE，及时读取上游数据后再校验整份设计。
              stream: !!onChunk || !!templateRequest,
              ...(templateRequest && new URL(route.endpoint).hostname === "api.siliconflow.cn" && {
                // SiliconFlow 的结构化创作关闭推理，避免默认高强度思考耗尽等待时间。
                enable_thinking: false,
                thinking_budget: 1024,
                response_format: { type: "json_object" },
              }),
            }),
            signal: requestSignal,
          },
        );
        requireThat(result.ok, 502, "AI 服务调用失败，请稍后重试");
        const streaming = !!result.headers.get("content-type")?.includes("text/event-stream");
        if (streaming)
          requireThat(result.body, 502, "AI 服务没有返回可读取的响应。");
        const data =
          streaming && result.body
            ? await readAICompletion(result.body, (text) => onChunk?.(text))
            : await result.json();
        requestSignal.throwIfAborted();
        return {
          output: data.choices?.[0]?.message?.content,
          finishReason: data.choices?.[0]?.finish_reason,
          streaming,
          usage: data.usage,
        };
      },
    );

    const { output, translations, completion } = result;
    // 兼容只返回 JSON 的服务商，Agent 确认完整后再发送正文。
    const { usage, streaming } = completion;
    if (onChunk && !streaming) onChunk(output);
    const input = Number(usage?.prompt_tokens ?? estimatedInput);
    const out = Number(
      usage?.completion_tokens ??
        (streaming ? outputLimit : output.length),
    );
    requireThat(
      Number.isSafeInteger(input) &&
        input >= 0 &&
        Number.isSafeInteger(out) &&
        out >= 0 &&
        input + out < 10000000,
      502,
      "AI 返回用量无效",
    );
    await db()
      .update(aiJobs)
      .set({
        status: "success",
        tokens: input + out,
        cost: String((input * route.inputRate + out * route.outputRate) / 1e6),
      })
      .where(eq(aiJobs.id, job.id));
    return {
      id: job.id,
      task,
      provider: route.name,
      ...("template" in result ? { template: result.template } : translations ? { translations } : { text: output }),
    };
  } catch (error) {
    await db()
      .update(aiJobs)
      .set({ status: "failed", tokens: reserve, cost: String(cost) })
      .where(eq(aiJobs.id, job.id));
    if (error instanceof Problem) throw error;
    if (timeout.aborted) throw new Problem(504, "AI 服务响应超时，本次不扣账户次数，请稍后重试。", "AI_TIMEOUT");
    if (signal?.aborted) throw new Problem(499, "AI 生成已停止，本次不扣账户次数。", "AI_CANCELLED");
    if (error instanceof SyntaxError) throw new Problem(502, "AI 服务返回了无效数据，本次不扣账户次数。", "AI_RESPONSE_INVALID");
    throw new Problem(502, "AI 服务连接中断，本次不扣账户次数，请稍后重试。", "AI_CONNECTION_FAILED");
  }
}
