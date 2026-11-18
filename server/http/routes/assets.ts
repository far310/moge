import { and, eq } from "drizzle-orm";
import { db, lock } from "@/server/db";
import { shares, versions, assets } from "@/server/db/schema";
import { requireThat } from "@/server/http/problem";
import { owner, materialize } from "@/server/services/resume/documents";
import { storage } from "@/server/services/assets/storage";
import { json, uuid, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 删除附件及其底层存储对象。 未命中时交给后续路由处理。 */
export async function assetsRoute(
  { path, method }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  if (path[0] === "assets" && path[1] && method === "DELETE") {
    const id = uuid.parse(path[1]),
      [a] = await db()
        .select()
        .from(assets)
        .where(and(eq(assets.id, id), eq(assets.ownerId, user.id)));
    requireThat(a, 404, "附件不存在");
    await db().transaction(async (tx) => {
      await lock(tx, "user:" + user.id);
      await lock(tx, "doc:" + a.documentId);
      await owner(user, a.documentId, tx);
      const [current] = await tx.select().from(assets).where(eq(assets.id, id));
      requireThat(current, 404, "附件不存在");
      const m = await materialize(a.documentId, tx);
      const histories = await tx
        .select({ resume: versions.resume })
        .from(versions)
        .where(eq(versions.documentId, a.documentId));
      const snaps = await tx
        .select({ snapshot: shares.snapshot })
        .from(shares)
        .where(eq(shares.documentId, a.documentId));
      requireThat(
        !JSON.stringify([m.resume, ...histories, ...snaps]).includes(id),
        409,
        "附件仍被简历、历史或发布快照使用，请先清理引用",
      );
      const { error } = await storage().remove([a.path]);
      requireThat(!error, 502, "附件删除失败");
      await tx.delete(assets).where(eq(assets.id, id));
    });
    return json({ ok: true });
  }
}
