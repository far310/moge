import { and, eq, gt, lt, sql } from "drizzle-orm";
import { createPublicClient, http } from "viem";
import { parseSiweMessage } from "viem/siwe";
import { db, lock } from "./db";
import { grantInitial } from "./services/credits";
import { nonces, sessions, users } from "./db/schema";
import { hash, token, platformOrigin, requireThat, isAdmin } from "./core";
import { getConfig } from "./config";
export type User = typeof users.$inferSelect;
export function cookie(request: Request, name: string) {
  return (
    request.headers
      .get("cookie")
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(`${name}=`))
      ?.slice(name.length + 1) || ""
  );
}
export const sessionCookie = (value: string, age = 604800) =>
  `moge_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
export async function currentUser(request: Request): Promise<User | null> {
  const raw = cookie(request, "moge_session");
  if (!raw) return null;
  return userFromSession(raw);
}
export async function userFromSession(raw: string) {
  const [r] = await db()
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hash(raw)), gt(sessions.expiresAt, new Date())));
  return r?.user ?? null;
}
export async function mustUser(request: Request) {
  const u = await currentUser(request);
  requireThat(u, 401, "请先用钱包签名登录");
  return u;
}
export async function mustAdmin(request: Request) {
  const u = await mustUser(request);
  requireThat(isAdmin(u.wallet), 403, "仅平台管理员可访问");
  return u;
}
export async function challenge(request: Request) {
  const client = hash(
    request.headers.get("x-forwarded-for")?.split(",")[0] || "local",
  );
  const id = token(),
    nonce = token().replace(/[^a-zA-Z0-9]/g, "");
  await db().transaction(async (tx) => {
    await lock(tx, `nonce:${client}`);
    const recent = await tx
      .select()
      .from(nonces)
      .where(
        and(
          sql`${nonces.id} like ${`${client}:%`}`,
          gt(nonces.expiresAt, new Date()),
        ),
      );
    requireThat(recent.length < 20, 429, "请求过于频繁，请稍后重试");
    await tx.delete(nonces).where(lt(nonces.expiresAt, new Date()));
    await tx
      .insert(nonces)
      .values({
        id: `${client}:${id}`,
        nonce,
        expiresAt: new Date(Date.now() + 300000),
      });
  });
  return {
    id: `${client}:${id}`,
    nonce,
    domain: new URL(platformOrigin()).host,
    uri: platformOrigin(),
    issuedAt: new Date().toISOString(),
    expirationTime: new Date(Date.now() + 300000).toISOString(),
  };
}
export async function verifyLogin(
  id: string,
  message: string,
  signature: `0x${string}`,
) {
  const [n] = await db()
    .update(nonces)
    .set({ attempts: sql`${nonces.attempts}+1` })
    .where(
      and(
        eq(nonces.id, id),
        gt(nonces.expiresAt, new Date()),
        lt(nonces.attempts, 5),
      ),
    )
    .returning();
  requireThat(n, 401, "登录挑战已失效，请重新签名");
  const parsed = parseSiweMessage(message);
  requireThat(
    parsed.address &&
      parsed.chainId &&
      parsed.nonce === n.nonce &&
      parsed.domain === new URL(platformOrigin()).host &&
      parsed.uri === platformOrigin() &&
      parsed.version === "1",
    401,
    "签名内容与当前站点不匹配",
  );
  requireThat(
    parsed.expirationTime &&
      parsed.expirationTime.getTime() <= n.expiresAt.getTime() + 2000 &&
      parsed.expirationTime.getTime() > Date.now(),
    401,
    "签名已过期",
  );
  requireThat(
    parsed.issuedAt &&
      parsed.issuedAt.getTime() <= Date.now() + 30000 &&
      parsed.issuedAt.getTime() >= n.expiresAt.getTime() - 330000,
    401,
    "签名签发时间无效",
  );
  const rpcMap: Record<number, string> = {
    1: "https://ethereum-rpc.publicnode.com",
    8453: "https://mainnet.base.org",
    42161: "https://arb1.arbitrum.io/rpc",
    10: "https://mainnet.optimism.io",
    137: "https://polygon-bor-rpc.publicnode.com",
  };
  const c = await getConfig();
  const rpc =
    parsed.chainId === c.payment.chainId && c.payment.rpc
      ? c.payment.rpc
      : rpcMap[parsed.chainId];
  requireThat(rpc, 400, "该登录网络尚未支持");
  const client = createPublicClient({
    transport: http(rpc, { timeout: 12000 }),
  });
  requireThat(
    await client.verifySiweMessage({
      message,
      signature,
      domain: parsed.domain,
      nonce: n.nonce,
      address: parsed.address,
    }),
    401,
    "钱包签名校验失败",
  );
  const raw = token();
  const user = await db().transaction(async (tx) => {
    const consumed = await tx
      .delete(nonces)
      .where(eq(nonces.id, id))
      .returning();
    requireThat(consumed.length, 401, "登录挑战已使用");
    const wallet = parsed.address!.toLowerCase();
    await tx.insert(users).values({ wallet }).onConflictDoNothing();
    const [u] = await tx.select().from(users).where(eq(users.wallet, wallet));
    await tx
      .insert(sessions)
      .values({
        id: hash(raw),
        userId: u.id,
        expiresAt: new Date(Date.now() + 604800000),
      });
    return grantInitial(tx, u.id, c.credits.initialGrant);
  });
  return { user, raw };
}
export async function logout(request: Request) {
  await db()
    .delete(sessions)
    .where(eq(sessions.id, hash(cookie(request, "moge_session"))));
}
