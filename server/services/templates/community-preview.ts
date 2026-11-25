import { scopeCss, splitLayout } from '@/features/resume/markdown/markdown';
import { scopePaperBaseCss } from "@/features/resume/rendering/paper-styles";
import { hash } from "@/server/security/crypto";
import type { CommunityDraft } from "@/types/business/templates/community";
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]!));
}
function inline(value: string) {
  return escapeHtml(value)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) =>
      /^https?:\/\//.test(url) ? '<a href="' + escapeHtml(url) + '">' + label + '</a>' : '<span>' + label + '</span>',
    );
}
function markdown(value: string) {
  const lines = value.split(/\r?\n/), out: string[] = [];
  let list = false;
  for (const line of lines) {
    if (!line.trim()) { if (list) { out.push('</ul>'); list = false; } continue; }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      if (list) { out.push('</ul>'); list = false; }
      out.push('<h' + heading[1].length + '>' + inline(heading[2]) + '</h' + heading[1].length + '>');
      continue;
    }
    const item = line.match(/^\s*[-*]\s+(.+)$/);
    if (item) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + inline(item[1]) + '</li>'); continue; }
    if (list) { out.push('</ul>'); list = false; }
    out.push('<p>' + inline(line) + '</p>');
  }
  if (list) out.push('</ul>');
  return out.join('');
}
/** 为社区卡片生成纸面预览，同页不同作品的 CSS 通过外观摘要隔离。 */
export function renderCommunityPreview(draft: CommunityDraft) {
  const a = draft.appearance;
  const body = splitLayout(draft.markdown)
    .map((part) => '<section class="resume-section ' + part.kind + '">' + markdown(part.content) + '</section>')
    .join('');
  const photo = a.photo && /^data:image\/(png|jpeg|webp);base64,/.test(a.photo)
    ? '<img src="' + a.photo + '" alt="示例照片" style="width:80px;height:100px;object-fit:cover;float:right" />'
    : '';
  // 内联变量承载草稿值，实际排版规则留在样式表中，基础改动才可覆盖计量和颜色。
  const styleId = hash(JSON.stringify(a));
  const scope = `.resume-paper[data-community-style="${styleId}"]`;
  const css = [
    `.resume-paper:where(${scope}){color:#182033;background-color:var(--resume-paper-color);font-size:var(--resume-size);line-height:var(--resume-line);padding:var(--resume-padding);width:794px;min-height:1123px}`,
    scopePaperBaseCss(a.baseCss ?? "", scope),
    scopeCss(a.css, scope),
  ].join("\n");
  return `<article class="resume-paper theme-${a.layout || "classic"} font-${a.font}" data-community-style="${styleId}" style="--resume-color:${a.color};--resume-paper-color:${a.paperColor};--resume-size:${a.fontSize}px;--resume-line:${a.lineHeight};--resume-padding:${a.pagePadding}px"><style>${css}</style>${photo}${body}</article>`;
}
