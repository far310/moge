import { Mark } from "@tiptap/core";
import { readResumeTextSize, readResumeTextSizeTag } from "@/features/resume/markdown/text-size";
import { findInlineFormatEnd } from "./markdown-text-colors";

/** 让局部字号在编辑、粘贴和 Markdown 投影之间往返，并保留其他行内标记。 */
export const MarkdownTextSize = Mark.create({
  name: "resumeTextSize",
  addAttributes() {
    return { size: { default: null, rendered: false } };
  },
  parseHTML() {
    return [{ tag: "span[data-resume-size]", getAttrs(element) {
      const size = readResumeTextSize(element.getAttribute("data-resume-size"));
      return size ? { size: size } : false;
    } }];
  },
  renderHTML({ mark }) {
    const size = readResumeTextSize(mark.attrs.size);
    return ["span", size ? { "data-resume-size": size, style: `font-size: ${size}px` } : {}, 0];
  },
  markdownTokenizer: {
    name: "resumeTextSize",
    level: "inline",
    start: (src) => src.indexOf('<span data-resume-size="'),
    tokenize(src, _tokens, lexer) {
      const opening = /^<span data-resume-size="\d{1,2}">/.exec(src)?.[0];
      const size = opening && readResumeTextSizeTag(opening);
      if (!opening || !size) return;
      const content = src.slice(opening.length);
      const end = findInlineFormatEnd(content, "span");
      if (end <= 0) return;
      return { type: "resumeTextSize", raw: src.slice(0, opening.length + end + 7), size: size, tokens: lexer.inlineTokens(content.slice(0, end)) };
    },
  },
  parseMarkdown(token, helpers) {
    return helpers.applyMark("resumeTextSize", helpers.parseInline(token.tokens || []), { size: token.size });
  },
  renderMarkdown(node, helpers) {
    const size = readResumeTextSize(node.attrs?.size);
    const content = helpers.renderChildren(node);
    return size ? `<span data-resume-size="${size}">${content}</span>` : content;
  },
});
