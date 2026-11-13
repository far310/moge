import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createResume, emptyLibrary } from "../lib/model";
let data: Map<string, string>;
let events: EventTarget;
beforeEach(() => {
  vi.resetModules();
  data = new Map();
  events = new EventTarget();
  vi.stubGlobal("window", events);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());
describe("浏览器存储与多标签页", () => {
  it("旧标签页保存快照不会覆盖另一页的新内容或新简历", async () => {
    const store = await import("../lib/store");
    const first = createResume("第一页", "# 初稿");
    store.initialize();
    store.insertResume(first);
    const second = createResume("第二页", "# 第二份");
    data.set(
      "moge.library.v1",
      JSON.stringify({
        ...emptyLibrary(),
        resumes: [{ ...first, markdown: "# 另一页的新稿" }, second],
      }),
    );
    store.saveVersion(first.id);
    expect(store.editorStore.state.library.resumes).toHaveLength(2);
    expect(
      store.editorStore.state.library.history[first.id][0].resume.markdown,
    ).toBe("# 另一页的新稿");
    store.updateResume(first.id, { title: "新标题" });
    expect(store.editorStore.state.library.resumes[0].markdown).toBe(
      "# 另一页的新稿",
    );
  });
  it("接收有效存储更新，并在导入相同 ID 时创建副本", async () => {
    const store = await import("../lib/store");
    store.initialize();
    const resume = createResume("另一标签页", "# 同步内容");
    const raw = JSON.stringify({ ...emptyLibrary(), resumes: [resume] });
    data.set("moge.library.v1", raw);
    const event = new Event("storage");
    Object.assign(event, { key: "moge.library.v1", newValue: raw });
    events.dispatchEvent(event);
    expect(store.editorStore.state.library.resumes[0]).toEqual(resume);
    store.importBackup(raw);
    const ids = store.editorStore.state.library.resumes.map((r) => r.id);
    expect(new Set(ids).size).toBe(2);
  });
  it("存储被禁用时仍可启动、编辑并导出内存数据", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw Error("blocked");
      },
      setItem: () => {
        throw Error("blocked");
      },
    });
    const store = await import("../lib/store");
    expect(() => store.initialize()).not.toThrow();
    expect(store.editorStore.state.ready).toBe(true);
    store.insertResume(createResume("内存简历", "# 保留内容"));
    expect(store.editorStore.state.library.resumes[0].markdown).toBe(
      "# 保留内容",
    );
    expect(store.editorStore.state.saveState).toBe("error");
  });
});
