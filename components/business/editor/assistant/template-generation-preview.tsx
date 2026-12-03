"use client";

import { useCallback, useState } from "react";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import { getPaperSize } from "@/features/resume/rendering/paper";
import type { GeneratedResumeTemplate } from "@/features/templates/config/generation";
import { ReadOnlyPaperPreview } from "../shared/read-only-paper-preview";

/** 生成结果沿用模板中心的只读纸面组件，显示当前纸型和完整分页。 */
export function TemplateGenerationPreview({ template }: { template: GeneratedResumeTemplate }) {
  const { markdown, appearance, name } = template;
  const paper = getPaperSize(appearance.paperSize);
  const [pageCount, setPageCount] = useState(0);

  /** 按当前生成结果渲染纸面，原稿或外观更新后重新测量。 */
  const renderPaper = useCallback((id: string) => (
    <ResumePaper id={id} markdown={markdown} appearance={appearance} compact />
  ), [markdown, appearance]);

  return (
    <section className="template-generation-preview" aria-label="模板分页预览">
      <div className="template-generation-preview-meta">
        <h3>{name}</h3>
        <span>{paper.label}</span>
        <span role="status">{pageCount ? `${pageCount} 页` : "正在排版…"}</span>
      </div>
      <div className="template-generation-preview-scroll">
        <ReadOnlyPaperPreview paper={paper} fontSize={appearance.fontSize} fit={appearance.fit}
          renderPaper={renderPaper} onPageCount={setPageCount} />
      </div>
    </section>
  );
}
