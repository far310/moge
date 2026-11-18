import { z } from "zod";
import { and, eq, desc } from "drizzle-orm";
import { db, lock } from "@/server/db";
import { orders } from "@/server/db/schema";
import { body } from "@/server/http/body";
import { requireThat } from "@/server/http/problem";
import { hash } from "@/server/security/crypto";
import {
  createOrder,
  verifyOrder,
  publicOrder,
} from "@/server/services/account/payments";
import { json, uuid, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 列出、创建及验证会员订单。 未命中时交给后续路由处理。 */
export async function paymentsRoute(
  { request, path, route, method }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  if (route === "orders" && method === "GET")
    return json(
      (
        await db()
          .select()
          .from(orders)
          .where(eq(orders.userId, user.id))
          .orderBy(desc(orders.createdAt))
      ).map(publicOrder),
    );
  if (route === "orders" && method === "POST")
    return json(publicOrder(await createOrder(user)), 201);
  if (path[0] === "orders" && path[1]) {
    const id = uuid.parse(path[1]);
    if (method === "DELETE") {
      await db().transaction(async (tx) => {
        await lock(tx, "user:" + user.id);
        const [o] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.id, id), eq(orders.userId, user.id)));
        requireThat(o?.status === "pending", 409, "只有待支付订单可以取消");
        await tx
          .update(orders)
          .set({ status: "cancelled" })
          .where(eq(orders.id, id));
      });
      return json({ ok: true });
    }
    if (method === "POST") {
      const b = z
        .object({ hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) })
        .parse(await body(request));
      const [o] = await db()
        .select()
        .from(orders)
        .where(and(eq(orders.id, id), eq(orders.userId, user.id)));
      requireThat(o, 404, "订单不存在");
      if (o.status === "pending")
        await db()
          .update(orders)
          .set({ submittedHash: b.hash.toLowerCase() })
          .where(and(eq(orders.id, id), eq(orders.status, "pending")));
      return json(publicOrder(await verifyOrder(user, id, b.hash)));
    }
  }
}
