import { and, desc, eq } from "drizzle-orm";
import * as Y from "yjs";
import { yDocToProsemirrorJSON } from "@tiptap/y-tiptap";
import { db, lock, type TX } from "@/server/db/index";
import { documents, leases, shares, versions } from "@/server/db/schema";
import type { User } from "@/server/auth/session";
import { bytesOf } from "@/server/services/resume/byte-size";
import { Problem, requireThat } from "@/server/http/problem";
import { documentSchema } from "@/features/editor/collaboration/collaboration-schema";
import { resumeSchema } from "@/features/resume/model/model";
import { project } from "@/features/editor/collaboration/content";
import {
  checkGrowth,
  getUsage,
  materialize,
  notify,
  owner,
  snapshot,
} from "./documents";

export async function hasEditSharing(
  id: string,
  tx: TX | ReturnType<typeof db> = db(),
) {
  const [share] = await tx
    .select({ id: shares.id })
    .from(shares)
    .where(
      and(
        eq(shares.documentId, id),
        eq(shares.mode, "edit"),
        eq(shares.enabled, true),
      ),
    )
    .limit(1);
  return Boolean(share);
}

/** Persist the same Yjs document through HTTP for the document's owner. */
export async function syncOwnerDocument(
  user: User,
  id: string,
  input: {
    epoch: number;
    update: string;
    vector: string;
  },
) {
  return db().transaction(async (tx) => {
    await lock(tx, "user:" + user.id);
    await lock(tx, "doc:" + id);
    const row = await owner(user, id, tx);
    requireThat(
      row.epoch === input.epoch,
      409,
      "原稿版本已变更，未同步改动已暂存，请重新载入后检查。",
      "EPOCH",
    );
    const { doc } = await materialize(id, tx);
    try {
      const before = Buffer.from(Y.encodeStateAsUpdate(doc));
      try {
        Y.applyUpdate(doc, Buffer.from(input.update, "base64"));
        documentSchema()
          .nodeFromJSON(yDocToProsemirrorJSON(doc, "default"))
          .check();
      } catch {
        throw new Problem(400, "简历更新格式无效");
      }
      const state = Buffer.from(Y.encodeStateAsUpdate(doc));
      const changed = !before.equals(state);
      const collaborative = await hasEditSharing(id, tx);
      if (changed) {
        const [lease] = await tx
          .select()
          .from(leases)
          .where(eq(leases.documentId, id));
        requireThat(
          !lease || lease.expiresAt < new Date(),
          409,
          "原稿正在独占编辑，请稍后重试",
          "LEASE",
        );
        requireThat(state.length < 2_000_000, 413, "文档过大");
        const resume = resumeSchema.parse(project(doc, row.resume));
        const used = (await getUsage(tx, user.id)).bytes;
        const [last] = await tx
          .select()
          .from(versions)
          .where(eq(versions.documentId, id))
          .orderBy(desc(versions.createdAt))
          .limit(1);
        if (!last || last.createdAt.getTime() < Date.now() - 300000)
          await snapshot(tx, id, "自动保存前备份");
        await tx
          .update(documents)
          .set({
            resume,
            ystate: state,
            bytes: state.length + bytesOf(resume),
            revision: row.revision + 1,
            updatedAt: new Date(),
          })
          .where(eq(documents.id, id));
        await checkGrowth(tx, user.id, used);
        // An edit share may have been enabled while this HTTP save was in flight.
        if (collaborative) await notify(tx, id);
      }
      let update: Uint8Array;
      try {
        update = Y.encodeStateAsUpdate(
          doc,
          Buffer.from(input.vector, "base64"),
        );
      } catch {
        throw new Problem(400, "简历同步标记无效");
      }
      return {
        update: Buffer.from(update).toString("base64"),
        vector: Buffer.from(Y.encodeStateVector(doc)).toString("base64"),
        epoch: row.epoch,
        collaborative,
        revision: row.revision + Number(changed),
      };
    } finally {
      doc.destroy();
    }
  });
}
