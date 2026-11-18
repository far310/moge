import { createClient } from "@supabase/supabase-js";
import { and, eq, or } from "drizzle-orm";
import { db, lock } from "@/server/db/index";
import { assets, documents, shares } from "@/server/db/schema";
import { capacity, documentAccess } from "../resume/documents";
import { requireThat } from "@/server/http/problem";
import type { User } from "@/server/auth/session";
export function storage() {
  requireThat(
    process.env.SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.SUPABASE_STORAGE_BUCKET,
    503,
    "附件存储尚未配置",
  );
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  ).storage.from(process.env.SUPABASE_STORAGE_BUCKET);
}
async function assertPrivateBucket() {
  const client = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
  const { data, error } = await client.storage.getBucket(
    process.env.SUPABASE_STORAGE_BUCKET!,
  );
  requireThat(data && !error && !data.public, 503, "附件桶必须配置为私有桶");
}
export async function upload(
  user: User,
  documentId: string,
  file: File,
  shareToken?: string,
) {
  const d = await documentAccess(user, documentId, shareToken);
  requireThat(
    ["image/png", "image/jpeg", "image/webp"].includes(file.type) &&
      file.size <= 1024 * 1024,
    400,
    "仅支持 1MB 以内的 PNG/JPG/WebP",
  );
  const bytes = Buffer.from(await file.arrayBuffer());
  const valid =
    file.type === "image/png"
      ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      : file.type === "image/jpeg"
        ? bytes.subarray(0, 3).toString("hex") === "ffd8ff"
        : bytes.subarray(0, 4).toString() === "RIFF" &&
          bytes.subarray(8, 12).toString() === "WEBP";
  requireThat(valid, 400, "图片内容与类型不匹配");
  const id = crypto.randomUUID(),
    path = `${d.ownerId}/${documentId}/${id}`;
  const client = storage();
  await assertPrivateBucket();
  let uploaded = false;
  try {
    await db().transaction(async (tx) => {
      await lock(tx, `user:${d.ownerId}`);
      await lock(tx, "doc:" + documentId);
      await documentAccess(user, documentId, shareToken, tx);
      await capacity(tx, d.ownerId, file.size);
      const { error } = await client.upload(path, bytes, {
        contentType: file.type,
        upsert: false,
      });
      if (error) throw Error("附件上传失败");
      uploaded = true;
      await tx.insert(assets).values({
        id,
        ownerId: d.ownerId,
        documentId,
        path,
        size: file.size,
        mime: file.type,
      });
    });
  } catch (error) {
    if (uploaded) {
      const cleanup = await client.remove([path]);
      if (cleanup.error) console.error("Uploaded object cleanup failed", id);
    }
    throw error;
  }
  return { id, url: `/api/platform/assets/${id}` };
}
export async function readAsset(
  id: string,
  user: User | null,
  shareToken?: string,
) {
  const [a] = await db().select().from(assets).where(eq(assets.id, id));
  requireThat(a, 404, "附件不存在");
  const [document] = await db()
    .select()
    .from(documents)
    .where(and(eq(documents.id, a.documentId), eq(documents.deleted, false)));
  requireThat(document, 404, "附件所属简历已删除");
  if (user && a.ownerId === user.id) {
    await documentAccess(user, a.documentId);
  } else {
    requireThat(shareToken, 403, "无权访问附件");
    const [s] = await db()
      .select()
      .from(shares)
      .where(
        and(
          eq(shares.documentId, a.documentId),
          or(
            eq(shares.token, shareToken),
            and(eq(shares.mode, "preview"), eq(shares.shortCode, shareToken)),
          ),
          eq(shares.enabled, true),
        ),
      );
    requireThat(s, 403, "分享已关闭");
    if (s.mode === "edit") {
      requireThat(user, 401, "请先登录");
      await documentAccess(user, a.documentId, shareToken);
    } else {
      requireThat(
        JSON.stringify(s.snapshot).includes(a.id),
        403,
        "该附件尚未发布",
      );
    }
  }
  const bucket = storage();
  await assertPrivateBucket();
  const { data, error } = await bucket.download(a.path);
  requireThat(data && !error, 502, "附件读取失败");
  return new Response(await data.arrayBuffer(), {
    headers: {
      "Content-Type": a.mime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Retry-safe removal of private objects belonging to deleted documents. */
export async function cleanupDeletedAssets() {
  if (
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY ||
    !process.env.SUPABASE_STORAGE_BUCKET
  )
    return;
  const rows = await db()
    .select({ asset: assets })
    .from(assets)
    .innerJoin(documents, eq(documents.id, assets.documentId))
    .where(eq(documents.deleted, true))
    .limit(100);
  for (const { asset } of rows) {
    const { error } = await storage().remove([asset.path]);
    if (!error) await db().delete(assets).where(eq(assets.id, asset.id));
  }
}
