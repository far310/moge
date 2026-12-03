import { Marked } from "marked";
import { readResumeHtml, type ResumeHtmlElement } from "@/features/resume/markdown/safe-html";
import { parallelLayoutLanguage, readParallelLayout } from "@/features/resume/markdown/parallel-layout";
import { readResumeTable, resumeTableLanguage } from "@/features/resume/markdown/table";
import { readSkillProgress, skillProgressLanguage, skillProgressValueText } from "@/features/resume/markdown/skill-progress";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { scopeCss, splitLayout } from '@/features/resume/markdown/markdown';
import { scopePaperBaseCss } from "@/features/resume/rendering/paper-styles";
import { samplePortraitPath } from "@/features/templates/config/sample-portrait";
import { hash } from "@/server/security/crypto";
import type { CommunityDraft } from "@/types/business/templates/community";
/** 将文本和属性值转义为可嵌入的预览 HTML。 */
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]!));
}

/** 公开正文沿用纸面的 HTML 白名单，图片限于内嵌素材与系统示例照。 */
function publicPreviewNode(node: ResumeHtmlElement | string): string {
  if (typeof node === "string") return escapeHtml(node);
  const { tag, attrs, children } = node;
  if (tag === "img" && attrs.src !== samplePortraitPath &&
    !/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(attrs.src ?? "")) return "";
  const attributes = Object.entries(attrs).map(([name, value]) => ` ${name}="${escapeHtml(value)}"`).join("");
  if (["br", "hr", "img"].includes(tag)) return `<${tag}${attributes}>`;
  return `<${tag}${attributes}>${children.map(publicPreviewNode).join("")}</${tag}>`;
}

/** 用独立的 Markdown 解析器生成正文，复用纸面围栏校验，限制自定义块的递归深度。 */
function renderPreviewMarkdown(markdown: string, depth = 0): string {
  // 编辑器的分词器会产生 Tiptap 专用 token，不能直接交给普通 HTML 渲染器。
  const parser = new Marked({
    renderer: {
      /** 将纸面组件转成可阅读的内容，未知或无效的围栏仍按代码渲染。 */
      code({ lang, text }) {
        if (depth >= 8) return false;
        if (lang === parallelLayoutLanguage) {
          const layout = readParallelLayout(text);
          if (layout) {
            const items = layout.items.map((item) => renderPreviewMarkdown(item, depth + 1));
            return `<div>${items.join("")}</div>`;
          }
        }
        if (lang === resumeTableLanguage) {
          const table = readResumeTable(text);
          if (table) {
            const rows = table.map((row) => {
              const cells = row.map((cell) => {
                const tag = cell.header ? "th" : "td";
                const content = renderPreviewMarkdown(cell.markdown, depth + 1);
                return `<${tag} colspan="${cell.colspan ?? 1}" rowspan="${cell.rowspan ?? 1}">${content}</${tag}>`;
              });
              return `<tr>${cells.join("")}</tr>`;
            });
            return `<table><tbody>${rows.join("")}</tbody></table>`;
          }
        }
        if (lang === skillProgressLanguage) {
          const skill = readSkillProgress(text);
          if (skill) return `<p>${escapeHtml(skill.label)} · ${escapeHtml(skillProgressValueText(skill))}</p>`;
        }
        return false;
      },
    },
  });
  return parser.parse(markdown, { async: false, gfm: true });
}

/** 为社区卡片生成纸面预览，同页不同作品的 CSS 通过外观摘要隔离。 */
export function renderCommunityPreview(draft: CommunityDraft) {
  const a = draft.appearance;
  const paper = getPaperSize(a.paperSize);
  // 完整保留 GFM 表格、列表和链接，提交的 HTML 同样经过公开预览过滤。
  const body = splitLayout(draft.markdown)
    .map((part) => {
      const content = readResumeHtml(renderPreviewMarkdown(part.content)).map(publicPreviewNode).join("");
      return `<section class="resume-section ${part.kind}">${content}</section>`;
    })
    .join('');
  // 社区缩略纸面同时读取内嵌照片和生成器使用的固定示例照。
  const photo = a.photo === samplePortraitPath || /^data:image\/(png|jpeg|webp);base64,/i.test(a.photo)
    ? '<img src="' + escapeHtml(a.photo) + '" alt="示例照片" style="width:80px;height:100px;object-fit:cover;float:right" />'
    : '';
  // 内联变量承载草稿值，实际排版规则留在样式表中，基础改动才可覆盖计量和颜色。
  const styleId = hash(JSON.stringify(a));
  const scope = `.resume-paper[data-community-style="${styleId}"]`;
  const css = [
    `.resume-paper:where(${scope}){color:#182033;background-color:var(--resume-paper-color);font-size:var(--resume-size);line-height:var(--resume-line);padding:var(--resume-padding);width:${paper.width}px;min-height:${paper.height}px}`,
    // 有证件照的社区预览与编辑器共用内置版头插画的避让规则。
    scopePaperBaseCss(a.baseCss ?? "", scope, Boolean(photo)),
    scopeCss(a.css, scope),
  ].join("\n");
  return `<article class="resume-paper theme-${a.layout || "classic"} font-${a.font}" data-community-style="${styleId}" style="--resume-color:${a.color};--resume-paper-color:${a.paperColor};--resume-size:${a.fontSize}px;--resume-line:${a.lineHeight};--resume-padding:${a.pagePadding}px"><style>${css}</style>${photo}${body}</article>`;
}
