import { and, eq } from 'drizzle-orm';
import { db, lock, type TX } from '@/server/db/index';
import { users, creditLedger, requestLimits, requestResults, audit } from '@/server/db/schema';
import { hash } from "@/server/security/crypto";
import { requireThat } from "@/server/http/problem";
import type { User } from '@/server/auth/session';

export async function ledger(tx: TX, userId: string, amount: number,
  kind: typeof creditLedger.$inferInsert.kind, reason: string,
  relation: { settlementId?: string; templateId?: string } = {}) {
  requireThat(Number.isSafeInteger(amount), 400, '积分必须是整数');
  const [u] = await tx.select().from(users).where(eq(users.id, userId));
  requireThat(u && Number.isSafeInteger(u.credits + amount) && u.credits + amount >= 0,
    409, '积分余额不足', 'INSUFFICIENT_CREDITS');
  const balance = u.credits + amount;
  await tx.update(users).set({ credits: balance }).where(eq(users.id, userId));
  await tx.insert(creditLedger).values({ userId, amount, kind, reason, balance, ...relation });
  return balance;
}
export async function grantInitial(tx: TX, userId: string, amount: number) {
  await lock(tx, 'user:' + userId);
  const [u] = await tx.select().from(users).where(eq(users.id, userId));
  if (!u.creditGranted) {
    await ledger(tx, userId, amount, 'initial', '首次签名登录赠送');
    await tx.update(users).set({ creditGranted: true }).where(eq(users.id, userId));
  }
  return (await tx.select().from(users).where(eq(users.id, userId)))[0];
}
export async function rateLimit(rawKey: string, max = 30, windowMs = 60000) {
  const key = hash(rawKey), now = new Date();
  const count = await db().transaction(async tx => {
    await lock(tx, 'rate:' + key);
    const [r] = await tx.select().from(requestLimits).where(eq(requestLimits.key,key));
    const count = r && r.resetsAt > now ? r.count + 1 : 1;
    await tx.insert(requestLimits).values({key,count,resetsAt:new Date(now.getTime()+windowMs)})
      .onConflictDoUpdate({target:requestLimits.key,set:{count,resetsAt:r && r.resetsAt > now ? r.resetsAt : new Date(now.getTime()+windowMs)}});
    return count;
  });
  requireThat(count <= max, 429, '操作太频繁，请稍后重试', 'RATE_LIMIT');
}
export async function idempotent(tx: TX, userId: string, key: string, payload: unknown, create: () => Promise<{id: string}>) {
  requireThat(/^[\w:-]{8,160}$/.test(key), 400, '缺少有效的请求标识');
  await lock(tx, 'request:' + userId + ':' + key);
  const fingerprint = hash(JSON.stringify(payload));
  const [previous] = await tx.select().from(requestResults).where(and(eq(requestResults.userId,userId), eq(requestResults.key,key)));
  if (previous) {
    requireThat(previous.fingerprint === fingerprint, 409, '请求标识已用于其他内容', 'IDEMPOTENCY_CONFLICT');
    return previous.result;
  }
  const result = await create();
  await tx.insert(requestResults).values({userId,key,fingerprint,result});
  return result;
}
export async function adjustCredits(admin: User, userId: string, amount: number, reason: string, key: string) {
  requireThat(amount !== 0 && Math.abs(amount) <= 1000000 && reason.trim().length >= 3, 400, '填写积分数额及处理原因（至少3字）');
  return db().transaction(tx => idempotent(tx, admin.id, 'adjust:' + key, {userId,amount,reason}, async () => {
    await lock(tx, 'user:' + userId);
    await ledger(tx, userId, amount, 'adjustment', reason);
    await tx.insert(audit).values({actor:admin.wallet,action:'credit.adjust',target:userId,detail:{amount,reason}});
    return {id:userId};
  }));
}
