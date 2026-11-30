import {
  createPublicClient,
  http,
  erc20Abi,
  parseUnits,
  type Address,
} from "viem";
import { desc, eq, sql } from "drizzle-orm";
import { db, lock } from "@/server/db/index";
import { configs, audit } from "@/server/db/schema";
import { decrypt, encrypt, hash } from "@/server/security/crypto";
import { Problem, requireThat } from "@/server/http/problem";
import { configSchema } from "@/features/admin/settings/schema";
import { paymentChains } from "@/config/payment-chains";
import { paymentSymbols } from "@/features/admin/settings/payment-presets";
import type { PlatformConfig } from "@/types/business/admin/settings";
/** 锁内生成版本时间，避免并发事务等待后写入较早的时间戳。 */
const configCreatedAt = sql`(select greatest(clock_timestamp(), coalesce(max(created_at) + interval '1 millisecond', clock_timestamp())) from moge.configs)`;

/** 只读取当前生效配置，历史草稿不会作为保存基线。 */
async function activeConfig(
  executor: Pick<ReturnType<typeof db>, "select"> = db(),
) {
  const [row] = await executor
    .select()
    .from(configs)
    .where(eq(configs.published, true))
    .orderBy(desc(configs.createdAt), desc(configs.id))
    .limit(1);
  return row;
}

/** 读取业务当前使用的系统配置，首次保存前使用默认值。 */
export async function getConfig() {
  return configSchema.parse((await activeConfig())?.value ?? {});
}

/** 管理端读取生效配置和并发保存所需的版本标识，密钥仅返回遮罩。 */
export async function systemConfig() {
  const row = await activeConfig();
  return {
    revision: row?.id ?? null,
    current: masked(configSchema.parse(row?.value ?? {})),
  };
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
/** 合并结果落库前检查配置格式，并从当前版本保留遮罩密钥。 */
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
    // 收款网络和代币范围与后台选项一致。
    requireThat(
      paymentChains.some(({ id }) => id === c.payment.chainId),
      400,
      `请选择支持的收款网络：${paymentChains.map(({ name }) => name).join("、")}`,
    );
    requireThat(
      paymentSymbols.some(
        (symbol) => symbol === c.payment.symbol.toUpperCase(),
      ),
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
/** 保存指定分区并直接生效；链上校验在加锁前执行，写入时再次确认版本。 */
export async function saveConfigSection(
  section: "ai" | "billing",
  raw: unknown,
  expectedRevision: string | null,
  wallet: string,
) {
  const online = await activeConfig();
  requireRevision(online?.id ?? null, expectedRevision);
  const base = configSchema.parse(online?.value ?? {});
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
  const config = prepareConfig(value, base);
  await validateChangedConnections(config, base);

  return db().transaction(async (tx) => {
    await lock(tx, "config");
    const latest = await activeConfig(tx);
    requireRevision(latest?.id ?? null, expectedRevision);
    await tx
      .update(configs)
      .set({ published: false })
      .where(eq(configs.published, true));
    const [saved] = await tx
      .insert(configs)
      .values({ value: config, published: true, createdAt: configCreatedAt })
      .returning({ id: configs.id });
    await tx.insert(audit).values({
      actor: wallet,
      action: "config.save",
      target: saved.id,
      detail: { section },
    });
    return { revision: saved.id, current: masked(config) };
  });
}

/** 旧标签页与并发保存都必须基于最新生效版本；冲突时由页面保留输入。 */
function requireRevision(actual: string | null, expected: string | null) {
  requireThat(
    actual === expected,
    409,
    "系统配置已在其他页面更新。当前输入已保留，请重新载入后核对并保存。",
    "CONFIG_CONFLICT",
  );
}

/** 校验新启用或修改过的外部连接，配额和提示词改动不重复探测。 */
async function validateChangedConnections(
  config: PlatformConfig,
  base: PlatformConfig,
) {
  const p = config.payment;
  const old = base.payment;
  if (
    p.enabled &&
    (!old.enabled ||
      (["rpc", "chainId", "token", "symbol", "decimals"] as const).some(
        (key) => p[key] !== old[key],
      ))
  ) {
    const client = createPublicClient({
      transport: http(p.rpc, { timeout: 10000, retryCount: 0 }),
    });
    const [chainId, decimals, symbol] = await Promise.all([
      client.getChainId(),
      client.readContract({
        abi: erc20Abi,
        address: p.token as Address,
        functionName: "decimals",
      }),
      client.readContract({
        abi: erc20Abi,
        address: p.token as Address,
        functionName: "symbol",
      }),
    ]).catch(() => {
      throw new Problem(400, "无法读取收款 RPC 或代币合约，请检查网络与地址。");
    });
    requireThat(chainId === p.chainId, 400, "RPC 链与配置不符");
    requireThat(
      decimals === p.decimals &&
        symbol.toUpperCase() === p.symbol.toUpperCase(),
      400,
      "代币精度或符号与链上合约不符",
    );
  }

  for (const task of ["diagnose", "polish", "translate"] as const) {
    const route = config.ai[task];
    const previous = base.ai[task];
    if (
      !route.enabled ||
      (previous.enabled &&
        route.endpoint === previous.endpoint &&
        route.model === previous.model &&
        decrypt(route.apiKey) === decrypt(previous.apiKey))
    )
      continue;

    // 验证模型列表，不发送会产生推理费用的测试对话。
    const data = await fetch(route.endpoint.replace(/\/$/, "") + "/models", {
      headers: { Authorization: `Bearer ${decrypt(route.apiKey)}` },
      signal: AbortSignal.timeout(10000),
    })
      .then((response) => {
        requireThat(response.ok, 400, "AI 服务连接失败");
        return response.json();
      })
      .catch(() => {
        throw new Problem(400, "AI 服务连接失败，请检查服务地址和密钥。");
      });
    requireThat(
      Array.isArray(data.data) &&
        data.data.some((model: { id: string }) => model?.id === route.model),
      400,
      "AI 服务未返回所配置模型",
    );
  }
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
/** 从所选网络的已知公共节点读取自定义代币精度，只接受支付 schema 支持的范围。 */
export async function readPaymentTokenDecimals(
  chainId: number,
  token: Address,
) {
  const chain = paymentChains.find(({ id }) => id === chainId);
  requireThat(chain, 400, "请选择支持的收款网络");
  const client = createPublicClient({
    chain,
    transport: http(undefined, { timeout: 5000, retryCount: 0 }),
  });
  const [actualChainId, decimals] = await Promise.all([
    client.getChainId(),
    client.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "decimals",
    }),
  ]);
  requireThat(actualChainId === chainId, 502, "RPC 链与配置不符");
  requireThat(decimals <= 18, 400, "收款代币最多支持 18 位精度");
  return { decimals };
}
