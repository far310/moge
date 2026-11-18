"use client";
import { downloadBackup, prepareBackupImport } from "./backup";
import { Store } from "@tanstack/store";
import { useStore } from "@tanstack/react-store";
import { addSnapshot, emptyLibrary, parseLibrary, restoreSnapshot } from "@/features/resume/model/model";
import type { Library, Resume, Snapshot } from "@/types/business/resume/model";
import {
  initializeLocalLibrary,
  mutateLocalLibrary,
  readLocalLibrary,
} from "./local-library-db";

const STORAGE_KEY = "moge.library.v1";
type State = {
  library: Library;
  ready: boolean;
  error: string | null;
  saveState: "saved" | "saving" | "error";
  recoveryRaw: string | null;
};
type Mutation = (library: Library) => Library;
export const editorStore = new Store<State>({
  library: emptyLibrary(),
  ready: false,
  error: null,
  saveState: "saved",
  recoveryRaw: null,
});
let initialization: Promise<void> | undefined;
let channel: BroadcastChannel | undefined;
let revision = 0;
let committedLibrary = emptyLibrary();
const pending: Mutation[] = [];
let queue = Promise.resolve(true);

function storageError(error: unknown) {
  if (error instanceof DOMException && error.name === "QuotaExceededError")
    return "编辑暂存空间不足。当前修改仍在当前会话中，请导出备份后释放空间，再重试同步。";
  return "编辑暂存暂时不可用。当前修改仍在当前会话中，请导出备份后重试同步。";
}

async function refresh() {
  if (
    pending.length ||
    !editorStore.state.ready ||
    editorStore.state.saveState === "error"
  )
    return;
  try {
    const current = await readLocalLibrary();
    if (!current || current.revision <= revision || pending.length) return;
    revision = current.revision;
    committedLibrary = current.library;
    editorStore.setState((s) => ({
      ...s,
      ...current,
      saveState: "saved",
      error: null,
    }));
  } catch {
    /* Preserve usable memory if the database cannot be read. */
  }
}

function listen() {
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("moge-library-updates");
    channel.onmessage = () => {
      void refresh();
    };
  }
  window.addEventListener("focus", () => {
    void refresh();
  });
  window.addEventListener("beforeunload", (event) => {
    if (pending.length || editorStore.state.saveState !== "saved") {
      event.preventDefault();
      event.returnValue = true;
    }
  });
}

export function initialize(): Promise<void> {
  if (initialization) return initialization;
  initialization = (async () => {
    let legacy = emptyLibrary(),
      raw: string | null = null,
      recoveryRaw: string | null = null;
    let damaged = false;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      recoveryRaw = localStorage.getItem(`${STORAGE_KEY}.recovery`);
    } catch {
      /* IndexedDB can work even when Web Storage is blocked. */
    }
    if (raw) {
      try {
        legacy = parseLibrary(raw);
      } catch {
        damaged = true;
        recoveryRaw = raw;
      }
    }
    committedLibrary = legacy;
    try {
      const current = await initializeLocalLibrary(legacy, recoveryRaw);
      revision = current.revision;
      committedLibrary = current.library;
      editorStore.setState((s) => ({
        ...s,
        ...current,
        ready: true,
        error: damaged
          ? "旧版本地数据无法读取，原始数据已保护，请下载原始备份后导入有效备份。"
          : null,
        saveState: "saved",
      }));
      // Cloud cutover preserves the original browser records for explicit backup.
    } catch (error) {
      editorStore.setState((s) => ({
        ...s,
        library: legacy,
        recoveryRaw,
        ready: true,
        saveState: "error",
        error: storageError(error),
      }));
    }
    listen();
  })();
  return initialization;
}

async function flush() {
  if (!pending.length) return editorStore.state.saveState !== "error";
  const batch = pending.slice();
  try {
    const current = await mutateLocalLibrary(
      (library) => batch.reduce((value, mutate) => mutate(value), library),
      editorStore.state.library,
      { library: committedLibrary, recoveryRaw: editorStore.state.recoveryRaw },
    );
    pending.splice(0, batch.length);
    revision = current.revision;
    committedLibrary = current.library;
    editorStore.setState((s) => ({
      ...s,
      library: pending.reduce(
        (value, mutate) => mutate(value),
        current.library,
      ),
      recoveryRaw: current.recoveryRaw,
      error: null,
      saveState: pending.length ? "saving" : "saved",
    }));
    try {
      channel?.postMessage(current.revision);
    } catch {
      /* Save already committed. */
    }
    return true;
  } catch (error) {
    editorStore.setState((s) => ({
      ...s,
      error: storageError(error),
      saveState: "error",
    }));
    return false;
  }
}

function persist(mutate: Mutation): Promise<boolean> {
  if (!editorStore.state.ready) return initialize().then(() => persist(mutate));
  pending.push(mutate);
  editorStore.setState((s) => ({
    ...s,
    library: mutate(s.library),
    saveState: "saving",
  }));
  // Rebase ordered operations on the latest database state, including other
  // tabs' edits and earlier local changes whose writes failed.
  queue = queue.then(flush);
  return queue;
}

export function retrySave() {
  return persist((library) => library);
}
export function useLibrary() {
  return useStore(editorStore, (s) => s);
}
export function insertResume(resume: Resume) {
  return persist((library) => ({
    ...library,
    resumes: [resume, ...library.resumes],
  }));
}
export function updateResume(
  id: string,
  patch: Partial<Pick<Resume, "title" | "markdown" | "appearance" | "plugins">>,
) {
  const updatedAt = new Date().toISOString();
  return persist((library) => ({
    ...library,
    resumes: library.resumes.map((resume) =>
      resume.id === id ? { ...resume, ...patch, updatedAt } : resume,
    ),
  }));
}
export function saveVersion(id: string, label = "手动保存") {
  return persist((library) => {
    const resume = library.resumes.find((resume) => resume.id === id);
    return resume ? addSnapshot(library, resume, label) : library;
  });
}
export function restoreVersion(id: string, snapshot: Snapshot) {
  return persist((library) => restoreSnapshot(library, id, snapshot));
}
export function deleteResume(id: string) {
  return persist((library) => {
    const history = { ...library.history };
    delete history[id];
    return {
      ...library,
      resumes: library.resumes.filter((resume) => resume.id !== id),
      history,
    };
  });
}
/** 将备份合并进当前库，返回本次持久化结果。 */
export function importBackup(raw: string) {
  return persist(prepareBackupImport(raw));
}

/** 下载此设备上的当前简历库，保留已有备份格式。 */
export function exportBackup() {
  const { library, saveState, recoveryRaw } = editorStore.state;
  downloadBackup(library, saveState === "error", recoveryRaw);
}
