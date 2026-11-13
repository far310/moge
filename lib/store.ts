"use client";
import { Store } from "@tanstack/store";
import { useStore } from "@tanstack/react-store";
import {
  addSnapshot,
  emptyLibrary,
  parseLibrary,
  restoreSnapshot,
  type Library,
  type Resume,
  type Snapshot,
} from "./model";
const STORAGE_KEY = "moge.library.v1";
type State = {
  library: Library;
  ready: boolean;
  error: string | null;
  saveState: "saved" | "saving" | "error";
  recoveryRaw: string | null;
};
export const editorStore = new Store<State>({
  library: emptyLibrary(),
  ready: false,
  error: null,
  saveState: "saved",
  recoveryRaw: null,
});
let initialized = false;
function latestLibrary(): Library {
  if (editorStore.state.saveState !== "error") {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return parseLibrary(raw);
    } catch {
      // Keep the usable in-memory copy if browser storage becomes unavailable.
    }
  }
  return editorStore.state.library;
}
function persist(library: Library) {
  editorStore.setState((s) => ({ ...s, library, saveState: "saving" }));
  try {
    if (editorStore.state.recoveryRaw)
      localStorage.setItem(
        `${STORAGE_KEY}.recovery`,
        editorStore.state.recoveryRaw,
      );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
    editorStore.setState((s) => ({ ...s, error: null, saveState: "saved" }));
    return true;
  } catch {
    editorStore.setState((s) => ({
      ...s,
      error: "浏览器存储空间不足或不可用。当前修改仍在内存中，请立即下载备份。",
      saveState: "error",
    }));
    return false;
  }
}
export function initialize() {
  if (initialized) return;
  initialized = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY || editorStore.state.saveState === "error")
      return;
    try {
      const library = event.newValue
        ? parseLibrary(event.newValue)
        : emptyLibrary();
      editorStore.setState((s) => ({
        ...s,
        library,
        error: null,
        saveState: "saved",
      }));
    } catch {
      editorStore.setState((s) => ({
        ...s,
        error: "另一标签页的数据格式无法读取，当前内容已保留，请下载备份。",
      }));
    }
  });
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    editorStore.setState((s) => ({
      ...s,
      library: raw ? parseLibrary(raw) : emptyLibrary(),
      ready: true,
      recoveryRaw: localStorage.getItem(`${STORAGE_KEY}.recovery`),
    }));
  } catch {
    editorStore.setState((s) => ({
      ...s,
      ready: true,
      recoveryRaw: raw,
      error:
        "本地数据无法读取，已保护原始数据。请下载原始备份后再导入有效备份。",
      saveState: "error",
    }));
  }
}
export function useLibrary() {
  return useStore(editorStore, (s) => s);
}
export function insertResume(resume: Resume) {
  const library = latestLibrary();
  return persist({
    ...library,
    resumes: [resume, ...library.resumes],
  });
}
export function updateResume(
  id: string,
  patch: Partial<Pick<Resume, "title" | "markdown" | "appearance" | "plugins">>,
) {
  const library = latestLibrary();
  return persist({
    ...library,
    resumes: library.resumes.map((r) =>
      r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r,
    ),
  });
}
export function saveVersion(id: string, label = "手动保存") {
  const library = latestLibrary();
  const resume = library.resumes.find((r) => r.id === id);
  return resume ? persist(addSnapshot(library, resume, label)) : false;
}
export function restoreVersion(id: string, snapshot: Snapshot) {
  return persist(restoreSnapshot(latestLibrary(), id, snapshot));
}
export function deleteResume(id: string) {
  const library = latestLibrary();
  const history = { ...library.history };
  delete history[id];
  return persist({
    ...library,
    resumes: library.resumes.filter((r) => r.id !== id),
    history,
  });
}
export function importBackup(raw: string) {
  const incoming = parseLibrary(raw);
  const current = latestLibrary();
  const ids = new Set(current.resumes.map((r) => r.id));
  const remapped: Library = { version: 1, resumes: [], history: {} };
  for (const resume of incoming.resumes) {
    const id = ids.has(resume.id) ? crypto.randomUUID() : resume.id;
    remapped.resumes.push({ ...resume, id });
    remapped.history[id] = (incoming.history[resume.id] || []).map((v) => ({
      ...v,
      resume: { ...v.resume, id },
    }));
  }
  return persist({
    version: 1,
    resumes: [...remapped.resumes, ...current.resumes],
    history: { ...current.history, ...remapped.history },
  });
}
export function downloadFile(
  content: string | Blob,
  name: string,
  type = "text/plain;charset=utf-8",
) {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function exportBackup() {
  const raw = editorStore.state.recoveryRaw;
  downloadFile(
    editorStore.state.saveState === "error" &&
      !editorStore.state.library.resumes.length &&
      raw
      ? raw
      : JSON.stringify(editorStore.state.library, null, 2),
    "墨格简历备份.json",
    "application/json",
  );
}

export function exportOriginalBackup() {
  const raw = editorStore.state.recoveryRaw;
  if (raw) downloadFile(raw, "墨格原始数据备份.json", "application/json");
}
