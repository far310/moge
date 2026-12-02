"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { getPaperPages } from "@/features/resume/rendering/paper-layout";
import type { PaperPage } from "@/features/resume/rendering/pagination";
import type { GeneratedResumeTemplate } from "@/features/templates/config/generation";
import { EditorPaperPages } from "../shared/editor-paper-pages";

/** 以真实纸面测量全部分页，预览和应用后的编辑器共用坐标与背景绘制。 */
export function TemplateGenerationPreview({ template }: { template: GeneratedResumeTemplate }) {
  const sourceId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<PaperPage[]>([]);
  const [scale, setScale] = useState(0.5);
  const paper = getPaperSize(template.appearance.paperSize);

  useLayoutEffect(() => {
    const source = document.getElementById(sourceId);
    const container = viewport.current;
    if (!source || !container) return;
    let disposed = false;
    /** 字体、图片和容器变化后按原纸型重新分页，保留实际换行。 */
    function measure() {
      if (disposed || !source || !container) return;
      setScale(Math.min(1, Math.max(0.1, (container.clientWidth - 32) / paper.width)));
      setPages(getPaperPages(source));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(source);
    observer.observe(container);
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
  }, [template, sourceId, paper.width]);

  return (
    <section className="template-generation-preview" aria-label="模板分页预览">
      {/* 模板名称与分页信息共用一行，为实际纸面保留高度。 */}
      <div className="template-generation-preview-meta">
        <h3>{template.name}</h3>
        <span>{paper.label}</span>
        <span role="status">{pages.length ? `${pages.length} 页` : "正在排版…"}</span>
      </div>
      <div className="template-generation-preview-scroll" ref={viewport}>
        <div className="template-generation-preview-pages" style={{ width: paper.width, zoom: scale }}>
          <EditorPaperPages paper={paper} pages={pages} sourceId={sourceId} printing={false} designHandles={false} accessible />
        </div>
      </div>
      {createPortal(
        <div className="template-generation-measure" style={{ width: paper.width }} aria-hidden="true" inert>
          <ResumePaper id={sourceId} markdown={template.markdown} appearance={template.appearance} compact />
        </div>,
        document.body,
      )}
    </section>
  );
}
