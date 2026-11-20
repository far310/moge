import { Mark } from "@tiptap/core";
import { readResumeFont, readResumeFontTag } from "@/features/resume/markdown/text-fonts";
import { findInlineFormatEnd } from "./markdown-text-colors";

/** 让局部字族在编辑、粘贴和 Markdown 投影之间往返，并保留其他行内标记。 */
export const MarkdownTextFont = Mark.create({
  name: "resumeTextFont",
  addAttributes() {
    return { font: { default: null, rendered: false } };
  },
  parseHTML() {
    return [{ tag: "span[data-resume-font]", getAttrs(element) {
      const font = readResumeFont(element.getAttribute("data-resume-font"));
      return font ? { font: font.id } : false;
    } }];
  },
  renderHTML({ mark }) {
    const font = readResumeFont(mark.attrs.font);
    return ["span", font ? { "data-resume-font": font.id, style: `font-family: ${font.family}` } : {}, 0];
  },
  markdownTokenizer: {
    name: "resumeTextFont",
    level: "inline",
    start: (src) => src.indexOf('<span data-resume-font="'),
    tokenize(src, _tokens, lexer) {
      const opening = /^<span data-resume-font="[a-z]+">/.exec(src)?.[0];
      const font = opening && readResumeFontTag(opening);
      if (!opening || !font) return;
      const content = src.slice(opening.length);
      const end = findInlineFormatEnd(content, "span");
      if (end <= 0) return;
      return { type: "resumeTextFont", raw: src.slice(0, opening.length + end + 7), font: font.id, tokens: lexer.inlineTokens(content.slice(0, end)) };
    },
  },
  parseMarkdown(token, helpers) {
    return helpers.applyMark("resumeTextFont", helpers.parseInline(token.tokens || []), { font: token.font });
  },
  renderMarkdown(node, helpers) {
    const font = readResumeFont(node.attrs?.font);
    const content = helpers.renderChildren(node);
    return font ? `<span data-resume-font="${font.id}">${content}</span>` : content;
  },
});
