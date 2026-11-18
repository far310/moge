import { scopeCss, splitLayout } from '@/features/resume/markdown/markdown';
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
export function renderCommunityPreview(draft: CommunityDraft) {
  const a = draft.appearance;
  const body = splitLayout(draft.markdown)
    .map((part) => '<section class="resume-section ' + part.kind + '">' + markdown(part.content) + '</section>')
    .join('');
  const photo = a.photo && /^data:image\/(png|jpeg|webp);base64,/.test(a.photo)
    ? '<img src="' + a.photo + '" alt="示例照片" style="width:80px;height:100px;object-fit:cover;float:right" />'
    : '';
  return '<article class="resume-paper theme-' + (a.layout || 'classic') + ' font-' + a.font + '" style="--resume-color:' + a.color + ';color:#182033;background-color:' + a.paperColor + ';font-size:' + a.fontSize + 'px;line-height:' + a.lineHeight + ';padding:' + a.pagePadding + 'px;width:794px;min-height:1123px"><style>' + scopeCss(a.css) + '</style>' + photo + body + '</article>';
}
