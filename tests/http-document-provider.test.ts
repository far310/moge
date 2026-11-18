import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { fromBase64, toBase64 } from "lib0/buffer";
import { HttpDocumentProvider } from "../features/editor/collaboration/http-document-provider";
import type { DocumentSyncRequest, DocumentSyncReply } from "../types/business/editor/sync";

const sessions: HttpDocumentProvider[] = [];
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((provider) => provider.close()));
});

function fixture(
  intercept?: (request: DocumentSyncRequest) => Promise<void>,
  onRefresh = () => {},
) {
  const server = new Y.Doc();
  server.getText("text").insert(0, "原稿");
  const doc = new Y.Doc();
  let requests = 0;
  const provider = new HttpDocumentProvider({
    doc,
    state: toBase64(Y.encodeStateAsUpdate(server)),
    epoch: 1,
    debounceMs: 60000,
    pollMs: 60000,
    onRefresh,
    send: async (request): Promise<DocumentSyncReply> => {
      requests++;
      await intercept?.(request);
      Y.applyUpdate(server, fromBase64(request.update));
      return {
        update: toBase64(
          Y.encodeStateAsUpdate(server, fromBase64(request.vector)),
        ),
        vector: toBase64(Y.encodeStateVector(server)),
        epoch: 1,
        collaborative: false,
        revision: requests,
      };
    },
  });
  sessions.push(provider);
  return {
    doc,
    server,
    provider,
    get requests() {
      return requests;
    },
  };
}

describe("单人云端保存", () => {
  it("直接载入服务器状态，首次打开无需网络握手", async () => {
    const f = fixture();
    expect(f.doc.getText("text").toString()).toBe("原稿");
    expect(f.provider.synced).toBe(true);
    expect(f.requests).toBe(0);
    f.doc.getText("text").insert(2, "已修改");
    expect(f.provider.hasUnsyncedChanges).toBe(true);
    await f.provider.flush();
    expect(f.server.getText("text").toString()).toBe("原稿已修改");
    expect(f.provider.hasUnsyncedChanges).toBe(false);
  });

  it("保存途中继续输入时串行补交，不把较早响应当作全部已保存", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    const f = fixture(async () => {
      if (first) {
        first = false;
        await gate;
      }
    });
    f.doc.getText("text").insert(2, "第一段");
    const saving = f.provider.flush();
    f.doc.getText("text").insert(5, "第二段");
    expect(f.provider.hasUnsyncedChanges).toBe(true);
    release();
    await saving;
    expect(f.requests).toBe(2);
    expect(f.server.getText("text").toString()).toBe("原稿第一段第二段");
    expect(f.provider.hasUnsyncedChanges).toBe(false);
  });

  it("只删除文字的更新也会保存，并合并服务器的新内容", async () => {
    const f = fixture();
    const vector = Y.encodeStateVector(f.doc);
    f.doc.getText("text").delete(0, 1);
    expect(Y.encodeStateVector(f.doc)).toEqual(vector);
    f.server.getMap("meta").set("title", "另一设备改名");
    await f.provider.flush();
    expect(f.server.getText("text").toString()).toBe("稿");
    expect(f.doc.getMap("meta").get("title")).toBe("另一设备改名");
  });

  it("保存失败保留未确认状态，重试后才标记已保存", async () => {
    let offline = true;
    const f = fixture(async () => {
      if (offline) throw new Error("网络中断");
    });
    f.doc.getText("text").insert(2, "暂存内容");
    await expect(f.provider.flush()).rejects.toThrow("网络中断");
    expect(f.provider.synced).toBe(false);
    expect(f.provider.hasUnsyncedChanges).toBe(true);
    offline = false;
    await f.provider.flush();
    expect(f.server.getText("text").toString()).toContain("暂存内容");
    expect(f.provider.synced).toBe(true);
    expect(f.provider.hasUnsyncedChanges).toBe(false);
  });

  it("原稿恢复或替换后拒绝把旧改动反复写入新版本", async () => {
    let refreshes = 0;
    const f = fixture(
      async () => {
        throw Object.assign(new Error("版本已更新"), { code: "EPOCH" });
      },
      () => refreshes++,
    );
    f.doc.getText("text").insert(2, "旧草稿");
    await expect(f.provider.flush()).rejects.toThrow("版本已更新");
    await expect(f.provider.flush()).rejects.toThrow("原稿版本已变更");
    expect(f.requests).toBe(1);
    expect(f.server.getText("text").toString()).toBe("原稿");
    expect(f.provider.hasUnsyncedChanges).toBe(true);
    expect(refreshes).toBe(0);
  });

  it("没有待保存改动时，文档版本变化自动刷新传输方式", async () => {
    let refreshes = 0;
    const f = fixture(
      async () => {
        throw Object.assign(new Error("分享状态已变更"), { code: "EPOCH" });
      },
      () => refreshes++,
    );
    await expect(f.provider.flush()).rejects.toThrow("分享状态已变更");
    expect(refreshes).toBe(1);
    expect(f.provider.hasUnsyncedChanges).toBe(false);
  });

  it("离开编辑器时提交尚在防抖队列中的改动", async () => {
    const f = fixture();
    f.doc.getText("text").insert(2, "离开前的改动");
    await f.provider.close();
    expect(f.server.getText("text").toString()).toContain("离开前的改动");
    expect(f.provider.hasUnsyncedChanges).toBe(false);
  });
});
