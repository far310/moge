"use client";

import { Button } from "@heroui/react";
import { ArrowUpRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

/** 以模板 ID 生成纸台的折角与压纹；相同模板在筛选、排序和刷新后保持同一图案。 */
function paperStageStyle(id: string): CSSProperties {
  let seed = 2166136261;
  for (const letter of id) {
    seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
  }
  const angle = 132 + ((seed >>> 0) % 17);
  const fold = 64 + ((seed >>> 8) % 11);
  const rules: string[] = [];
  // 在均匀网格上扰动线条位置和深浅，留下纸张压痕的节奏。
  for (let mark = 0; mark < 11; mark++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const position = 4 + mark * 9 + ((seed >>> 24) % 5);
    const tint = 5 + ((seed >>> 16) % 7);
    rules.push(
      `transparent ${position}%, color-mix(in oklab, var(--accent) ${tint}%, transparent) ${position}% calc(${position}% + 1px), transparent calc(${position}% + 1px)`,
    );
  }
  return {
    "--folio-angle": `${angle}deg`,
    "--folio-fold": `${fold}%`,
    "--folio-impressions": `linear-gradient(${angle + 20}deg, ${rules.join(", ")})`,
  } as CSSProperties;
}

/** 共用卡片结构，纸面保持展示用途，焦点与预览操作由同一个按钮承接。 */
export function TemplateCard({
  id,
  title,
  badge,
  details,
  children,
  onOpen,
}: {
  id: string;
  title: string;
  badge: string;
  details: ReactNode;
  children: ReactNode;
  onOpen: () => void;
}) {
  return (
    <article className="template-card">
      <div
        className="template-folio"
        style={paperStageStyle(id)}
        aria-hidden="true"
        inert
      >
        <div className="template-folio-paper">{children}</div>
      </div>
      <div className="template-card-info">
        <h3>{title}</h3>
        <div className="template-card-meta">{details}</div>
      </div>
      <div className="template-card-footer">
        <span className="template-access">{badge}</span>
        <Button
          variant="ghost"
          className="template-card-trigger"
          aria-label={`预览 ${title}`}
          onPress={onOpen}
        >
          <span>预览</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </Button>
      </div>
    </article>
  );
}
