"use client";

import Link from "next/link";
import { Button } from "@heroui/react";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { cn } from "cn";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import { compileResumeTemplate } from "@/features/templates/config/compile-template";
import { templateArtDirections } from "@/features/templates/config/template-art-catalog";

/** 用同一组示例履历比较工作台实际支持的三种纸面设计。 */
const designs = [
  { direction: "editorial", layout: "single", caption: "单栏 · 精简一页" },
  { direction: "swiss", layout: "free", caption: "自由布局 · 精简一页" },
  { direction: "gallery", layout: "splitCover", caption: "摘要双栏 · 案例通栏" },
] as const;

/** 将样张交给工作台共用的编译器生成正文与纸面设置。 */
const specimens = designs.map(({ direction, layout, caption }) => ({
  id: direction,
  title: templateArtDirections[direction].label,
  caption,
  design: compileResumeTemplate({
    name: templateArtDirections[direction].label,
    heading: "林予宁",
    subtitle: "资深产品设计师",
    portrait: false,
    layout,
    appearance: { artDirection: direction, theme: "moge" },
    sections: [
      {
        title: "个人简介",
        position: { x: 0.08, y: 530, width: 0.49 },
        blocks: [{ type: "paragraph", text: "负责企业软件的产品设计，擅长梳理复杂流程，推动方案从研究走向交付。" }],
      },
      {
        title: "设计专长",
        position: { x: 0.61, y: 530, width: 0.30 },
        blocks: [{ type: "list", items: ["用户研究", "交互设计", "设计系统"] }],
      },
      {
        title: "代表项目",
        position: { x: 0.08, y: 345, width: 0.83 },
        blocks: [{ type: "entry", title: "企业配置台改版", detail: "体验策略与交互设计", bullets: [
          "梳理管理员的开户、配置和权限任务，合并重复的入口。",
          "与工程团队推进分步引导上线，新用户完成首次配置的时间缩短 30%。",
        ] }],
      },
    ],
  }, "zh-CN"),
}));

/** 首页样张直接使用纸面组件，窄屏按所选风格显示一张。 */
export function AiTemplateDemo() {
  const [selected, setSelected] = useState(specimens[0].id);
  return (
    <section id="ai-templates" aria-labelledby="ai-templates-title" className="b-section b-container b-ai-templates">
      <div className="b-section-heading">
        <div>
          <span className="b-eyebrow">AI 生成模板</span>
          <h2 id="ai-templates-title">同一个岗位，<br />试试不同的版式。</h2>
        </div>
        <p>以资深产品设计师为例，看看不同风格如何安排版头、栏目和代表项目。</p>
      </div>
      <div className="b-ai-template-picker b-style-controls" role="group" aria-label="切换示例风格">
        {specimens.map(({ id, title }) => (
          <Button key={id} aria-pressed={selected === id}
            variant={selected === id ? "primary" : "secondary"} onPress={() => setSelected(id)}>
            {title}
          </Button>
        ))}
      </div>
      <div className="b-ai-template-grid">
        {specimens.map(({ id, title, caption, design }) => (
          <figure key={id} className={cn("b-ai-template-sample", { "is-selected": selected === id })}>
            <div className="b-ai-template-preview">
              <ResumePaper markdown={design.markdown} appearance={design.appearance} compact />
            </div>
            <figcaption className="b-template-meta">
              <b>{title}</b><span>{caption}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="b-ai-template-footer">
        <p>可选中文或英文、一页或多页，也可以按岗位推荐或随机选风格。背景、装饰和章节位置可写进设计要求，生成后和示例内容一起编辑。</p>
        <Link href="/my-templates/new?generate=ai" className="b-button b-button-primary">
          生成我的模板 <ArrowUpRight size={18} />
        </Link>
      </div>
    </section>
  );
}
