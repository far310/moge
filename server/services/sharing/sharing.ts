import { randomInt } from "node:crypto";
import { and, eq, or, sql, lt, desc } from "drizzle-orm";
import { db, lock, type TX } from "@/server/db/index";
import { documents, events, eventTotals, leases, shares } from "@/server/db/schema";
import { hash, key, token } from "@/server/security/crypto";
import { requireThat } from "@/server/http/problem";
import { shanghaiDay } from "@/utils/shanghai-day";
import { bytesOf } from "@/server/services/resume/byte-size";
import {
  capacity,
  materialize,
  notify,
  owner,
  getUsage,
  checkGrowth,
} from "../resume/documents";
import type { User } from "@/server/auth/session";
import { getConfig } from "../settings/config";
import { paperAppearanceSchema, resumeSchema } from "@/features/resume/model/model";
import type { Resume } from "@/types/business/resume/model";

async function newShortCode(tx: TX): Promise<string> {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const code = Array.from(
    { length: 5 },
    () => alphabet[randomInt(alphabet.length)],
  ).join("");
  // Reserve the candidate until commit so concurrent publishers cannot reuse it.
  await lock(tx, `share-code:${code}`);
  const [existing] = await tx
    .select({ id: shares.id })
    .from(shares)
    .where(eq(shares.shortCode, code));
  return existing ? newShortCode(tx) : code;
}

export async function listShares(user: User, id: string) {
  return db().transaction(async (tx) => {
    await lock(tx, `user:${user.id}`);
    await lock(tx, `doc:${id}`);
    await owner(user, id, tx);
    const rows = await tx
      .select()
      .from(shares)
      .where(eq(shares.documentId, id));
    for (const row of rows) {
      if (row.mode === "preview" && !row.shortCode) {
        row.shortCode = await newShortCode(tx);
        await tx
          .update(shares)
          .set({ shortCode: row.shortCode })
          .where(eq(shares.id, row.id));
      }
    }
    return rows;
  });
}

/** 保存预览或协作分享设置，发布预览时以当前纸面生成快照。 */
export async function setShare(
  user: User,
  id: string,
  mode: "preview" | "edit",
  enabled: boolean,
  pdf: boolean | undefined,
  publish: boolean,
  localSnapshot?: Resume,
) {
  return db().transaction(async (tx) => {
    await lock(tx, `user:${user.id}`);
    await lock(tx, `doc:${id}`);
    const document = await owner(user, id, tx);
    const before = (await getUsage(tx, user.id)).bytes;
    const [existing] = await tx
      .select()
      .from(shares)
      .where(and(eq(shares.documentId, id), eq(shares.mode, mode)));
    const allowPdf =
      mode === "preview" &&
      (pdf ?? existing?.pdf ?? (await getConfig()).sharing.pdf);
    const current =
      mode === "preview" && (publish || !existing)
        ? localSnapshot
          ? resumeSchema.parse({
              ...localSnapshot,
              id,
              createdAt: document.resume.createdAt,
            })
          : (await materialize(id, tx)).resume
        : undefined;
    // 公开预览只需要当前纸面，切换基础样式用的暂存随原稿保存。
    const snap = current
      ? { ...current, appearance: paperAppearanceSchema.parse(current.appearance) }
      : existing?.snapshot;
    const shortCode =
      mode === "preview"
        ? (existing?.shortCode ?? (await newShortCode(tx)))
        : null;
    const [r] = await tx
      .insert(shares)
      .values({
        documentId: id,
        mode,
        enabled,
        pdf: allowPdf,
        token: token(),
        shortCode,
        snapshot: snap,
      })
      .onConflictDoUpdate({
        target: [shares.documentId, shares.mode],
        set: { enabled, pdf: allowPdf, snapshot: snap, shortCode },
      })
      .returning();
    await checkGrowth(tx, user.id, before);
    if (mode === "edit") {
      await tx
        .update(documents)
        .set({ epoch: sql`${documents.epoch}+1` })
        .where(eq(documents.id, id));
      await tx.delete(leases).where(eq(leases.documentId, id));
      await notify(tx, id);
    }
    return r;
  });
}
export async function preview(shareToken: string, download = false) {
  const [s] = await db()
    .select({ share: shares, deleted: documents.deleted })
    .from(shares)
    .innerJoin(documents, eq(documents.id, shares.documentId))
    .where(
      and(
        or(eq(shares.token, shareToken), eq(shares.shortCode, shareToken)),
        eq(shares.mode, "preview"),
        eq(shares.enabled, true),
      ),
    );
  requireThat(s && !s.deleted && s.share.snapshot, 404, "分享不存在或已关闭");
  if (download) requireThat(s.share.pdf, 403, "所有者未开启 PDF 下载");
  return s.share;
}
export async function recordEvent(
  request: Request,
  id: string,
  kind: "view" | "download",
  referrer?: string,
) {
  const day = shanghaiDay();
  const visitor = hash(
    `${key().toString("hex")}:${day}:${request.headers.get("x-forwarded-for")?.split(",")[0] || ""}:${request.headers.get("user-agent") || ""}`,
  );
  let source = "直接访问";
  try {
    const ref = referrer ?? request.headers.get("referer");
    if (ref) {
      const url = new URL(ref);
      if (["http:", "https:"].includes(url.protocol)) source = url.hostname;
    }
  } catch {}
  await db().transaction(async (tx) => {
    await lock(tx, `events:${id}:${day}`);
    const recent = await tx
      .select()
      .from(events)
      .where(
        and(
          eq(events.documentId, id),
          eq(events.visitor, visitor),
          eq(events.day, day),
        ),
      );
    if (
      recent.some(
        (e) => e.kind === kind && e.createdAt.getTime() > Date.now() - 60000,
      )
    )
      return;
    await tx
      .insert(events)
      .values({ documentId: id, kind, visitor, source, day });
    await tx
      .insert(eventTotals)
      .values({
        documentId: id,
        day,
        views: kind === "view" ? 1 : 0,
        downloads: kind === "download" ? 1 : 0,
        visitors: recent.length ? 0 : 1,
      })
      .onConflictDoUpdate({
        target: [eventTotals.documentId, eventTotals.day],
        set: {
          views: sql`${eventTotals.views}+${kind === "view" ? 1 : 0}`,
          downloads: sql`${eventTotals.downloads}+${kind === "download" ? 1 : 0}`,
          visitors: sql`${eventTotals.visitors}+${recent.length ? 0 : 1}`,
        },
      });
    await tx
      .delete(events)
      .where(lt(events.createdAt, new Date(Date.now() - 90 * 86400000)));
  });
}
