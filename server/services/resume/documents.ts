import { and, eq, desc, sql, gt } from "drizzle-orm";
import * as Y from "yjs";
import { db, lock, type TX } from "@/server/db/index";
import {
  assets,
  claims,
  documents,
  leases,
  shares,
  updates,
  versions,
} from "@/server/db/schema";
import { bytesOf } from "@/server/services/resume/byte-size";
import { hash, token } from "@/server/security/crypto";
import { isAdmin } from "@/server/auth/permissions";
import { requireThat } from "@/server/http/problem";
import { getConfig } from "../settings/config";
import type { User } from "@/server/auth/session";
import { fromResume, project, decode } from "@/features/editor/collaboration/content";
import { idempotent } from "../account/credits";
import { resumeTitle } from "@/features/resume/model/resume-title";
import { resumeSchema, snapshotSchema } from "@/features/resume/model/model";
import type { Resume, Snapshot } from "@/types/business/resume/model";
export async function documentAccess(
  user: User,
  id: string,
  shareToken?: string,
  tx: TX | ReturnType<typeof db> = db(),
) {
  const [d] = await tx
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), eq(documents.deleted, false)));
  requireThat(d, 404, "简历不存在");
  if (d.ownerId !== user.id) {
    requireThat(shareToken, 403, "无权访问该简历");
    const [s] = await tx
      .select()
      .from(shares)
      .where(
        and(
          eq(shares.documentId, id),
          eq(shares.token, shareToken),
          eq(shares.mode, "edit"),
          eq(shares.enabled, true),
        ),
      );
    requireThat(s, 403, "编辑分享已关闭或无效");
  }
  return d;
}
export async function owner(
  user: User,
  id: string,
  tx: TX | ReturnType<typeof db> = db(),
) {
  const d = await documentAccess(user, id, undefined, tx);
  requireThat(d.ownerId === user.id, 403, "仅简历所有者可操作");
  return d;
}
export async function getUsage(tx: TX | ReturnType<typeof db>, userId: string) {
  const [current] = await tx
    .select({
      count: sql.raw("count(*)::int"),
      total: sql.raw("coalesce(sum(bytes),0)::text"),
    })
    .from(documents)
    .where(and(eq(documents.ownerId, userId), eq(documents.deleted, false)));
  const [history] = await tx
    .select({
      total: sql.raw(
        'coalesce(sum(octet_length("moge"."versions"."ystate")+octet_length("moge"."versions"."resume"::text)),0)::text',
      ),
    })
    .from(versions)
    .innerJoin(documents, eq(documents.id, versions.documentId))
    .where(and(eq(documents.ownerId, userId), eq(documents.deleted, false)));
  const [files] = await tx
    .select({ total: sql.raw("coalesce(sum(size),0)::text") })
    .from(assets)
    .innerJoin(documents, eq(documents.id, assets.documentId))
    .where(and(eq(documents.ownerId, userId), eq(documents.deleted, false)));
  const [published] = await tx
    .select({
      total: sql.raw("coalesce(sum(octet_length(snapshot::text)),0)::text"),
    })
    .from(shares)
    .innerJoin(documents, eq(documents.id, shares.documentId))
    .where(and(eq(documents.ownerId, userId), eq(documents.deleted, false)));
  return {
    count: Number(current.count),
    bytes:
      Number(current.total) +
      Number(history.total) +
      Number(files.total) +
      Number(published.total),
  };
}
export async function capacity(
  tx: TX,
  userId: string,
  delta: number,
  count = 0,
) {
  const { users } = await import("@/server/db/schema");
  const [u] = await tx.select().from(users).where(eq(users.id, userId));
  if (u && isAdmin(u.wallet)) return;
  const config = await getConfig();
  const used = await getUsage(tx, userId);
  requireThat(
    count <= 0 ||
      used.count + count <=
        (u.vip ? config.quotas.vipCount : config.quotas.freeCount),
    409,
    "已达云端简历数量上限",
    "QUOTA",
  );
  requireThat(
    delta <= 0 ||
      used.bytes + delta <=
        (u.vip ? config.quotas.vipMB : config.quotas.freeMB) * 1024 * 1024,
    409,
    "云端容量不足，请清理历史或附件后重试；当前编辑内容会在恢复连接后继续同步。",
    "QUOTA",
  );
}
export async function checkGrowth(tx: TX, userId: string, before: number) {
  const after = await getUsage(tx, userId);
  const { users } = await import("@/server/db/schema");
  const [u] = await tx.select().from(users).where(eq(users.id, userId));
  if (u && isAdmin(u.wallet)) return;
  const c = await getConfig();
  requireThat(
    after.bytes <= before ||
      after.bytes <= (u.vip ? c.quotas.vipMB : c.quotas.freeMB) * 1024 * 1024,
    409,
    "云端容量不足，请清理历史或附件后重试；当前编辑内容会在恢复连接后继续同步。",
    "QUOTA",
  );
}
export async function materialize(
  id: string,
  tx: TX | ReturnType<typeof db> = db(),
) {
  const [row] = await tx.select().from(documents).where(eq(documents.id, id));
  requireThat(row?.ystate, 404, "协作文档未初始化");
  const doc = decode(row.ystate);
  const logs = await tx
    .select()
    .from(updates)
    .where(eq(updates.documentId, id))
    .orderBy(updates.id);
  for (const u of logs) Y.applyUpdate(doc, u.data);
  return { row, doc, resume: project(doc, row.resume) };
}
export async function snapshot(tx: TX, id: string, label: string) {
  const { doc, resume } = await materialize(id, tx);
  const state = Buffer.from(Y.encodeStateAsUpdate(doc));
  await tx
    .insert(versions)
    .values({ documentId: id, label, resume, ystate: state });
  const rows = await tx
    .select({ id: versions.id })
    .from(versions)
    .where(eq(versions.documentId, id))
    .orderBy(desc(versions.createdAt));
  for (const r of rows.slice(30))
    await tx.delete(versions).where(eq(versions.id, r.id));
}
export async function notify(tx: TX, id: string) {
  await tx.execute(sql`select pg_notify('moge_document',${id})`);
}
export function parseResumeInput(value: unknown) {
  requireThat(value && typeof value === 'object',400,'简历格式无效');
  const raw=value as Partial<Resume>;
  return resumeSchema.parse({...raw,title:resumeTitle(raw.markdown||'',raw.title)});
}
export async function createCloudInTransaction(tx: TX, user: User, value: unknown,
  provenance: { sourceTemplate?: string; sourceVersion?: string; sourceKind?: string } = {}) {
  const resume = parseResumeInput(value);
  const id = crypto.randomUUID(), r = { ...resume, id };
  requireThat(!JSON.stringify(r).includes('moge-photo:'), 400, '照片尚未还原，请重新读取本地备份');
  const refs = JSON.stringify(r).matchAll(/\/api\/platform\/assets\/([a-f0-9-]{36})/g);
  for (const m of refs) {
    const [asset] = await tx.select().from(assets).where(and(eq(assets.id,m[1]),eq(assets.ownerId,user.id)));
    requireThat(asset,403,'简历包含无权访问的私有素材');
  }
  const ystate = Buffer.from(Y.encodeStateAsUpdate(fromResume(r)));
  await capacity(tx, user.id, ystate.length + bytesOf(r), 1);
  const [saved] = await tx.insert(documents).values({ id, ownerId:user.id, resume:r, ystate,
    bytes:ystate.length+bytesOf(r), ...provenance }).returning();
  return saved;
}
export async function createCloud(user: User, value: unknown, requestId?: string,
  provenance: { sourceTemplate?: string; sourceVersion?: string; sourceKind?: string } = {}) {
  return db().transaction(async tx => {
    const create = async () => {
      await lock(tx, 'user:' + user.id);
      return createCloudInTransaction(tx,user,value,provenance);
    };
    if (requestId) { const parsed=parseResumeInput(value); return idempotent(tx,user.id,'create:'+requestId,{resume:{...parsed,id:'',createdAt:'',updatedAt:''},provenance},create); }
    return create();
  });
}
async function migrateHistory(tx: TX, id: string, history: Snapshot[]) {
  for (const h of history) {
    const r = { ...h.resume, id };
    requireThat(!JSON.stringify(r).includes('moge-photo:'),400,'历史照片尚未还原');
    const ystate = Buffer.from(Y.encodeStateAsUpdate(fromResume(r)));
    await tx.insert(versions).values({documentId:id,resume:r,ystate,label:'迁移 · '+h.label,createdAt:new Date(h.savedAt)});
  }
  const rows = await tx.select({id:versions.id}).from(versions).where(eq(versions.documentId,id)).orderBy(desc(versions.createdAt));
  for (const v of rows.slice(30)) await tx.delete(versions).where(eq(versions.id,v.id));
}
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, x]) => [k, canonical(x)]),
    );
  return v;
}
function contentHash(r: Resume) {
  const n = project(fromResume(r), r);
  return hash(
    JSON.stringify(canonical({ ...n, id: "", createdAt: "", updatedAt: "" })),
  );
}
export async function claimResume(
  user: User,
  value: unknown,
  choice: "copy" | "replace" | "skip" | "inspect",
  historyValue: unknown = [],
) {
  const local = resumeSchema.parse(value);
  const history = snapshotSchema.array().max(30).parse(historyValue);
  const fingerprint = hash(JSON.stringify({content:contentHash(local),history}));
  return db().transaction(async (tx) => {
    await lock(tx, `user:${user.id}`);
    const [previous] = await tx
      .select()
      .from(claims)
      .where(and(eq(claims.userId, user.id), eq(claims.localId, local.id)));
    if (previous) {
      await lock(tx, "doc:" + previous.documentId);
      const [d] = await tx
        .select()
        .from(documents)
        .where(
          and(
            eq(documents.id, previous.documentId),
            eq(documents.deleted, false),
          ),
        );
      if (d) {
        const live = await materialize(d.id, tx);
        const currentHash = contentHash(live.resume);
        if (previous.hash === fingerprint && currentHash === contentHash(local))
          return { status: "skipped", id: d.id };
        if (choice === "inspect")
          return { status: "conflict", cloud: live.resume, id: d.id };
        if (choice === "skip") return { status: "skipped", id: d.id };
        if (choice === "replace") {
          const [lease] = await tx
            .select()
            .from(leases)
            .where(eq(leases.documentId, d.id));
          requireThat(
            !lease || lease.expiresAt < new Date(),
            409,
            "简历正处于源码独占编辑",
          );
          const before = (await getUsage(tx, user.id)).bytes;
          await snapshot(tx, d.id, "认领覆盖前备份");
          const resume = { ...local, id: d.id, createdAt: d.resume.createdAt };
          const ystate = Buffer.from(Y.encodeStateAsUpdate(fromResume(resume)));
          await tx
            .update(documents)
            .set({
              resume,
              ystate,
              bytes: ystate.length + bytesOf(resume),
              epoch: sql`${documents.epoch}+1`,
              revision: sql`${documents.revision}+1`,
              updatedAt: new Date(),
            })
            .where(eq(documents.id, d.id));
          await tx.delete(updates).where(eq(updates.documentId, d.id));
          await tx
            .update(claims)
            .set({ hash: fingerprint })
            .where(
              and(eq(claims.userId, user.id), eq(claims.localId, local.id)),
            );
          await migrateHistory(tx,d.id,history);
          await checkGrowth(tx, user.id, before);
          await notify(tx, d.id);
          return { status: "replaced", id: d.id };
        }
      }
    }
    if (choice === "skip") return { status: "skipped" };
    if (choice === "inspect") return { status: "ready" };
    const id = crypto.randomUUID(),
      resume = { ...local, id };
    const ystate = Buffer.from(Y.encodeStateAsUpdate(fromResume(resume)));
    await capacity(tx, user.id, ystate.length + bytesOf(resume), 1);
    await tx.insert(documents).values({
      id,
      ownerId: user.id,
      resume,
      ystate,
      bytes: ystate.length + bytesOf(resume),
    });
    const beforeHistory = (await getUsage(tx,user.id)).bytes;
    await migrateHistory(tx,id,history);
    await checkGrowth(tx,user.id,beforeHistory);
    await tx
      .insert(claims)
      .values({
        userId: user.id,
        localId: local.id,
        hash: fingerprint,
        documentId: id,
      })
      .onConflictDoUpdate({
        target: [claims.userId, claims.localId],
        set: { hash: fingerprint, documentId: id },
      });
    return { status: "created", id };
  });
}
export async function acquireLease(
  user: User,
  id: string,
  shareToken?: string,
) {
  return db().transaction(async (tx) => {
    await lock(
      tx,
      "user:" + (await documentAccess(user, id, shareToken, tx)).ownerId,
    );
    await lock(tx, "doc:" + id);
    const d = await documentAccess(user, id, shareToken, tx);
    const [existing] = await tx
      .select()
      .from(leases)
      .where(eq(leases.documentId, id));
    requireThat(
      !existing || existing.expiresAt < new Date(),
      409,
      "另一位编辑者正在修改源码",
    );
    const epoch = d.epoch + 1;
    const leaseToken = token();
    await tx
      .insert(leases)
      .values({
        documentId: id,
        userId: user.id,
        token: hash(leaseToken),
        epoch,
        expiresAt: new Date(Date.now() + 120000),
      })
      .onConflictDoUpdate({
        target: leases.documentId,
        set: {
          userId: user.id,
          token: hash(leaseToken),
          epoch,
          expiresAt: new Date(Date.now() + 120000),
        },
      });
    await tx.update(documents).set({ epoch }).where(eq(documents.id, id));
    await notify(tx, id);
    return {
      token: leaseToken,
      epoch,
      resume: (await materialize(id, tx)).resume,
    };
  });
}
export async function commitLease(
  user: User,
  id: string,
  leaseToken: string,
  value: unknown,
  shareToken?: string,
  backupLabel = "源码修改前备份",
) {
  const initial = await documentAccess(user, id, shareToken);
  return db().transaction(async (tx) => {
    await lock(tx, "user:" + initial.ownerId);
    await lock(tx, "doc:" + id);
    const d = await documentAccess(user, id, shareToken, tx);
    const [lease] = await tx
      .select()
      .from(leases)
      .where(eq(leases.documentId, id));
    requireThat(
      lease &&
        lease.userId === user.id &&
        lease.token === hash(leaseToken) &&
        lease.epoch === d.epoch &&
        lease.expiresAt > new Date(),
      409,
      "独占会话已失效，请复制草稿后重新打开",
    );
    const resume = {
      ...resumeSchema.parse(value),
      id,
      createdAt: d.resume.createdAt,
      updatedAt: new Date().toISOString(),
    };
    const before = (await getUsage(tx, d.ownerId)).bytes;
    await snapshot(tx, id, backupLabel);
    const ystate = Buffer.from(Y.encodeStateAsUpdate(fromResume(resume)));
    await tx
      .update(documents)
      .set({
        resume,
        ystate,
        bytes: ystate.length + bytesOf(resume),
        epoch: sql`${documents.epoch}+1`,
        revision: sql`${documents.revision}+1`,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, id));
    await tx.delete(updates).where(eq(updates.documentId, id));
    await tx.delete(leases).where(eq(leases.documentId, id));
    await checkGrowth(tx, d.ownerId, before);
    await notify(tx, id);
    return resume;
  });
}
export async function releaseLease(user: User, id: string, leaseToken: string) {
  await db().transaction(async (tx) => {
    await lock(tx, `doc:${id}`);
    const removed = await tx
      .delete(leases)
      .where(
        and(
          eq(leases.documentId, id),
          eq(leases.userId, user.id),
          eq(leases.token, hash(leaseToken)),
        ),
      )
      .returning();
    if (removed.length) {
      await tx
        .update(documents)
        .set({ epoch: sql.raw("epoch+1") })
        .where(eq(documents.id, id));
      await notify(tx, id);
    }
  });
}

