"use client";

import { useState, type CSSProperties } from "react";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { publishedTemplateAppearance } from "@/features/templates/config/published-appearance";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { ResumePaper } from "../resume/resume-paper";
import "./styles/thumbnail.scss";

/** 卡片优先显示发布封面，缺少图片或加载失败时按真实纸型渲染正文。 */
export function TemplateThumbnail({ template }: { template: ResumeTemplate }) {
  const appearance = publishedTemplateAppearance(template);
  const paper = getPaperSize(appearance.paperSize);
  const [failedCover, setFailedCover] = useState<string>();
  const cover = template.cover;
  return (
    <div
      className="template-stage"
      style={
        {
          aspectRatio: `${paper.width} / ${paper.height}`,
          "--template-paper-width": `${paper.width}px`,
        } as CSSProperties
      }
    >
      {cover && cover !== failedCover ? (
        <img
          className="template-cover"
          src={cover}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailedCover(cover)}
        />
      ) : (
        <div className="template-paper-scale" aria-hidden="true" inert>
          <ResumePaper
            markdown={template.markdown}
            appearance={appearance}
            compact
          />
        </div>
      )}
    </div>
  );
}
