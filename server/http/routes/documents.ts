import { freezeAssets } from "@/server/services/templates/community";
import { sameResumeContent } from "@/features/resume/model/resume-content";
import { resumeSchema } from "@/features/resume/model/model";
import { z } from "zod";
import { and, eq, desc, sql } from "drizzle-orm";
import { db, lock } from "@/server/db";
import {
  documents,
  shares,
  versions,
  leases,
  assets,
  eventTotals,
  events,
} from "@/server/db/schema";
import { body } from "@/server/http/body";
import { requireThat } from "@/server/http/problem";
import {
  documentAccess,
  owner,
  materialize,
  createCloud,
  acquireLease,
  refreshLease,
  commitLease,
  releaseLease,
  restoreVersion,
  snapshot,
  notify,
  getUsage,
  checkGrowth,
} from "@/server/services/resume/documents";
import { ticket } from "@/server/collaboration/access";
import {
  hasEditSharing,
  syncOwnerDocument,
} from "@/server/services/resume/document-sync";
import * as Y from "yjs";
import {
  setShare,
  listShares,
  preview,
} from "@/server/services/sharing/sharing";
import { upload } from "@/server/services/assets/storage";
import { json, uuid, str, type PlatformRequest } from "../platform-request";
import type { User } from "@/server/auth/session";

