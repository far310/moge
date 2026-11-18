import { createPublicClient, http, erc20Abi, parseUnits } from "viem";
import { desc, eq, sql } from "drizzle-orm";
import { db, lock } from "@/server/db/index";
import { configs, audit } from "@/server/db/schema";
import { decrypt, encrypt, hash } from "@/server/security/crypto";
import { Problem, requireThat } from "@/server/http/problem";
import { configSchema } from "@/features/admin/settings/schema";
import type { PlatformConfig } from "@/types/business/admin/settings";
// Use a timestamp generated after the advisory lock, not transaction-start now().
// A waiting transaction may otherwise create a version older than its predecessor.
const configCreatedAt = sql`(select greatest(clock_timestamp(), coalesce(max(created_at) + interval '1 millisecond', clock_timestamp())) from moge.configs)`;
export async function getConfig() {
  const [r] = await db()
    .select()
    .from(configs)
    .where(eq(configs.published, true))
    .orderBy(desc(configs.createdAt))
    .limit(1);
  return r ? configSchema.parse(r.value) : configSchema.parse({});
}
export function publicConfig(c: PlatformConfig) {
  return {
    ...c,
    payment: { ...c.payment, rpc: undefined },
    ai: Object.fromEntries(
      Object.entries(c.ai).map(([k, v]) => [
        k,
        {
          enabled: v.enabled,
          name: v.name,
          inputLimit: v.inputLimit,
          revision: hash(JSON.stringify(v)),
        },
      ]),
    ),
  };
}
export function masked(c: PlatformConfig) {
  return {
    ...c,
    ai: Object.fromEntries(
      Object.entries(c.ai).map(([k, v]) => [
        k,
        { ...v, apiKey: v.apiKey ? "••••••••" : "" },
      ]),
    ),
  };
}
function prepareConfig(raw: unknown, current: PlatformConfig) {
  const c = configSchema.parse(raw);
  for (const task of ["diagnose", "polish", "translate"] as const) {
    const r = c.ai[task];
    r.apiKey =
      r.apiKey === "••••••••" ? current.ai[task].apiKey : encrypt(r.apiKey);
    if (r.enabled) {
      requireThat(
        r.endpoint && r.model && r.apiKey,
        400,
        "AI 地址、模型和密钥必填",
      );
      validateURL(r.endpoint);
    }
  }
  if (c.payment.enabled) {
    requireThat(
      c.payment.rpc &&
        c.payment.token &&
        c.payment.recipient &&
        Number(c.payment.amount) > 0,
      400,
      "请完整配置支付信息",
    );
    requireThat(
      [1, 8453, 42161, 10, 137].includes(c.payment.chainId),
      400,
      "首版支持 Ethereum、Base、Arbitrum、Optimism、Polygon",
    );
    requireThat(
      ["USDC", "USDT", "DAI", "USDS"].includes(c.payment.symbol.toUpperCase()),
      400,
      "请选择支持的稳定币 USDC / USDT / DAI / USDS",
    );
    requireThat(
      (c.payment.amount.split(".")[1]?.length || 0) <= c.payment.decimals &&
        parseUnits(c.payment.amount, c.payment.decimals) > 0n,
      400,
      "金额精度与代币不匹配",
    );
  }
  if (c.payment.rpc) validateURL(c.payment.rpc);
  return c;
}
export async function saveConfig(
  raw: unknown,
  wallet: string,
  baseId?: string,
) {
  return db().transaction(async (tx) => {
    await lock(tx, "config");
    const [base] = baseId
      ? await tx.select().from(configs).where(eq(configs.id, baseId))
      : await tx
          .select()
          .from(configs)
          .where(eq(configs.published, true))
          .limit(1);
    if (baseId) requireThat(base, 404, "原配置版本不存在");
    const c = prepareConfig(raw, configSchema.parse(base?.value || {}));
    const [saved] = await tx
      .insert(configs)
      .values({ value: c, createdAt: configCreatedAt })
      .returning();
    await tx
      .insert(audit)
      .values({ actor: wallet, action: "config.draft", target: saved.id });
    return saved.id;
  });
}
export async function configWorkspace() {
  const rows = await db()
    .select()
    .from(configs)
    .orderBy(desc(configs.createdAt), desc(configs.id))
    .limit(30);
  const published =
    rows.find((r) => r.published) ||
    (
      await db()
        .select()
        .from(configs)
        .where(eq(configs.published, true))
        .limit(1)
    )[0];
  const head = rows[0];
  return {
    headId: head?.id || null,
    publishedId: published?.id || null,
    current: masked(configSchema.parse(published?.value || {})),
    draft:
      head && !head.published
        ? { ...head, value: masked(configSchema.parse(head.value)) }
        : null,
    secretChanges: Object.fromEntries(
      (["diagnose", "polish", "translate"] as const).map((task) => [
        task,
        configSchema.parse(head?.value || {}).ai[task].apiKey !==
          configSchema.parse(published?.value || {}).ai[task].apiKey,
      ]),
    ),
    versions: rows.map((r) => ({
      ...r,
      value: masked(configSchema.parse(r.value)),
    })),
  };
}
export async function saveConfigSection(
  section: "ai" | "billing",
  raw: unknown,
  expectedHead: string | null,
  wallet: string,
) {
  return db().transaction(async (tx) => {
    await lock(tx, "config");
    const [head] = await tx
      .select()
      .from(configs)
      .orderBy(desc(configs.createdAt), desc(configs.id))
      .limit(1);
    requireThat(
      (head?.id || null) === expectedHead,
      409,
      "平台草稿已在其他页面更新。请重新载入并对比，当前输入仍保留。",
      "CONFIG_CONFLICT",
    );
    const base = configSchema.parse(head?.value || {});
    const input = configSchema.parse(raw);
    const value =
      section === "ai"
        ? {
            ...base,
            ai: input.ai,
            budget: input.budget,
            quotas: {
              ...base.quotas,
              freeAI: input.quotas.freeAI,
              vipAI: input.quotas.vipAI,
            },
          }
        : {
            ...base,
            ai: masked(base).ai,
            payment: input.payment,
            sharing: input.sharing,
            credits: input.credits,
            quotas: {
              ...input.quotas,
              freeAI: base.quotas.freeAI,
              vipAI: base.quotas.vipAI,
            },
          };
    const c = prepareConfig(value, base);
    const [saved] = await tx
      .insert(configs)
      .values({ value: c, createdAt: configCreatedAt })
      .returning();
    await tx.insert(audit).values({
      actor: wallet,
      action: "config.draft",
      target: saved.id,
      detail: { section },
    });
    return saved.id;
  });
}
export async function rollbackConfig(
  id: string,
  wallet: string,
  expectedHead?: string | null,
) {
  return db().transaction(async (tx) => {
    await lock(tx, "config");
    const [head] = await tx
      .select()
      .from(configs)
      .orderBy(desc(configs.createdAt), desc(configs.id))
      .limit(1);
    if (expectedHead !== undefined)
      requireThat(
        (head?.id || null) === expectedHead,
        409,
        "草稿已更新，请刷新后重试",
        "CONFIG_CONFLICT",
      );
    const [old] = await tx.select().from(configs).where(eq(configs.id, id));
    requireThat(old, 404, "配置不存在");
    const [draft] = await tx
      .insert(configs)
      .values({ value: old.value, tested: false, createdAt: configCreatedAt })
      .returning();
    await tx.insert(audit).values({
      actor: wallet,
      action: "config.rollback-draft",
      target: draft.id,
      detail: { from: id },
    });
    return draft.id;
  });
}
function validateURL(value: string) {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new Problem(400, "服务地址无效");
  }
  requireThat(
    u.protocol === "https:" ||
      (process.env.NODE_ENV !== "production" && u.protocol === "http:"),
    400,
    "生产服务地址必须使用 HTTPS",
  );
  requireThat(!u.username && !u.password, 400, "请勿在服务地址中嵌入凭据");
}
export async function log(
  actor: string,
  action: string,
  target: string,
  detail?: unknown,
) {
  await db().insert(audit).values({ actor, action, target, detail });
}
export async function testConfig(id: string) {
  const [r] = await db().select().from(configs).where(eq(configs.id, id));
  requireThat(r, 404, "配置不存在");
  await db().update(configs).set({ tested: false }).where(eq(configs.id, id));
  const c = configSchema.parse(r.value);
  if (c.payment.enabled) {
    const response = await fetch(c.payment.rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "eth_chainId",
        params: [],
        id: 1,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    requireThat(
      Number.parseInt(data.result, 16) === c.payment.chainId,
      400,
      "RPC 链与配置不符",
    );
    const client = createPublicClient({
      transport: http(c.payment.rpc, { timeout: 10000 }),
    });
    const [precision, symbol] = await Promise.all([
      client.readContract({
        abi: erc20Abi,
        address: c.payment.token as "0x",
        functionName: "decimals",
      }),
      client.readContract({
        abi: erc20Abi,
        address: c.payment.token as "0x",
        functionName: "symbol",
      }),
    ]);
    requireThat(
      precision === c.payment.decimals &&
        symbol.toUpperCase() === c.payment.symbol.toUpperCase(),
      400,
      "代币精度或符号与链上合约不符",
    );
  }
  for (const route of Object.values(c.ai)) {
    if (!route.enabled) continue;
    const res = await fetch(`${route.endpoint.replace(/\/$/, "")}/models`, {
      headers: { Authorization: `Bearer ${decrypt(route.apiKey)}` },
      signal: AbortSignal.timeout(10000),
    });
    requireThat(res.ok, 400, "AI 服务连接测试失败");
    const data = await res.json();
    requireThat(
      Array.isArray(data.data) &&
        data.data.some((m: { id: string }) => m.id === route.model),
      400,
      "AI 服务未返回所配置模型",
    );
    const probe = await fetch(
      route.endpoint.replace(/\/$/, "") + "/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + decrypt(route.apiKey),
        },
        body: JSON.stringify({
          model: route.model,
          messages: [{ role: "user", content: "Reply OK." }],
          max_tokens: 16,
          stream: false,
        }),
        signal: AbortSignal.timeout(30000),
      },
    );
    requireThat(probe.ok, 400, "AI 对话接口测试失败");
    const result = await probe.json();
    requireThat(
      typeof result.choices?.[0]?.message?.content === "string",
      400,
      "AI 返回格式不兼容",
    );
  }
  await db().update(configs).set({ tested: true }).where(eq(configs.id, id));
}
export async function publishConfig(
  id: string,
  wallet: string,
  expectedHead?: string | null,
) {
  await db().transaction(async (tx) => {
    await lock(tx, "config");
    const [r] = await tx.select().from(configs).where(eq(configs.id, id));
    if (expectedHead !== undefined) {
      const [head] = await tx
        .select()
        .from(configs)
        .orderBy(desc(configs.createdAt), desc(configs.id))
        .limit(1);
      requireThat(
        head?.id === expectedHead && id === expectedHead,
        409,
        "草稿已更新，请重新测试最新版本",
        "CONFIG_CONFLICT",
      );
    }
    requireThat(r?.tested, 400, "请先测试该配置");
    await tx
      .update(configs)
      .set({ published: false })
      .where(eq(configs.published, true));
    await tx.update(configs).set({ published: true }).where(eq(configs.id, id));
    await tx
      .insert(audit)
      .values({ actor: wallet, action: "config.publish", target: id });
  });
}
