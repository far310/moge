import { Server } from "@hocuspocus/server";
import { Client } from "pg";
import * as Y from "yjs";
import { yDocToProsemirrorJSON } from "@tiptap/y-tiptap";
import { eq, desc } from "drizzle-orm";
import { db, lock } from "../db";
import { documents, versions, leases } from "../db/schema";
import { bytesOf } from "@/server/services/resume/byte-size";
import { matchesPlatformOrigin } from "@/server/http/origin";
import { requireThat } from "@/server/http/problem";
import {
  materialize,
  capacity,
  snapshot,
  getUsage,
  checkGrowth,
} from "../services/resume/documents";
import { project } from "@/features/editor/collaboration/content";
import { documentSchema } from "@/features/editor/collaboration/collaboration-schema";
import { checkAccess, readTicket, type Access } from "./access";

export async function startCollaboration(
  port = Number(process.env.COLLAB_PORT || 1234),
) {
  let stopping = false;
  const pending = new Set<Promise<unknown>>();
  function track<T>(promise: Promise<T>) {
    pending.add(promise);
    void promise.finally(() => pending.delete(promise)).catch(() => {});
    return promise;
  }
  const server = new Server<Access>({
    port,
    address: process.env.COLLAB_HOST || "127.0.0.1",
    maxDebounce: 1000,
    debounce: 300,
    async onConnect({ requestHeaders }) {
      requireThat(!stopping, 503, "协作服务正在重启，请稍后重连");
      const origin = requestHeaders.get("origin");
      requireThat(
        !origin || matchesPlatformOrigin(origin),
        403,
        "协作来源不匹配",
      );
    },
    async onAuthenticate({ token, documentName, connectionConfig }) {
      requireThat(!stopping, 503, "协作服务正在重启，请稍后重连");
      const a = await readTicket(token);
      requireThat(documentName === a.id + ":" + a.epoch, 403, "文档标识不匹配");
      const access = await checkAccess(a);
      const [lease] = await db()
        .select()
        .from(leases)
        .where(eq(leases.documentId, a.id));
      connectionConfig.readOnly =
        access.document.ownerId !== a.uid &&
        !!lease &&
        lease.expiresAt > new Date();
      return a;
    },
    async connected({ connection, context }) {
      // Every outbound frame is reauthorized, including broadcasts already queued at revocation.
      const original = connection.send.bind(connection);
      let queue = Promise.resolve();
      const close = connection.close.bind(connection);
      connection.close = (event) => {
        const guarded = connection.send;
        connection.send = original;
        try {
          close(event);
        } finally {
          connection.send = guarded;
        }
      };
      connection.send = (message) => {
        if (stopping) return;
        queue = track(
          queue
            .then(async () => {
              if (stopping) return;
              await checkAccess(context);
              if (!stopping) original(message);
            })
            .catch(() => {
              connection.close({ code: 4403, reason: "权限或文档版本已变更" });
            }),
        );
      };
    },
    async onLoadDocument({ context }) {
      return (await materialize(context.id)).doc;
    },
    async beforeHandleMessage({ context, update, connection }) {
      try {
        requireThat(update.byteLength < 2_000_000, 413, "协作更新过大");
        await checkAccess(context);
      } catch (e) {
        connection.close({ code: 4403, reason: "权限已变更" });
        throw e;
      }
    },
    async beforeSync({ context, type, payload, connection }) {
      if (type === 0 || connection.readOnly) {
        await checkAccess(context);
        return;
      }
      try {
        const initial = await checkAccess(context, true);
        await db().transaction(async (tx) => {
          await lock(tx, "user:" + initial.document.ownerId);
          await lock(tx, "doc:" + context.id);
          const { document: d } = await checkAccess(context, true, tx);
          const { doc } = await materialize(context.id, tx);
          const beforeState = Buffer.from(Y.encodeStateAsUpdate(doc));
          Y.applyUpdate(doc, payload);
          if (beforeState.equals(Buffer.from(Y.encodeStateAsUpdate(doc))))
            return;
          const used = (await getUsage(tx, d.ownerId)).bytes;
          const resume = project(doc, d.resume);
          documentSchema()
            .nodeFromJSON(yDocToProsemirrorJSON(doc, "default"))
            .check();
          const { resumeSchema } = await import("@/features/resume/model/model");
          resumeSchema.parse(resume);
          const state = Buffer.from(Y.encodeStateAsUpdate(doc));
          requireThat(state.length < 2_000_000, 413, "文档过大");
          const [last] = await tx
            .select()
            .from(versions)
            .where(eq(versions.documentId, d.id))
            .orderBy(desc(versions.createdAt))
            .limit(1);
          if (!last || last.createdAt.getTime() < Date.now() - 300000)
            await snapshot(tx, d.id, "协作自动备份");

          await tx
            .update(documents)
            .set({
              resume,
              ystate: state,
              bytes: state.length + bytesOf(resume),
              revision: d.revision + 1,
              updatedAt: new Date(),
            })
            .where(eq(documents.id, d.id));
          await checkGrowth(tx, d.ownerId, used);
        });
      } catch (e) {
        connection.sendStateless(
          JSON.stringify({
            error: e instanceof Error ? e.message : "保存失败",
            saved: false,
          }),
        );
        connection.close({ code: 4409, reason: "保存被拒绝，本地改动已保留" });
        throw e;
      }
    },
    async beforeHandleAwareness({
      context,
      states,
      removedClients,
      connection,
    }) {
      if (!context || !connection) return;
      const { user } = await checkAccess(context);
      for (const [id, state] of states) {
        states.set(id, {
          ...state,
          user: {
            name: user.wallet.slice(0, 6) + "…" + user.wallet.slice(-4),
            color: "#4f5ee8",
          },
        });
      }
      // Hocuspocus tracks each connection's awareness IDs and removes them on disconnect.
      void removedClients;
    },
    async onStateless() {
      /* No client-provided broadcasts. */
    },
    async onStoreDocument() {
      /* Each update is committed in beforeSync, before its synchronization ACK. */
    },
  });
  const listener = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl:
      process.env.DATABASE_SSL === "true"
        ? { rejectUnauthorized: true }
        : undefined,
  });
  await listener.connect();
  await listener.query("LISTEN moge_document");
  listener.on("notification", (msg) => {
    if (!msg.payload) return;
    for (const [name] of server.hocuspocus.documents) {
      if (name.startsWith(msg.payload + ":"))
        server.hocuspocus.closeConnections(name);
    }
  });
  listener.on("error", () => {
    server.hocuspocus.closeConnections();
  });
  const timer = setInterval(() => {
    for (const doc of server.hocuspocus.documents.values()) {
      for (const c of doc.getConnections()) {
        if (!stopping)
          track(
            checkAccess(c.context).catch(() =>
              c.close({ code: 4403, reason: "授权已失效" }),
            ),
          );
      }
    }
  }, 5000);
  await server.listen();
  return {
    server,
    async stop() {
      stopping = true;
      clearInterval(timer);
      await server.destroy();
      await Promise.allSettled([...pending]);
      await listener.end();
    },
  };
}
