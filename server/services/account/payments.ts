import { and, eq } from "drizzle-orm";
import {
  createPublicClient,
  decodeEventLog,
  erc20Abi,
  http,
  parseUnits,
  TransactionNotFoundError,
  TransactionReceiptNotFoundError,
  type Address,
  type Hash,
} from "viem";
import { db, lock } from "@/server/db/index";
import { orders, users } from "@/server/db/schema";
import { getConfig } from "../settings/config";
import type { Payment } from "@/types/business/admin/settings";
import { requireThat } from "@/server/http/problem";
import type { User } from "@/server/auth/session";
export function matchingTransfer(
  logs: readonly { address: string; topics: readonly string[]; data: string }[],
  p: Payment,
  wallet: string,
) {
  let received = 0n;
  for (const log of logs) {
    if (log.address.toLowerCase() !== p.token.toLowerCase()) continue;
    try {
      const event = decodeEventLog({
        abi: erc20Abi,
        data: log.data as Hash,
        topics: log.topics as [Hash, ...Hash[]],
        eventName: "Transfer",
      });
      if (
        event.args.from.toLowerCase() === wallet.toLowerCase() &&
        event.args.to.toLowerCase() === p.recipient.toLowerCase()
      )
        received += event.args.value;
    } catch {
      continue;
    }
  }
  return received === parseUnits(p.amount, p.decimals);
}
export async function createOrder(u: User) {
  const c = await getConfig();
  requireThat(c.payment.enabled, 503, "收款尚未启用");
  return db().transaction(async (tx) => {
    await lock(tx, `user:${u.id}`);
    const [live] = await tx.select().from(users).where(eq(users.id, u.id));
    requireThat(!live.vip, 409, "你已是永久 VIP，无需再次购买");
    const [pending] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.userId, u.id), eq(orders.status, "pending")));
    if (pending) return pending;
    const [r] = await tx
      .insert(orders)
      .values({
        userId: u.id,
        wallet: u.wallet,
        payment: c.payment,
        chainId: c.payment.chainId,
      })
      .returning();
    return r;
  });
}
export async function verifyOrder(
  user: User,
  id: string,
  txHash: string,
  asAdmin = false,
) {
  requireThat(/^0x[0-9a-fA-F]{64}$/.test(txHash), 400, "交易哈希无效");
  const [order] = await db().select().from(orders).where(eq(orders.id, id));
  requireThat(
    order && (asAdmin || order.userId === user.id),
    404,
    "订单不存在",
  );
  if (order.status === "confirmed") return order;
  const p = order.payment as Payment;
  const client = createPublicClient({
    transport: http(p.rpc, { timeout: 15000 }),
  });
  requireThat(
    (await client.getChainId()) === p.chainId,
    502,
    "订单 RPC 网络与快照不匹配",
  );
  // 钱包先返回广播哈希，RPC 可能尚未索引交易或回执，此阶段保持待核验。
  const onIndexing = (error: unknown): never => {
    if (
      error instanceof TransactionReceiptNotFoundError ||
      error instanceof TransactionNotFoundError
    ) {
      requireThat(false, 409, "交易尚未出现在链上，请稍后补验", "CONFIRMING");
    }
    throw error;
  };
  const receipt = await client
    .getTransactionReceipt({ hash: txHash as Hash })
    .catch(onIndexing);
  const [height, transaction] = await Promise.all([
    client.getBlockNumber(),
    client.getTransaction({ hash: txHash as Hash }).catch(onIndexing),
  ]);
  requireThat(
    height >= receipt.blockNumber &&
      height - receipt.blockNumber + 1n >= BigInt(p.confirmations),
    409,
    "交易确认数不足，请稍后补验",
    "CONFIRMING",
  );
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  const valid =
    block.hash === receipt.blockHash &&
    Number(block.timestamp) * 1000 >= order.createdAt.getTime() - 1000 &&
    receipt.status === "success" &&
    transaction.from.toLowerCase() === order.wallet &&
    matchingTransfer(receipt.logs, p, order.wallet);
  return db().transaction(async (tx) => {
    await lock(tx, "payment:" + p.chainId + ":" + txHash.toLowerCase());
    await lock(tx, `user:${order.userId}`);
    const [live] = await tx.select().from(orders).where(eq(orders.id, id));
    if (live.status === "confirmed") return live;
    const [duplicate] = await tx
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.chainId, p.chainId),
          eq(orders.txHash, txHash.toLowerCase()),
        ),
      );
    requireThat(!duplicate || duplicate.id === id, 409, "该交易已关联其他订单");
    const [u] = await tx.select().from(users).where(eq(users.id, order.userId));
    const reason = !valid
      ? "币种、金额、付款方或收款地址不匹配"
      : live.status !== "pending"
        ? "订单已取消或待人工处理"
        : u.vip
          ? "账户已有 VIP"
          : " ";
    const confirmed = valid && live.status === "pending" && !u.vip;
    const [saved] = await tx
      .update(orders)
      .set({
        status: confirmed ? "confirmed" : "review",
        txHash: txHash.toLowerCase(),
        reason: confirmed ? null : reason,
      })
      .where(eq(orders.id, id))
      .returning();
    if (confirmed)
      await tx
        .update(users)
        .set({ vip: true })
        .where(eq(users.id, order.userId));
    return saved;
  });
}
export function publicOrder<T extends { payment: unknown }>(o: T) {
  const p = o.payment as Payment;
  return { ...o, payment: { ...p, rpc: undefined } };
}