export async function refreshLease(
  user: User,
  id: string,
  leaseToken: string,
  shareToken?: string,
) {
  return db().transaction(async (tx) => {
    await lock(tx, "doc:" + id);
    await documentAccess(user, id, shareToken, tx);
    const [saved] = await tx
      .update(leases)
      .set({ expiresAt: new Date(Date.now() + 120000) })
      .where(
        and(
          eq(leases.documentId, id),
          eq(leases.userId, user.id),
          eq(leases.token, hash(leaseToken)),
          gt(leases.expiresAt, new Date()),
        ),
      )
      .returning();
    requireThat(saved, 409, "独占会话已失效，请保留本地草稿");
    return { expiresAt: saved.expiresAt };
  });
}
export async function usage(user: User) {
  return getUsage(db(), user.id);
}
export async function restoreVersion(
  user: User,
  id: string,
  versionId: string,
  shareToken?: string,
) {
  await documentAccess(user, id, shareToken);
  const [v] = await db()
    .select()
    .from(versions)
    .where(and(eq(versions.id, versionId), eq(versions.documentId, id)));
  requireThat(v, 404, "版本不存在");
  const lease = await acquireLease(user, id, shareToken);
  try {
    return await commitLease(user, id, lease.token, v.resume, shareToken);
  } finally {
    await releaseLease(user, id, lease.token);
  }
}
