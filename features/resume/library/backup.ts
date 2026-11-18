import { parseLibrary } from "../model/model";
import type { Library } from "@/types/business/resume/model";
import { downloadFile } from "@/lib/browser/download-file";

/** 校验备份并返回合并操作；重试写入时沿用第一次分配的 ID，历史快照随原稿迁移。 */
export function prepareBackupImport(
  raw: string,
): (current: Library) => Library {
  const incoming = parseLibrary(raw);
  const newIds = new Map(
    incoming.resumes.map((resume) => [resume.id, crypto.randomUUID()]),
  );
  return (current) => {
    const ids = new Set(current.resumes.map((resume) => resume.id));
    const remapped: Library = { version: 1, resumes: [], history: {} };
    for (const resume of incoming.resumes) {
      const id = ids.has(resume.id) ? newIds.get(resume.id)! : resume.id;
      remapped.resumes.push({ ...resume, id });
      remapped.history[id] = (incoming.history[resume.id] || []).map(
        (snapshot) => ({ ...snapshot, resume: { ...snapshot.resume, id } }),
      );
    }
    return {
      version: 1,
      resumes: [...remapped.resumes, ...current.resumes],
      history: { ...current.history, ...remapped.history },
    };
  };
}

/** 导出本地库；保存失败且没有可读原稿时，原样下载受保护的恢复数据。 */
export function downloadBackup(
  library: Library,
  failed: boolean,
  recoveryRaw: string | null,
) {
  downloadFile(
    failed && !library.resumes.length && recoveryRaw
      ? recoveryRaw
      : JSON.stringify(library, null, 2),
    "墨格简历备份.json",
    "application/json",
  );
}