/** 处理原稿同步、版本、协作会话、分享和附件上传。 未命中时交给后续路由处理。 */
export async function documentsRoute(
  { request, path, method, share }: PlatformRequest,
  user: User,
): Promise<Response | undefined> {
  if (path[0] === "resumes" && path[1]) {
    const id = uuid.parse(path[1]),
      action = path[2];
    const d = await documentAccess(user, id, share);
    if (!action && method === "GET") {
      const live = await materialize(id);
      try {
        const collaborative = await hasEditSharing(id);
        return json({
          resume: live.resume,
          revision: live.row.revision,
          epoch: live.row.epoch,
          owner: d.ownerId === user.id,
          collaborative,
          state:
            !collaborative && d.ownerId === user.id
              ? Buffer.from(Y.encodeStateAsUpdate(live.doc)).toString("base64")
              : undefined,
          sourceKind: d.sourceKind,
        });
      } finally {
        live.doc.destroy();
      }
    }
    if (action === "sync" && method === "POST") {
      const encoded = z
        .string()
        .max(2_700_000)
        .regex(/^[A-Za-z0-9+/]*={0,2}$/);
      const input = z
        .object({
          epoch: z.number().int().nonnegative(),
          update: encoded,
          vector: encoded.max(200000),
        })
        .parse(await body(request, 3_000_000));
      return json(await syncOwnerDocument(user, id, input));
    }
    if (!action && method === "DELETE") {
      await db().transaction(async (tx) => {
        await lock(tx, "user:" + user.id);
        await lock(tx, "doc:" + id);
        await owner(user, id, tx);
        await tx
          .update(documents)
          .set({ deleted: true, epoch: d.epoch + 1 })
          .where(eq(documents.id, id));
        await tx
          .update(shares)
          .set({ enabled: false })
          .where(eq(shares.documentId, id));
        await tx.delete(leases).where(eq(leases.documentId, id));
        await notify(tx, id);
      });
      return json({ ok: true });
    }
    if (action === "duplicate" && method === "POST") {
      await owner(user, id);
      const b = z
        .object({ requestId: z.string().uuid() })
        .parse(await body(request));
      const resume = await freezeAssets(user, (await materialize(id)).resume);
      const saved = await createCloud(
        user,
        { ...resume, title: resume.title.slice(0, 74) + " · 副本" },
        b.requestId,
        {
          sourceKind: d.sourceKind || undefined,
          sourceTemplate: d.sourceTemplate || undefined,
          sourceVersion: d.sourceVersion || undefined,
        },
      );
      return json({ id: saved.id }, 201);
    }
    if (action === "rename" && method === "PATCH") {
      await owner(user, id);
      const b = z
        .object({ title: z.string().trim().min(1).max(80) })
        .parse(await body(request));
      const l = await acquireLease(user, id);
      try {
        await commitLease(user, id, l.token, { ...l.resume, title: b.title });
      } finally {
        await releaseLease(user, id, l.token);
      }
      return json({ ok: true });
    }
    if (action === "join" && method === "POST")
      return json(await ticket(request, user, id, share));
    if (action === "lease" && method === "POST")
      return json(await acquireLease(user, id, share));
    if (action === "lease" && method === "PATCH") {
      const b = z.object({ token: str }).parse(await body(request));
      return json(await refreshLease(user, id, b.token, share));
    }
    if (action === "lease" && method === "DELETE") {
      const b = z.object({ token: str }).parse(await body(request));
      await releaseLease(user, id, b.token);
      return json({ ok: true });
    }
    if (action === "source" && method === "POST") {
      const b = z
        .object({ token: str, resume: z.unknown() })
        .parse(await body(request));
      return json(await commitLease(user, id, b.token, b.resume, share));
    }
    if (action === "draft-apply" && method === "POST") {
      const b = z
        .object({ expected: resumeSchema, resume: resumeSchema })
        .parse(await body(request));
      const l = await acquireLease(user, id, share);
      try {
        requireThat(
          sameResumeContent(l.resume, b.expected),
          409,
          "云端已有新修改，请重新读取并对比",
          "CONTENT_CHANGED",
        );
        return json(
          await commitLease(
            user,
            id,
            l.token,
            b.resume,
            share,
            "本机草稿应用前备份",
          ),
        );
      } finally {
        await releaseLease(user, id, l.token);
      }
    }
    if (action === "ai-apply" && method === "POST") {
      const b = z
        .object({
          expected: str,
          original: str,
          replacement: str,
          scope: z.enum(["all", "selection"]),
        })
        .parse(await body(request));
      const l = await acquireLease(user, id, share);
      try {
        requireThat(
          l.resume.markdown === b.expected,
          409,
          "原稿已被修改，请重新对比后再应用",
          "CONTENT_CHANGED",
        );
        if (b.scope === "selection") {
          requireThat(
            b.original && l.resume.markdown.includes(b.original),
            409,
            "选中内容已变化",
          );
          requireThat(
            l.resume.markdown.split(b.original).length === 2,
            409,
            "选中内容存在多处，请扩大选择范围",
          );
        }
        const markdown =
          b.scope === "all"
            ? b.replacement
            : l.resume.markdown.replace(b.original, b.replacement);
        return json(
          await commitLease(
            user,
            id,
            l.token,
            { ...l.resume, markdown },
            share,
          ),
        );
      } finally {
        await releaseLease(user, id, l.token);
      }
    }
    if (action === "history" && method === "GET") {
      await documentAccess(user, id, share);
      return json(
        await db()
          .select({
            id: versions.id,
            label: versions.label,
            createdAt: versions.createdAt,
            resume: versions.resume,
          })
          .from(versions)
          .where(eq(versions.documentId, id))
          .orderBy(desc(versions.createdAt)),
      );
    }
    if (action === "history" && method === "POST") {
      const d = await documentAccess(user, id, share);
      const b = z
        .object({ label: z.string().max(80).optional() })
        .parse(await request.json().catch(() => ({})));
      await db().transaction(async (tx) => {
        await lock(tx, "user:" + d.ownerId);
        await lock(tx, "doc:" + id);
        const used = (await getUsage(tx, d.ownerId)).bytes;
        await snapshot(tx, id, b.label || "手动保存");
        await checkGrowth(tx, d.ownerId, used);
      });
      return json({ ok: true });
    }
    if (action === "history" && method === "DELETE") {
      await owner(user, id);
      const b = z.object({ versionId: uuid }).parse(await body(request));
      await db()
        .delete(versions)
        .where(and(eq(versions.id, b.versionId), eq(versions.documentId, id)));
      return json({ ok: true });
    }
    if (action === "restore" && method === "POST") {
      const b = z.object({ versionId: uuid }).parse(await body(request));
      await restoreVersion(user, id, b.versionId, share);
      return json({ ok: true });
    }
    if (action === "shares" && method === "GET") {
      return json(await listShares(user, id));
    }
    if (action === "shares" && method === "POST") {
      await owner(user, id);
      const b = z
        .object({
          mode: z.enum(["preview", "edit"]),
          enabled: z.boolean(),
          pdf: z.boolean().optional(),
          publish: z.boolean().default(false),
          snapshot: resumeSchema.optional(),
        })
        .parse(await body(request));
      requireThat(
        !b.snapshot || (b.mode === "preview" && b.publish),
        400,
        "本地快照仅用于发布预览",
      );
      return json(
        await setShare(
          user,
          id,
          b.mode,
          b.enabled,
          b.pdf,
          b.publish,
          b.snapshot,
        ),
      );
    }
    if (action === "analytics" && method === "GET") {
      await owner(user, id);
      const totals = await db()
        .select()
        .from(eventTotals)
        .where(eq(eventTotals.documentId, id))
        .orderBy(desc(eventTotals.day))
        .limit(90);
      const sources = await db()
        .select({ source: events.source, count: sql<number>`count(*)::int` })
        .from(events)
        .where(eq(events.documentId, id))
        .groupBy(events.source);
      return json({ totals, sources });
    }
    if (action === "assets" && method === "GET") {
      await owner(user, id);
      return json(
        await db()
          .select({ id: assets.id, size: assets.size, mime: assets.mime })
          .from(assets)
          .where(eq(assets.documentId, id)),
      );
    }
    if (action === "assets" && method === "POST") {
      requireThat(
        Number(request.headers.get("content-length") || 0) < 1200000,
        413,
        "图片过大",
      );
      const form = await request.formData();
      const file = form.get("file");
      requireThat(file instanceof File, 400, "请选择图片");
      return json(await upload(user, id, file, share));
    }
  }
}
