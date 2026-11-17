import { communityRoute } from "@/server/community-route";
import { freezeAssets } from "@/server/services/community";
import { snapshotSchema } from "@/lib/model";
import { rateLimit } from "@/server/services/credits";
import { adminList } from "@/server/services/admin-lists";
import { sameResumeContent } from "@/lib/resume-content";
import { resumeSchema } from "@/lib/model";
import { translationLanguages } from "@/lib/translation";
import { z } from "zod";
import { and, eq, desc, sql } from "drizzle-orm";
import { db, lock } from "@/server/db";
import {
  users,
  claims,
  documents,
  shares,
  versions,
  leases,
  configs,
  orders,
  assets,
  themeRows,
  templateRows,
  templateVersions,
  audit,
  eventTotals,
  events,
  aiJobs,
} from "@/server/db/schema";
import {
  body,
  assertOrigin,
  Problem,
  requireThat,
  isAdmin,
  hash,
} from "@/server/core";
import {
  currentUser,
  mustUser,
  mustAdmin,
  challenge,
  verifyLogin,
  sessionCookie,
  logout,
} from "@/server/auth";
import {
  configSchema,
  getConfig,
  publicConfig,
  masked,
  saveConfig,
  testConfig,
  publishConfig,
  log,
  configWorkspace,
  saveConfigSection,
  rollbackConfig,
} from "@/server/config";
import {
  documentAccess,
  owner,
  materialize,
  createCloud,
  parseResumeInput,
  claimResume,
  acquireLease,
  refreshLease,
  commitLease,
  releaseLease,
  restoreVersion,
  snapshot,
  notify,
  usage,
  getUsage,
  checkGrowth,
} from "@/server/services/documents";
import { collaborationURL, ticket } from "@/server/collaboration/access";
import { hasEditSharing, syncOwnerDocument } from "@/server/services/document-sync";
import * as Y from "yjs";
import {
  setShare,
  listShares,
  preview,
  recordEvent,
} from "@/server/services/sharing";
import { upload, readAsset, storage } from "@/server/services/storage";
import {
  createOrder,
  verifyOrder,
  publicOrder,
} from "@/server/services/payments";
import { runAI } from "@/server/services/ai";
import { saveTheme, publishTheme } from "@/server/services/themes";
import {
  fromTemplate,
  saveTemplate,
  publishTemplate,
} from "@/server/services/templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const uuid = z.string().uuid(),
  str = z.string().max(200000);
