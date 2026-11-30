"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { Download, FileText, Link2Off } from "lucide-react";
import { Brand } from "@/components/common/layout/public-shell";
import { SocialShare } from "@/components/common/layout/social-share";
import { ResumePaper } from "../resume/resume-paper";
import { api } from "@/lib/http/platform-client";
import { sharedResume } from "@/features/sharing/share-assets";
import { exportResume } from "@/features/resume/rendering/export";
import { getPaperSize } from "@/features/resume/rendering/paper";
import type { Resume } from "@/types/business/resume/model";

/** 在正文的位置显示纸张骨架，仅状态文案由读屏软件播报。 */
function PaperSkeleton() {
  return (
    <div
      aria-hidden="true"
      data-testid="public-preview-skeleton"
      className="space-y-7 px-6 py-9 motion-safe:animate-pulse sm:px-11 sm:py-12"
    >
      <div className="space-y-3">
        <div className="h-7 w-24 rounded bg-stone-200" />
        <div className="h-2.5 w-2/5 rounded bg-stone-100" />
      </div>
      {[0, 1].map((row) => (
        <div key={row} className="space-y-3 border-t border-stone-100 pt-5">
          <div className="h-4 w-20 rounded bg-stone-200" />
          <div className="h-2.5 w-full rounded bg-stone-100" />
          <div className="h-2.5 w-3/4 rounded bg-stone-100" />
        </div>
      ))}
    </div>
  );
}

/** 按分享令牌读取快照，在同一份文档框架中展示等待、阅读与访问失败状态。 */
export function PublicPreview({ token }: { token: string }) {
  const client = useQueryClient();
  const queryKey = ["public-preview", token];
  const q = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      api<{ resume: Resume; pdf: boolean }>(
        "share/" + token,
        "GET",
        undefined,
        signal,
      ),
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
  const paper = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pending = !q.data && !q.error;
  useEffect(() => {
    setSlow(false);
    if (!pending) return;
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, [pending, token, attempt]);

  // 轮询报告链接已关闭时，应立即撤下之前缓存的正文和下载入口。
  const resume = q.data && !q.error ? sharedResume(q.data.resume, token) : null;
  const size = getPaperSize(resume?.appearance.paperSize);

  const sheet = useRef<HTMLDivElement>(null);
  const hasPaper = Boolean(resume);
  useLayoutEffect(() => {
    const viewport = paper.current;
    const original = sheet.current;
    if (!viewport || !original) return;

    /** 只缩放纸张外层，保留原稿换行；按实际内容高度占位，避免长简历被截断。 */
    const measure = () => {
      const scale = Math.min(1, viewport.clientWidth / size.width);
      original.style.transform = `scale(${scale})`;
      viewport.style.height = `${Math.ceil(original.offsetHeight * scale)}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(original);
    return () => observer.disconnect();
  }, [hasPaper, size.width]);

  /** 取消仍在等待的读取后再重试，让慢连接上的按钮也能发起新请求。 */
  async function retry() {
    await client.cancelQueries({ queryKey, exact: true });
    setAttempt((value) => value + 1);
    void q.refetch();
  }

  /** 导出脱离阅读容器的副本，按模板纸张尺寸分页并在下载前复核权限。 */
  async function downloadPdf() {
    const article = paper.current?.querySelector<HTMLElement>(".resume-paper");
    if (!resume || !article || busy) return;
    setBusy(true);
    setExportError("");
    try {
      const authorize = () => api<void>("share/" + token + "/pdf", "POST");
      await authorize();
      await exportResume(
        article.cloneNode(true) as HTMLElement,
        resume.title,
        "pdf",
        authorize,
      );
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : "下载失败，请再试一次。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-svh bg-[#f4f3ee] px-3 py-5 text-stone-900 sm:px-8 sm:py-12">
      <div className="mx-auto w-full" style={{ maxWidth: size.width }}>
        {/* 阅读工具与纸张同宽，正文从作者填写的内容开始。 */}
        <header className="flex min-h-14 items-center justify-between gap-3 rounded-t-xl bg-[#213f3b] px-6 py-2 text-emerald-50 sm:px-11">
          <span className="inline-flex items-center gap-2 text-sm font-medium">
            <FileText size={16} aria-hidden="true" />
            公开预览
          </span>
          {resume && q.data?.pdf && (
            <Button
              variant="secondary"
              size="sm"
              isPending={busy}
              onPress={downloadPdf}
              className="min-h-10 shrink-0 rounded-lg bg-white px-3.5 text-[#213f3b] shadow-none"
            >
              <Download size={15} aria-hidden="true" />
              {busy ? "正在生成" : "下载 PDF"}
            </Button>
          )}
        </header>
        <div className="overflow-hidden rounded-b-xl bg-white shadow-[0_8px_28px_-14px_#19312b38] ring-1 ring-black/5">
          {pending && (
            <>
              <p
                role="status"
                className="px-6 pt-7 text-sm text-stone-600 sm:px-11"
              >
                正在读取分享预览
              </p>
              <PaperSkeleton />
              {slow && (
                <div className="flex flex-wrap items-center gap-3 px-6 pb-6 text-sm text-stone-600 sm:px-11">
                  连接时间较长。
                  <Button size="sm" variant="outline" onPress={retry}>
                    重试
                  </Button>
                </div>
              )}
            </>
          )}
          {q.error && (
            <section className="px-6 py-10 sm:px-11 sm:py-14">
              <Link2Off
                aria-hidden="true"
                className="mb-4 text-stone-500"
                size={24}
              />
              <h1 className="mb-2 text-lg font-semibold">分享暂时无法访问</h1>
              <p role="alert" className="mb-5 text-base text-stone-700">
                {q.error.message}
              </p>
              <Button
                variant="outline"
                size="sm"
                isPending={q.isFetching}
                onPress={retry}
              >
                重新加载
              </Button>
            </section>
          )}
          {resume && (
            <>
              {exportError && (
                <p
                  role="alert"
                  className="bg-rose-50 px-6 py-3 text-sm text-rose-800"
                >
                  {exportError}
                </p>
              )}
              {/* 工具栏适应屏宽，正文则始终用作者选择的纸型排版。 */}
              <div ref={paper}>
                <div
                  ref={sheet}
                  className="origin-top-left [&_.resume-paper]:shadow-none! lg:[&_.resume-paper]:min-h-0!"
                  style={{ width: size.width }}
                >
                  <ResumePaper
                    markdown={resume.markdown}
                    appearance={resume.appearance}
                  />
                </div>
              </div>
            </>
          )}
        </div>
        <footer className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-stone-600 sm:mt-8">
          {resume && <SocialShare title="墨格 MOGE · 简历预览" />}
          <Brand className="inline-flex! min-h-8 items-center gap-1.5! [&>img]:h-4! [&>img]:w-5! [&>span]:text-sm! [&>span]:font-semibold [&>span]:tracking-normal! [&_small]:hidden!" />
          <p className="border-l border-stone-300 pl-3">
            用墨格，写好你的下一站。
          </p>
        </footer>
      </div>
    </main>
  );
}
