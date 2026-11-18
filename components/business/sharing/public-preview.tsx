"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { Download, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/common/layout/public-shell";
import { ResumePaper } from "../resume/resume-paper";
import { api } from "@/lib/http/platform-client";
import { sharedResume } from "@/features/sharing/share-assets";
import { exportResume } from "@/features/resume/rendering/export";
import type { Resume } from "@/types/business/resume/model";
export function PublicPreview({ token }: { token: string }) {
  const q = useQuery({
    queryKey: ["public-preview", token],
    queryFn: () => api<{ resume: Resume; pdf: boolean }>("share/" + token),
    retry: false,
    refetchInterval: 10000,
    staleTime: 0,
  });
  const viewed = useRef("");
  useEffect(() => {
    if (q.data && viewed.current !== token) {
      viewed.current = token;
      void api("share/" + token + "/view", "POST", {
        source: document.referrer,
      }).catch(() => {});
    }
  }, [token, q.data]);
  const paper = useRef<HTMLDivElement>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  if (q.error)
    return (
      <div className="public-shell">
        <Brand />
        <section className="platform-panel" role="alert">
          <h1>这个分享暂时无法访问</h1>
          <p>{q.error.message}</p>
        </section>
      </div>
    );
  if (!q.data) return <div className="loading-message" role="status">正在读取发布快照…</div>;
  const r = sharedResume(q.data.resume, token);
  return (
    <div className="public-shell public-resume">
      <header>
        <Brand />
        <span>
          <ShieldCheck size={14} />
          只读发布快照
        </span>
        {q.data.pdf && (
          <Button
            className="primary-btn"
            isPending={busy}
            onPress={async () => {
              setBusy(true);
              setError("");
              try {
                await api("share/" + token + "/pdf", "POST");
                const element = paper.current?.querySelector(
                  ".resume-paper",
                ) as HTMLElement;
                if (element)
                  await exportResume(element, r.title, "pdf", async () => {
                    await api("share/" + token + "/pdf", "POST");
                  });
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download size={15} />
            下载 PDF
          </Button>
        )}
      </header>
      <h1 className="public-title">{r.title}</h1>
      {error && <p role="alert">{error}</p>}
      <div className="public-paper" ref={paper}>
        <ResumePaper markdown={r.markdown} appearance={r.appearance} />
      </div>
      <p className="public-credit">用墨格，写好你的下一站。</p>
    </div>
  );
}
