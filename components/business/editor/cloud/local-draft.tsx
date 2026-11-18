"use client";
import { useEffect, useState } from "react";
import { Button } from "@heroui/react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { api } from "@/lib/http/platform-client";
import { downloadFile } from "@/lib/browser/download-file";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import type { Resume } from "@/types/business/resume/model";
export function LocalDraft({
  id,
  share,
  resume,
  storageKey,
  onRefresh,
}: {
  id: string;
  share?: string;
  resume: Resume;
  storageKey: string;
  onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState(resume),
    [latest, setLatest] = useState<Resume | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const notice = useNotice(),
    suffix = share ? "?share=" + encodeURIComponent(share) : "";
  useEffect(() => {
    if (!open) return;
    try {
      localStorage.setItem(storageKey + ".detached", JSON.stringify(draft));
    } catch {
      setError("本机空间不足，请立即下载草稿");
    }
  }, [open, draft, storageKey]);
  function start() {
    try {
      const saved = localStorage.getItem(storageKey + ".detached");
      setDraft(saved ? JSON.parse(saved) : resume);
    } catch {
      setDraft(resume);
    }
    setLatest(null);
    setError("");
    setOpen(true);
  }
  async function compare() {
    setBusy(true);
    setError("");
    try {
      const live = await api<{ resume: Resume }>("resumes/" + id + suffix);
      setLatest(live.resume);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!latest) return;
    setBusy(true);
    setError("");
    try {
      await api("resumes/" + id + "/draft-apply" + suffix, "POST", {
        expected: latest,
        resume: draft,
      });
      localStorage.removeItem(storageKey + ".detached");
      setOpen(false);
      notice("已应用草稿并保护原有历史");
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
      setLatest(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button size="sm" variant="outline" onPress={start}>
        本机草稿
      </Button>
      <Dialog
        open={open}
        onClose={() => !busy && setOpen(false)}
        title="继续完善本机草稿"
        description="改动只保存在此浏览器。恢复权限和容量后，先与云端最新稿对比，再确认应用。"
        wide
      >
        <div className="form-stack">
          <label>
            草稿名称
            <input
              maxLength={80}
              value={draft.title}
              onChange={(e) => {
                setDraft({ ...draft, title: e.target.value });
                setLatest(null);
              }}
            />
          </label>
          <label>
            本机 Markdown 草稿
            <textarea
              aria-label="本机 Markdown 草稿"
              className="source-code-field"
              rows={12}
              maxLength={150000}
              value={draft.markdown}
              onChange={(e) => {
                setDraft({ ...draft, markdown: e.target.value });
                setLatest(null);
              }}
            />
          </label>
          <details>
            <summary>草稿预览</summary>
            <div className="admin-paper">
              <ResumePaper
                markdown={draft.markdown}
                appearance={draft.appearance}
              />
            </div>
          </details>
          {error && <p role="alert">{error}</p>}
          <div className="dialog-actions">
            <Button
              variant="outline"
              onPress={() =>
                downloadFile(draft.markdown, draft.title + "-本机草稿.md")
              }
            >
              下载 Markdown
            </Button>
            <Button
              variant="outline"
              onPress={() =>
                downloadFile(
                  JSON.stringify(draft, null, 2),
                  draft.title + "-本机草稿.json",
                )
              }
            >
              下载完整草稿
            </Button>
            <Button className="primary-btn" isPending={busy} onPress={compare}>
              读取云端并对比
            </Button>
          </div>
          {latest && (
            <>
              <div className="compare-grid">
                <div>
                  <b>云端当前稿 · {latest.title}</b>
                  <pre>{latest.markdown}</pre>
                </div>
                <div>
                  <b>将应用的本机稿 · {draft.title}</b>
                  <pre>{draft.markdown}</pre>
                </div>
              </div>
              <p>
                确认后以此草稿替换云端内容与排版，先备份当前版本；若对比后云端又有变化，将拒绝覆盖。
              </p>
              <Button className="primary-btn" isPending={busy} onPress={apply}>
                确认应用这份草稿
              </Button>
            </>
          )}
        </div>
      </Dialog>
    </>
  );
}
