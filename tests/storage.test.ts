import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { createResume, emptyLibrary } from "@/features/resume/model/model";
import type { Library } from "@/types/business/resume/model";

let data: Map<string, string>;
let events: EventTarget;
beforeEach(() => {
  vi.resetModules();
  data = new Map();
  events = new EventTarget();
  vi.stubGlobal("window", events);
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function stored() {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("moge-library", 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const tx = database.transaction(["library", "photos"]);
  const library = tx.objectStore("library").get("current");
  const photos = tx.objectStore("photos").getAll();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  database.close();
  return { record: library.result, photos: photos.result };
}

describe("IndexedDB 简历库与迁移", () => {
  it("迁移正文、照片及全部历史，同一照片只保存一次，成功后释放旧空间", async () => {
    const photo = "data:image/png;base64," + "a".repeat(50000);
    const resume = createResume("迁移", "# 正文\n\n![照片](" + photo + ")", {
      photo,
    });
    const library: Library = {
      ...emptyLibrary(),
      resumes: [resume],
      history: {
        [resume.id]: Array.from({ length: 30 }, (_, index) => ({
          id: String(index),
          label: "旧版本",
          savedAt: resume.createdAt,
          resume: { ...resume, markdown: "# 历史" + index },
        })),
      },
    };
    data.set("moge.library.v1", JSON.stringify(library));
    const store = await import("../features/resume/library/store");
    await store.initialize();
    expect(store.editorStore.state.library).toEqual(library);
    // Cloud cutover preserves the legacy browser record as a read-only backup.
    expect(data.has("moge.library.v1")).toBe(true);
    const disk = await stored();
    expect(disk.photos).toHaveLength(1);
    expect(disk.photos[0].source).toBe(photo);
    expect(JSON.stringify(disk.record)).not.toContain("data:image/");
    expect(disk.record.library.history[resume.id]).toHaveLength(30);
    const db = await import("../features/resume/library/local-library-db");
    expect((await db.readLocalLibrary())!.library).toEqual(library);
  });

  it("迁移写入失败时保留旧数据，内存继续可编辑，重试保存带上所有修改", async () => {
    const resume = createResume("迁移失败", "# 原文");
    const raw = JSON.stringify({ ...emptyLibrary(), resumes: [resume] });
    data.set("moge.library.v1", raw);
    const failure = vi
      .spyOn(IDBObjectStore.prototype, "put")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
    const store = await import("../features/resume/library/store");
    await store.initialize();
    expect(data.get("moge.library.v1")).toBe(raw);
    expect(store.editorStore.state.saveState).toBe("error");
    expect(
      await store.updateResume(resume.id, { markdown: "# 仍在内存的新稿" }),
    ).toBe(false);
    expect(store.editorStore.state.library.resumes[0].markdown).toContain(
      "仍在内存",
    );
    expect(store.editorStore.state.error).toContain("空间不足");
    failure.mockRestore();
    expect(await store.retrySave()).toBe(true);
    await expect(
      (await import("../features/resume/library/local-library-db"))
        .readLocalLibrary()
        .then((value) => value!.library.resumes[0].markdown),
    ).resolves.toBe("# 仍在内存的新稿");
  });

  it("localStorage 被禁用也能保存，超过旧配额的照片和历史可重新读取", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw Error("blocked");
      },
      setItem: () => {
        throw Error("blocked");
      },
    });
    const store = await import("../features/resume/library/store");
    await store.initialize();
    const photo = "data:image/png;base64," + "a".repeat(6 * 1024 * 1024);
    const resume = createResume("大照片", "# 正文", { photo });
    expect(await store.insertResume(resume)).toBe(true);
    await store.saveVersion(resume.id);
    await store.updateResume(resume.id, { markdown: "# 修改正文" });
    await store.saveVersion(resume.id);
    expect(store.editorStore.state.saveState).toBe("saved");
    const disk = await stored();
    expect(disk.photos).toHaveLength(1);
    expect(JSON.stringify(disk.record).length).toBeLessThan(5000);
    const restored = (await (
      await import("../features/resume/library/local-library-db")
    ).readLocalLibrary())!;
    expect(restored.library.resumes[0].appearance.photo).toBe(photo);
    expect(restored.library.history[resume.id]).toHaveLength(2);
  });

  it("并发标签页保存不会覆盖另一页的正文或新简历", async () => {
    const first = await import("../features/resume/library/store");
    await first.initialize();
    const resume = createResume("第一页", "# 初稿");
    await first.insertResume(resume);
    vi.resetModules();
    const second = await import("../features/resume/library/store");
    await second.initialize();
    const another = createResume("第二页", "# 新简历");
    await Promise.all([
      second.updateResume(resume.id, { markdown: "# 另一页的新稿" }),
      first.insertResume(another),
    ]);
    await first.saveVersion(resume.id);
    expect(first.editorStore.state.library.resumes).toHaveLength(2);
    expect(
      first.editorStore.state.library.history[resume.id][0].resume.markdown,
    ).toBe("# 另一页的新稿");
    await first.updateResume(resume.id, { title: "新标题" });
    const disk = (await (
      await import("../features/resume/library/local-library-db")
    ).readLocalLibrary())!;
    expect(disk.library.resumes.find((r) => r.id === resume.id)!.markdown).toBe(
      "# 另一页的新稿",
    );
  });

  it("快速连续编辑按顺序写入，失败后重试不丢失之前的改动", async () => {
    const store = await import("../features/resume/library/store");
    await store.initialize();
    const resume = createResume("快速输入", "# 初稿");
    await store.insertResume(resume);
    const failure = vi
      .spyOn(IDBObjectStore.prototype, "put")
      .mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError");
      });
    expect(
      await store.updateResume(resume.id, { markdown: "# 保留的正文" }),
    ).toBe(false);
    failure.mockRestore();
    await Promise.all([
      store.updateResume(resume.id, { title: "保留的标题" }),
      store.saveVersion(resume.id),
    ]);
    expect(store.editorStore.state.library.resumes[0].markdown).toBe(
      "# 保留的正文",
    );
    expect(store.editorStore.state.library.resumes[0].title).toBe("保留的标题");
    expect(store.editorStore.state.library.history[resume.id]).toHaveLength(1);
    expect(store.editorStore.state.saveState).toBe("saved");
  });

  it("历史保留引用的旧照片，删除简历后仅回收完全不再使用的照片", async () => {
    const store = await import("../features/resume/library/store");
    await store.initialize();
    const photo = "data:image/png;base64,AAAA";
    const resume = createResume("历史照片", "# 正文", { photo });
    await store.insertResume(resume);
    await store.saveVersion(resume.id);
    await store.updateResume(resume.id, {
      appearance: { ...resume.appearance, photo: "data:image/png;base64,BBBB" },
    });
    expect((await stored()).photos).toHaveLength(2);
    const original = store.editorStore.state.library.history[resume.id][0];
    await store.restoreVersion(resume.id, original);
    expect(store.editorStore.state.library.resumes[0].appearance.photo).toBe(
      photo,
    );
    expect((await stored()).photos).toHaveLength(2);
    await store.deleteResume(resume.id);
    expect((await stored()).photos).toHaveLength(0);
  });

  it("导出内容保留完整照片，重新导入相同 ID 会创建独立副本", async () => {
    const store = await import("../features/resume/library/store");
    await store.initialize();
    const resume = createResume("备份", "# 正文", {
      photo: "data:image/png;base64,AAAA",
    });
    await store.insertResume(resume);
    await store.saveVersion(resume.id);
    const raw = JSON.stringify(store.editorStore.state.library);
    await store.importBackup(raw);
    expect(
      new Set(store.editorStore.state.library.resumes.map((r) => r.id)).size,
    ).toBe(2);
    expect((await stored()).photos).toHaveLength(1);
    expect(store.editorStore.state.library.resumes[0].appearance.photo).toBe(
      resume.appearance.photo,
    );
  });

  it("IndexedDB 不可用仍可启动、编辑并保留旧数据", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const raw = JSON.stringify({
      ...emptyLibrary(),
      resumes: [createResume("原文", "# 原文")],
    });
    data.set("moge.library.v1", raw);
    const store = await import("../features/resume/library/store");
    await store.initialize();
    expect(store.editorStore.state.ready).toBe(true);
    expect(
      await store.insertResume(createResume("内存简历", "# 保留内容")),
    ).toBe(false);
    expect(store.editorStore.state.library.resumes[0].markdown).toBe(
      "# 保留内容",
    );
    expect(data.get("moge.library.v1")).toBe(raw);
  });

  it("无法解析的旧数据保留原始备份，不被空库覆盖", async () => {
    data.set("moge.library.v1", "broken-json");
    const store = await import("../features/resume/library/store");
    await store.initialize();
    expect(data.get("moge.library.v1")).toBe("broken-json");
    expect(store.editorStore.state.recoveryRaw).toBe("broken-json");
    expect((await stored()).record.recoveryRaw).toBe("broken-json");
  });

  it("事务中断时正文与照片一起回滚，不出现半份数据", async () => {
    const store = await import("../features/resume/library/store");
    await store.initialize();
    const resume = createResume("原稿", "# 原稿", {
      photo: "data:image/png;base64,AAAA",
    });
    await store.insertResume(resume);
    const originalPut = IDBObjectStore.prototype.put;
    const failure = vi
      .spyOn(IDBObjectStore.prototype, "put")
      .mockImplementation(function (
        this: IDBObjectStore,
        ...args: Parameters<IDBObjectStore["put"]>
      ) {
        const request = originalPut.apply(this, args);
        this.transaction.abort();
        return request;
      });
    expect(
      await store.updateResume(resume.id, {
        markdown: "# 修改",
        appearance: {
          ...resume.appearance,
          photo: "data:image/png;base64,BBBB",
        },
      }),
    ).toBe(false);
    failure.mockRestore();
    const disk = await stored();
    expect(disk.photos).toHaveLength(1);
    expect(disk.photos[0].source).toBe(resume.appearance.photo);
    expect(disk.record.library.resumes[0].markdown).toBe(resume.markdown);
    expect(store.editorStore.state.library.resumes[0].markdown).toBe("# 修改");
    expect(await store.retrySave()).toBe(true);
    expect((await stored()).photos[0].source).toBe(
      "data:image/png;base64,BBBB",
    );
  });

  it("IDB 已有新版内容时保留不同的旧标签页数据，不擅自清除", async () => {
    const store = await import("../features/resume/library/store");
    await store.initialize();
    const resume = createResume("新版", "# IndexedDB 中的新稿");
    await store.insertResume(resume);
    const legacy = JSON.stringify({
      ...emptyLibrary(),
      resumes: [{ ...resume, markdown: "# 旧标签页刚写的内容" }],
    });
    data.set("moge.library.v1", legacy);
    vi.resetModules();
    const another = await import("../features/resume/library/store");
    await another.initialize();
    expect(another.editorStore.state.library.resumes[0].markdown).toBe(
      resume.markdown,
    );
    expect(data.get("moge.library.v1")).toBe(legacy);
  });
});
