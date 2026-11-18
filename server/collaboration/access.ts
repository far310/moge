import { SignJWT, jwtVerify } from "jose";
import { and, eq, gt } from "drizzle-orm";
import { db, lock, type TX } from "../db";
import { documents, leases, sessions, users } from "../db/schema";
import { documentAccess, notify } from "../services/resume/documents";
import { cookie, type User } from "../auth/session";
import { hash } from "@/server/security/crypto";
import { requireThat } from "@/server/http/problem";
export function collaborationURL() {
  return (
    process.env.COLLAB_PUBLIC_URL || process.env.NEXT_PUBLIC_COLLAB_URL || ""
  );
}
function secret() {
  requireThat(
    process.env.COLLAB_SECRET && process.env.COLLAB_SECRET.length >= 32,
    503,
    "协作服务密钥尚未配置",
  );
  return new TextEncoder().encode(process.env.COLLAB_SECRET);
}
export type Access = {
  uid: string;
  sid: string;
  id: string;
  epoch: number;
  share?: string;
  exp: number;
};
export async function ticket(
  request: Request,
  user: User,
  id: string,
  share?: string,
) {
  await db().transaction(async (tx) => {
    await lock(tx, "doc:" + id);
    await documentAccess(user, id, share, tx);
    const [l] = await tx.select().from(leases).where(eq(leases.documentId, id));
    if (l && l.expiresAt < new Date()) {
      await tx.delete(leases).where(eq(leases.documentId, id));
      const [d] = await tx.select().from(documents).where(eq(documents.id, id));
      await tx
        .update(documents)
        .set({ epoch: d.epoch + 1 })
        .where(eq(documents.id, id));
      await notify(tx, id);
    }
  });
  const d = await documentAccess(user, id, share),
    [lease] = await db().select().from(leases).where(eq(leases.documentId, id));
  const jwt = await new SignJWT({
    uid: user.id,
    sid: hash(cookie(request, "moge_session")),
    id,
    epoch: d.epoch,
    share,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("moge")
    .setAudience("moge-collab")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(secret());
  return {
    token: jwt,
    room: id + ":" + d.epoch,
    epoch: d.epoch,
    // A source lease only makes other collaborators read-only. The owner
    // must remain able to reopen and edit their own document.
    readonly: d.ownerId !== user.id && !!lease && lease.expiresAt > new Date(),
    owner: d.ownerId === user.id,
    wallet: user.wallet,
    url: collaborationURL(),
    leaseExpiresAt: lease?.expiresAt,
  };
}
export async function readTicket(value: string) {
  const { payload } = await jwtVerify(value, secret(), {
    issuer: "moge",
    audience: "moge-collab",
    algorithms: ["HS256"],
  });
  const a = payload as unknown as Access;
  requireThat(
    typeof a.uid === "string" &&
      typeof a.sid === "string" &&
      typeof a.id === "string" &&
      Number.isInteger(a.epoch),
    401,
    "协作令牌无效",
  );
  return a;
}
export async function checkAccess(
  a: Access,
  write = false,
  tx: TX | ReturnType<typeof db> = db(),
) {
  const [session] = await tx
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.id, a.sid),
        eq(users.id, a.uid),
        gt(sessions.expiresAt, new Date()),
      ),
    );
  requireThat(session, 401, "登录已失效");
  const d = await documentAccess(session.user, a.id, a.share, tx);
  requireThat(d.epoch === a.epoch, 409, "协作版本已更新，请重新连接", "EPOCH");
  if (write) {
    const [l] = await tx
      .select()
      .from(leases)
      .where(eq(leases.documentId, a.id));
    requireThat(!l || l.expiresAt < new Date(), 409, "源码独占编辑中", "LEASE");
  }
  return { user: session.user, document: d };
}
