import { Node } from "@tiptap/core";
import type { DOMOutputSpec } from "@tiptap/pm/model";
import { readResumeHtml, resumeInlineHtmlTags, type ResumeHtmlElement } from "@/features/resume/markdown/safe-html";

/** 将已过滤的 HTML 结构转换成 ProseMirror DOM 描述，文本由 DOM 序列化器处理。 */
export function resumeHtmlOutput(node: ResumeHtmlElement | string): DOMOutputSpec | string {
  return typeof node === "string" ? node : [node.tag, node.attrs, ...node.children.map(resumeHtmlOutput)];
}

/** 保留正文中的手写行内 HTML，用原子节点展示并在 Markdown 中原样写回。 */
export const MarkdownInlineHtml = Node.create({
  name: "resumeInlineHtml",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return { raw: { default: "", rendered: false } };
  },
  parseHTML() {
    return [{ tag: "span[data-resume-inline-html]", getAttrs: (element) => ({ raw: element.getAttribute("data-resume-inline-html") ?? "" }) }];
  },
  renderHTML({ node }) {
    return ["span", { "data-resume-inline-html": node.attrs.raw }, ...readResumeHtml(node.attrs.raw).map(resumeHtmlOutput)];
  },
  markdownTokenizer: {
    name: "resumeInlineHtml",
    level: "inline",
    start: (source) => source.search(/<[a-z]/i),
    tokenize(source) {
      const tags = /<(\/?)([a-z][\w-]*)(?=[\s/>])(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
      const opening = tags.exec(source);
      const name = opening?.[2].toLowerCase();
      // 简历格式标签和硬换行仍交给已有专用 tokenizer。
      if (!opening || opening.index !== 0 || opening[1] || !name || name === "br"
        || opening[0] === "<u>" || !resumeInlineHtmlTags.has(name) || /\sdata-resume-/i.test(opening[0])) return;
      if (name === "img") return { type: "resumeInlineHtml", raw: opening[0] };
      let depth = 1;
      for (let tag = tags.exec(source); tag; tag = tags.exec(source)) {
        if (tag[2].toLowerCase() !== name) continue;
        depth += tag[1] ? -1 : 1;
        if (depth === 0) return { type: "resumeInlineHtml", raw: source.slice(0, tags.lastIndex) };
      }
    },
  },
  parseMarkdown(token) {
    return { type: "resumeInlineHtml", attrs: { raw: token.raw ?? "" } };
  },
  renderMarkdown(node) {
    return String(node.attrs?.raw ?? "");
  },
});