const json = (value: unknown, status = 200, headers?: HeadersInit) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
type Context = { params: Promise<{ path: string[] }> };
async function handle(request: Request, context: Context) {
  try {
    const { path } = await context.params,
      route = path.join("/"),
      method = request.method;
    const url = new URL(request.url),
      share = url.searchParams.get("share") || undefined;
    if (method !== "GET") assertOrigin(request);
    if (route === "status" && method === "GET") {
      let ready = false;
      if (process.env.DATABASE_URL) {
        try {
          await db().execute(sql.raw("select 1 from moge.users limit 1"));
          ready = true;
        } catch {}
      }
      return json({
        database: ready,
        wallet: ready && !!process.env.NEXT_PUBLIC_REOWN_PROJECT_ID,
        collaboration:
          ready && !!process.env.COLLAB_SECRET && !!collaborationURL(),
        storage:
          !!process.env.SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY,
        config: publicConfig(
          ready ? await getConfig() : configSchema.parse({}),
        ),
      });
    }
    if (route === "auth/session" && method === "GET") {
      const u = process.env.DATABASE_URL ? await currentUser(request) : null;
      return json({ user: u ? { ...u, admin: isAdmin(u.wallet) } : null });
    }
    requireThat(
      process.env.DATABASE_URL,
      503,
      "云端服务尚未配置，请稍后重试",
      "NOT_CONFIGURED",
    );
    if (route === "auth/challenge" && method === "POST")
      return json(await challenge(request));
    if (route === "auth/verify" && method === "POST") {
      const b = z
        .object({
          id: z.string().max(300),
          message: z.string().max(4000),
          signature: z.string().regex(/^0x[a-fA-F0-9]+$/),
        })
        .parse(await body(request));
      const result = await verifyLogin(b.id, b.message, b.signature as "0x");
      return json(
        { user: { ...result.user, admin: isAdmin(result.user.wallet) } },
        200,
        { "Set-Cookie": sessionCookie(result.raw) },
      );
    }
    if (route === "auth/logout" && method === "POST") {
      await logout(request);
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
    }
    if (path[0] === "share" && path[1]) {
      const token = path[1];
      requireThat(
        /^(?:[A-Za-z0-9]{5}|[\w-]{40,80})$/.test(token),
        404,
        "分享链接无效",
      );
      const s = await preview(token, path[2] === "pdf");
      if (method === "GET" && !path[2])
        return json({ resume: s.snapshot, pdf: s.pdf });
      if (method === "POST" && path[2] === "view") {
        const b = z
          .object({ source: z.string().max(2048).optional() })
          .parse(await request.json().catch(() => ({})));
        await recordEvent(request, s.documentId, "view", b.source || "");
        return json({ ok: true });
      }
      if (method === "POST" && path[2] === "pdf") {
        await recordEvent(request, s.documentId, "download");
        return json({ resume: s.snapshot });
      }
    }
    if (path[0] === "assets" && path[1] && method === "GET")
      return readAsset(uuid.parse(path[1]), await currentUser(request), share);
    const communityResponse = await communityRoute(request, path);
    if (communityResponse) return communityResponse;
    const u = await mustUser(request);
    if (route === "account" && method === "GET") {
      const c = await getConfig(),
        used = await usage(u);
      const jobs = await db()
        .select({ day: aiJobs.day, status: aiJobs.status })
        .from(aiJobs)
        .where(eq(aiJobs.userId, u.id));
      return json({
        user: { ...u, admin: isAdmin(u.wallet) },
        usage: used,
        quotas: c.quotas,
        ai: publicConfig(c).ai,
        jobs,
      });
    }
    if (route === "resumes" && method === "GET")
      return json(
        await db()
          .select({
            id: documents.id,
            resume: documents.resume,
            revision: documents.revision,
            sourceKind: documents.sourceKind,
            updatedAt: documents.updatedAt,
          })
          .from(documents)
          .where(and(eq(documents.ownerId, u.id), eq(documents.deleted, false)))
          .orderBy(desc(documents.updatedAt)),
      );
    if (route === "resumes" && method === "POST") {
      const b = z
        .object({
          resume: z.unknown().optional(),
          templateId: z.string().optional(),
          requestId: z.string().uuid().optional(),
        })
        .parse(await body(request));
      await rateLimit("create:"+u.id,40);
      const d = b.templateId
        ? await fromTemplate(u, b.templateId, b.requestId)
        : await createCloud(u, await freezeAssets(u, parseResumeInput(b.resume)), b.requestId);
      return json({ id: d.id }, 201);
    }
    if (route === "claims" && method === "GET")
      return json(
        await db()
          .select({ localId: claims.localId, documentId: claims.documentId })
          .from(claims)
          .innerJoin(documents, eq(documents.id, claims.documentId))
          .where(and(eq(claims.userId, u.id), eq(documents.deleted, false))),
      );
    if (route === "claims" && method === "POST") {
      const b = z
        .object({
          resume: z.unknown(),
          choice: z.enum(["inspect", "copy", "replace", "skip"]),
          history: snapshotSchema.array().max(30).default([]),
        })
        .parse(await body(request, 25_000_000));
      await rateLimit("claim:"+u.id,40);
      const resume=await freezeAssets(u,resumeSchema.parse(b.resume));
      const history=await Promise.all(b.history.map(async h=>({...h,resume:await freezeAssets(u,h.resume)})));
      return json(await claimResume(u, resume, b.choice, history));
    }
    if (path[0] === "collaborate" && path[1] && method === "GET") {
      const [s] = await db()
        .select()
        .from(shares)
        .where(
          and(
            eq(shares.token, path[1]),
            eq(shares.mode, "edit"),
            eq(shares.enabled, true),
          ),
        );
      requireThat(s, 404, "编辑链接已关闭");
      await documentAccess(u, s.documentId, path[1]);
      return json({ id: s.documentId, share: path[1] });
    }
    if (path[0] === "resumes" && path[1]) {
      const id = uuid.parse(path[1]),
        action = path[2];
      const d = await documentAccess(u, id, share);
      if (!action && method === "GET") {
        const live = await materialize(id);
        try {
          const collaborative = await hasEditSharing(id);
          return json({
            resume: live.resume,
            revision: live.row.revision,
            epoch: live.row.epoch,
            owner: d.ownerId === u.id,
            collaborative,
            state: !collaborative && d.ownerId === u.id
              ? Buffer.from(Y.encodeStateAsUpdate(live.doc)).toString("base64")
              : undefined,
            sourceKind: d.sourceKind,
          });
        } finally {
          live.doc.destroy();
        }
      }
      if (action === "sync" && method === "POST") {
        const encoded = z.string().max(2_700_000).regex(/^[A-Za-z0-9+/]*={0,2}$/);
        const input = z.object({
          epoch: z.number().int().nonnegative(),
          update: encoded,
          vector: encoded.max(200000),
        }).parse(await body(request, 3_000_000));
        return json(await syncOwnerDocument(u, id, input));
      }
      if (!action && method === "DELETE") {
        await db().transaction(async (tx) => {
          await lock(tx, "user:" + u.id);
          await lock(tx, "doc:" + id);
          await owner(u, id, tx);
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
        await owner(u,id);
        const b=z.object({requestId:z.string().uuid()}).parse(await body(request));
        const resume=await freezeAssets(u,(await materialize(id)).resume);
        const saved=await createCloud(u,{...resume,title:(resume.title.slice(0,74)+' · 副本')},b.requestId,
          {sourceKind:d.sourceKind||undefined,sourceTemplate:d.sourceTemplate||undefined,sourceVersion:d.sourceVersion||undefined});
        return json({id:saved.id},201);
      }
      if (action === "rename" && method === "PATCH") {
        await owner(u,id);
        const b=z.object({title:z.string().trim().min(1).max(80)}).parse(await body(request));
        const l=await acquireLease(u,id);
        try { await commitLease(u,id,l.token,{...l.resume,title:b.title}); }
        finally { await releaseLease(u,id,l.token); }
        return json({ok:true});
      }
      if (action === "join" && method === "POST")
        return json(await ticket(request, u, id, share));
      if (action === "lease" && method === "POST")
        return json(await acquireLease(u, id, share));
      if (action === "lease" && method === "PATCH") {
        const b = z.object({ token: str }).parse(await body(request));
        return json(await refreshLease(u, id, b.token, share));
      }
      if (action === "lease" && method === "DELETE") {
        const b = z.object({ token: str }).parse(await body(request));
        await releaseLease(u, id, b.token);
        return json({ ok: true });
      }
      if (action === "source" && method === "POST") {
        const b = z
          .object({ token: str, resume: z.unknown() })
          .parse(await body(request));
        return json(await commitLease(u, id, b.token, b.resume, share));
      }
      if (action === "draft-apply" && method === "POST") {
        const b = z
          .object({ expected: resumeSchema, resume: resumeSchema })
          .parse(await body(request));
        const l = await acquireLease(u, id, share);
        try {
          requireThat(
            sameResumeContent(l.resume, b.expected),
            409,
            "云端已有新修改，请重新读取并对比",
            "CONTENT_CHANGED",
          );
          return json(
            await commitLease(
              u,
              id,
              l.token,
              b.resume,
              share,
              "本机草稿应用前备份",
            ),
          );
        } finally {
          await releaseLease(u, id, l.token);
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
        const l = await acquireLease(u, id, share);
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
            await commitLease(u, id, l.token, { ...l.resume, markdown }, share),
          );
        } finally {
          await releaseLease(u, id, l.token);
        }
      }
      if (action === "history" && method === "GET") {
        await documentAccess(u, id, share);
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
        const d = await documentAccess(u, id, share);
        const b = z.object({ label: z.string().max(80).optional() }).parse(
          await request.json().catch(() => ({})),
        );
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
        await owner(u, id);
        const b = z.object({ versionId: uuid }).parse(await body(request));
        await db()
          .delete(versions)
          .where(
            and(eq(versions.id, b.versionId), eq(versions.documentId, id)),
          );
        return json({ ok: true });
      }
      if (action === "restore" && method === "POST") {
        const b = z.object({ versionId: uuid }).parse(await body(request));
        await restoreVersion(u, id, b.versionId, share);
        return json({ ok: true });
      }
      if (action === "shares" && method === "GET") {
        return json(await listShares(u, id));
      }
      if (action === "shares" && method === "POST") {
        await owner(u, id);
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
            u,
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
        await owner(u, id);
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
        await owner(u, id);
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
        return json(await upload(u, id, file, share));
      }
    }
    if (path[0] === "assets" && path[1] && method === "DELETE") {
      const id = uuid.parse(path[1]),
        [a] = await db()
          .select()
          .from(assets)
          .where(and(eq(assets.id, id), eq(assets.ownerId, u.id)));
      requireThat(a, 404, "附件不存在");
      await db().transaction(async (tx) => {
        await lock(tx, "user:" + u.id);
        await lock(tx, "doc:" + a.documentId);
        await owner(u, a.documentId, tx);
        const [current] = await tx
          .select()
          .from(assets)
          .where(eq(assets.id, id));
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
    if (route === "orders" && method === "GET")
      return json(
        (
          await db()
            .select()
            .from(orders)
            .where(eq(orders.userId, u.id))
            .orderBy(desc(orders.createdAt))
        ).map(publicOrder),
      );
    if (route === "orders" && method === "POST")
      return json(publicOrder(await createOrder(u)), 201);
    if (path[0] === "orders" && path[1]) {
      const id = uuid.parse(path[1]);
      if (method === "DELETE") {
        await db().transaction(async (tx) => {
          await lock(tx, "user:" + u.id);
          const [o] = await tx
            .select()
            .from(orders)
            .where(and(eq(orders.id, id), eq(orders.userId, u.id)));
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
          .where(and(eq(orders.id, id), eq(orders.userId, u.id)));
        requireThat(o, 404, "订单不存在");
        if (o.status === "pending")
          await db()
            .update(orders)
            .set({ submittedHash: b.hash.toLowerCase() })
            .where(and(eq(orders.id, id), eq(orders.status, "pending")));
        return json(publicOrder(await verifyOrder(u, id, b.hash)));
      }
    }
    if (route === "ai" && method === "POST") {
      const b = z
        .object({
          task: z.enum(["diagnose", "polish", "translate"]),
          text: str,
          consent: z.literal(true),
          revision: z.string().length(64),
          targetLanguage: z.enum(translationLanguages).optional(),
        })
        .parse(await body(request));
      return json(
        await runAI(
          u,
          b.task,
          b.text
            .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
            .replace(/<img\b[^>]*>/gi, "")
            .replace(/data:image\/[^\s"'<>]+/gi, ""),
          b.revision,
          b.task === "translate" ? b.targetLanguage : undefined,
        ),
      );
    }
    if (path[0] === "admin") {
      const admin = await mustAdmin(request);
      if (route === "admin/workspace" && method === "GET")
        return json(await configWorkspace());
      if (route === "admin/workspace" && method === "PATCH") {
        const b = z
          .object({
            section: z.enum(["ai", "billing"]),
            config: z.unknown(),
            expectedHead: z.string().uuid().nullable(),
          })
          .parse(await body(request));
        return json(
          {
            id: await saveConfigSection(
              b.section,
              b.config,
              b.expectedHead,
              admin.wallet,
            ),
          },
          201,
        );
      }
      if (
        method === "GET" &&
        path.length === 2 &&
        ["users", "orders", "audit", "templates", "themes"].includes(path[1]) &&
        url.searchParams.has("page")
      )
        return json(await adminList(path[1], url.searchParams));
      if (route === "admin/config" && method === "GET") {
        const rows = await db()
          .select()
          .from(configs)
          .orderBy(desc(configs.createdAt))
          .limit(30);
        return json({
          current: masked(await getConfig()),
          versions: rows.map((r) => ({
            ...r,
            value: masked(configSchema.parse(r.value)),
          })),
        });
      }
      if (route === "admin/config" && method === "POST") {
        const raw = await body(request);
        const envelope = z
          .object({ config: z.unknown(), baseId: z.string().uuid().optional() })
          .safeParse(raw);
        return json(
          {
            id: await saveConfig(
              envelope.success ? envelope.data.config : raw,
              admin.wallet,
              envelope.success ? envelope.data.baseId : undefined,
            ),
          },
          201,
        );
      }
      if (path[1] === "config" && path[2]) {
        const id = uuid.parse(path[2]);
        if (path[3] === "test" && method === "POST") {
          await testConfig(id);
          await log(admin.wallet, "config.test", id);
          return json({ ok: true });
        }
        if (path[3] === "publish" && method === "POST") {
          const b = z
            .object({ expectedHead: z.string().uuid().nullable().optional() })
            .parse(request.body ? await body(request) : {});
          await publishConfig(id, admin.wallet, b.expectedHead);
          return json({ ok: true });
        }
        if (path[3] === "rollback" && method === "POST") {
          const b = z
            .object({ expectedHead: z.string().uuid().nullable().optional() })
            .parse(request.body ? await body(request) : {});
          return json({
            id: await rollbackConfig(id, admin.wallet, b.expectedHead),
          });
        }
      }
      if (
        method === "GET" &&
        path.length === 3 &&
        ["templates", "themes"].includes(path[1])
      ) {
        const table = path[1] === "templates" ? templateRows : themeRows;
        const [row] = await db()
          .select()
          .from(table)
          .where(eq(table.id, path[2]));
        requireThat(row, 404, "内容不存在");
        return json(row);
      }
      if (route === "admin/themes" && method === "GET")
        return json(
          await db().select().from(themeRows).orderBy(themeRows.position),
        );
      if (route === "admin/themes" && method === "POST") {
        const b = z
          .object({ theme: z.unknown(), position: z.number().int().min(0) })
          .parse(await body(request));
        await saveTheme(b.theme, b.position, admin.wallet);
        return json({ ok: true });
      }
      if (path[1] === "themes" && path[2] && method === "POST") {
        const b = z.object({ active: z.boolean() }).parse(await body(request));
        await publishTheme(path[2], b.active, admin.wallet);
        return json({ ok: true });
      }
      if (route === "admin/templates" && method === "GET")
        return json(
          await db().select().from(templateRows).orderBy(templateRows.position),
        );
      if (route === "admin/templates" && method === "POST") {
        const b = z
          .object({ template: z.unknown(), position: z.number().int().min(0) })
          .parse(await body(request));
        return json(await saveTemplate(b.template, b.position, admin.wallet));
      }
      if (path[1] === "templates" && path[2] && method === "POST") {
        const b = z.object({ active: z.boolean() }).parse(await body(request));
        await publishTemplate(path[2], b.active, admin.wallet);
        return json({ ok: true });
      }
      if (route === "admin/users" && method === "GET")
        return json(
          await db()
            .select()
            .from(users)
            .orderBy(desc(users.createdAt))
            .limit(500),
        );
      if (path[1] === "users" && path[2] && method === "PATCH") {
        const b = z
          .object({ vip: z.boolean(), reason: z.string().min(3).max(500) })
          .parse(await body(request));
        const id = uuid.parse(path[2]);
        await db().transaction(async (tx) => {
          await lock(tx, "user:" + id);
          const [target] = await tx
            .update(users)
            .set({ vip: b.vip })
            .where(eq(users.id, id))
            .returning();
          requireThat(target, 404, "用户不存在");
          await tx.insert(audit).values({
            actor: admin.wallet,
            action: "vip.manual",
            target: id,
            detail: b,
          });
        });
        return json({ ok: true });
      }
      if (route === "admin/orders" && method === "GET")
        return json(
          (
            await db()
              .select()
              .from(orders)
              .orderBy(desc(orders.createdAt))
              .limit(500)
          ).map(publicOrder),
        );
      if (path[1] === "orders" && path[2] && method === "POST") {
        const b = z.object({ hash: z.string() }).parse(await body(request));
        const id = uuid.parse(path[2]);
        const result = await verifyOrder(admin, id, b.hash, true);
        await log(admin.wallet, "order.recheck", id);
        return json(publicOrder(result));
      }
      if (path[1] === "orders" && path[2] && method === "DELETE") {
        const id = uuid.parse(path[2]);
        const [o] = await db().select().from(orders).where(eq(orders.id, id));
        requireThat(o, 404, "订单不存在");
        await db().transaction(async (tx) => {
          await lock(tx, "user:" + o.userId);
          const [result] = await tx
            .update(orders)
            .set({ status: "cancelled" })
            .where(and(eq(orders.id, id), eq(orders.status, "pending")))
            .returning();
          requireThat(result, 409, "仅可取消待支付订单");
          await tx.insert(audit).values({
            actor: admin.wallet,
            action: "order.cancel",
            target: id,
          });
        });
        return json({ ok: true });
      }
      if (route === "admin/audit" && method === "GET")
        return json(
          await db()
            .select()
            .from(audit)
            .orderBy(desc(audit.createdAt))
            .limit(200),
        );
      if (route === "admin/stats" && method === "GET") {
        const [account] = await db()
          .select({
            users: sql.raw("count(*)::int"),
            vip: sql.raw("count(*) filter (where vip)::int"),
          })
          .from(users);
        const orderStats = await db()
          .select({ status: orders.status, count: sql.raw("count(*)::int") })
          .from(orders)
          .groupBy(orders.status);
        const [traffic] = await db()
          .select({
            views: sql.raw("coalesce(sum(views),0)::int"),
            downloads: sql.raw("coalesce(sum(downloads),0)::int"),
            visitors: sql.raw("coalesce(sum(visitors),0)::int"),
          })
          .from(eventTotals);
        const [templateCount] = await db()
          .select({
            total: sql.raw("count(*)::int"),
            active: sql.raw("count(*) filter (where active)::int"),
          })
          .from(templateRows);
        const ai = await db()
          .select({
            day: aiJobs.day,
            calls: sql.raw("count(*)::int"),
            tokens: sql.raw("sum(tokens)::int"),
            cost: sql.raw("sum(cost::numeric)::text"),
          })
          .from(aiJobs)
          .groupBy(aiJobs.day)
          .orderBy(desc(aiJobs.day))
          .limit(30);
        return json({
          account,
          orders: orderStats,
          traffic,
          templates: templateCount,
          ai,
        });
      }
    }
    return json({ message: "接口不存在" }, 404);
  } catch (error) {
    if (error instanceof z.ZodError)
      return json(
        {
          message: error.issues.map((x) => x.message).join("；"),
          code: "INVALID_INPUT",
        },
        400,
      );
    if (error instanceof Problem)
      return json(
        { message: error.message, code: error.code, detail: error.detail },
        error.status,
      );
    console.error(
      "Platform request failed:",
      JSON.stringify({
        path: new URL(request.url).pathname,
        name: error instanceof Error ? error.name : "Unknown",
        stack:
          error instanceof Error
            ? error.stack?.split("\n").slice(1, 6).join("\n")
            : undefined,
        cause:
          error instanceof Error && error.cause instanceof Error
            ? error.cause.name
            : undefined,
      }),
    );
    return json(
      {
        message: "服务暂不可用，请稍后重试；未同步改动仍保留在当前设备",
        code: "SERVICE_ERROR",
      },
      503,
    );
  }
}
export const GET = handle,
  POST = handle,
  PATCH = handle,
  DELETE = handle;
