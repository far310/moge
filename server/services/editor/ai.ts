import { and, eq, sql, lt } from "drizzle-orm";
import { db, lock } from "@/server/db/index";
import { aiJobs } from "@/server/db/schema";
import { getConfig } from "../settings/config";
import { decrypt, hash } from "@/server/security/crypto";
import { requireThat, Problem } from "@/server/http/problem";
import { shanghaiDay } from "@/utils/shanghai-day";
import type { User } from "@/server/auth/session";
import type { TranslationLanguage } from "@/features/resume/translation/translation";
export async function runAI(
  user: User,
  task: "diagnose" | "polish" | "translate",
  text: string,
  expectedRevision?: string,
  targetLanguage?: TranslationLanguage,
) {
  const config = await getConfig(),
    route = config.ai[task];
  requireThat(
    route.enabled && route.endpoint && route.apiKey,
    503,
    "该 AI 任务尚未配置",
  );
  requireThat(
    text.trim() && text.length <= route.inputLimit,
    400,
    `请输入内容，最多 ${route.inputLimit} 字符`,
  );
  requireThat(
    !expectedRevision || expectedRevision === hash(JSON.stringify(route)),
    409,
    "AI 配置已更新，请重新确认服务商和发送范围",
  );
  const day = shanghaiDay();
  const reserve = text.length + route.prompt.length + route.outputLimit;
  const cost =
    ((text.length + route.prompt.length) * route.inputRate) / 1e6 +
    (route.outputLimit * route.outputRate) / 1e6;
  const job = await db().transaction(async (tx) => {
    await lock(tx, "ai:budget");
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
          lt(aiJobs.createdAt, new Date(Date.now() - 180000)),
        ),
      );
    const mine = await tx
      .select()
      .from(aiJobs)
      .where(and(eq(aiJobs.day, day), eq(aiJobs.userId, user.id)));
    requireThat(
      mine.filter((j) => j.status !== "failed").length <
        (user.vip ? config.quotas.vipAI : config.quotas.freeAI),
      429,
      "今日 AI 次数已用完",
    );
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
  try {
    const instruction =
      task === "diagnose"
        ? "诊断简历并给出具体建议，不输出替换全文。"
        : task === "polish"
          ? "润色输入内容，只返回替换用的 Markdown，不添加代码围栏。"
          : `将输入内容${targetLanguage ? `翻译为${targetLanguage}` : "翻译"}，保留 Markdown 格式，只返回替换文本。`;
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
          messages: [
            { role: "system", content: `${route.prompt}\n${instruction}` },
            { role: "user", content: text },
          ],
          max_tokens: route.outputLimit,
          stream: false,
        }),
        signal: AbortSignal.timeout(90000),
      },
    );
    requireThat(result.ok, 502, "AI 服务调用失败，请稍后重试");
    const data = await result.json();
    const output = data.choices?.[0]?.message?.content;
    requireThat(
      typeof output === "string" && output.trim() && output.length <= 150000,
      502,
      "AI 没有返回有效内容",
    );
    const input = Number(
      data.usage?.prompt_tokens ?? text.length + route.prompt.length,
    );
    const out = Number(data.usage?.completion_tokens ?? output.length);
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
    return { id: job.id, text: output, task, provider: route.name };
  } catch (error) {
    await db()
      .update(aiJobs)
      .set({ status: "failed", tokens: reserve, cost: String(cost) })
      .where(eq(aiJobs.id, job.id));
    throw error instanceof Problem
      ? error
      : new Problem(502, "AI 服务未完成，本次不扣账户次数");
  }
}
