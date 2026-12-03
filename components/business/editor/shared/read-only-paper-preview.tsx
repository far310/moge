"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { getFittedPaperPages } from "@/features/resume/rendering/paper-layout";
import { quarterTurnFrame } from "@/features/resume/rendering/image-transform";
import { updateStaticPortrait } from "@/features/resume/rendering/photo";
import type { PaperPage } from "@/features/resume/rendering/pagination";
import { EditorPaperPages } from "./editor-paper-pages";

/** 已发布纸面由服务端渲染，图片就绪后还原尺寸和绕排再分页。 */
export type PublishedPaperPreview = {
  html: string;
  portrait?: Parameters<typeof updateStaticPortrait>[1];
};

/** 生成结果和社区模板共用的只读纸面，按完整纸张测量，并随容器宽度缩放。 */
export function ReadOnlyPaperPreview({
  paper,
  fontSize,
  fit,
  renderPaper,
  published,
  firstOnly = false,
  onPageCount,
}: {
  paper: ReturnType<typeof getPaperSize>;
  fontSize: number;
  fit: boolean;
  renderPaper?: (id: string) => ReactNode;
  published?: PublishedPaperPreview;
  firstOnly?: boolean;
  onPageCount?: (count: number) => void;
}) {
  const sourceId = useId();
  const host = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<PaperPage[]>([]);

  useLayoutEffect(() => {
    const source = host.current?.querySelector<HTMLElement>(":scope > .resume-paper");
    if (!source) return;
    source.id = sourceId;
    let disposed = false;

    /** 字体与图片加载后重新分页，静态稿同步恢复照片和旋转图片的自然比例。 */
    function measure() {
      if (disposed || !source) return;
      if (published) {
        if (published.portrait) updateStaticPortrait(source, published.portrait);
        for (const image of source.querySelectorAll<HTMLImageElement>(".resume-image-quarter-turn > img")) {
          const figure = image.closest<HTMLElement>(".resume-captioned-image");
          const frame = quarterTurnFrame(image.naturalWidth, image.naturalHeight, Number(image.getAttribute("width")) || null);
          figure?.style.setProperty("width", frame.width + "px");
          figure?.style.setProperty("--image-source-ratio", String(frame.sourceRatio));
        }
      }
      const next = getFittedPaperPages(source, fontSize, fit);
      setPages(next);
      onPageCount?.(next.length);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(source);
    source.addEventListener("load", measure, true);
    document.fonts.addEventListener("loadingdone", measure);
    void document.fonts.ready.then(measure);
    measure();
    return () => {
      disposed = true;
      observer.disconnect();
      source.removeEventListener("load", measure, true);
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [fit, fontSize, onPageCount, paper.width, published, renderPaper, sourceId]);

  return (
    <div style={{ containerType: "inline-size" }}>
      {/* 缩放仅作用于分页副本，模板中的坐标和换行使用原纸张宽度。 */}
      <div className="mx-auto" style={{
        width: paper.width,
        zoom: `min(1, tan(atan2(100cqw, ${paper.width}px)))`,
      }}>
        <EditorPaperPages paper={paper} pages={firstOnly ? pages.slice(0, 1) : pages} sourceId={sourceId} printing={false} designHandles={false} accessible />
      </div>
      {typeof document !== "undefined" && createPortal(
        <div ref={host} data-paper-preview-source className="pointer-events-none invisible fixed top-0 right-full"
          style={{ width: paper.width }} aria-hidden="true" inert
          dangerouslySetInnerHTML={published ? { __html: published.html } : undefined}>
          {published ? undefined : renderPaper?.(sourceId)}
        </div>,
        document.body,
      )}
    </div>
  );
}
