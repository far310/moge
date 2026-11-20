import { Extension, Node, mergeAttributes } from "@tiptap/core";
import Paragraph from "@tiptap/extension-paragraph";
import Heading from "@tiptap/extension-heading";
import Underline from "@tiptap/extension-underline";
import {
  formatAlignedMarkdown,
  isMarkdownAlignment,
  markdownAlignmentBlock,
} from "@/features/resume/markdown/alignment";
export const LayoutBlock = Node.create({
  name: "layoutBlock",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return { side: { default: "left" } };
  },
  parseHTML() {
    return [{ tag: "div[data-layout]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-layout": node.attrs.side,
        class: `layout-block layout-block-${node.attrs.side}`,
      }),
      0,
    ];
  },
  markdownTokenizer: {
    name: "layoutBlock",
    level: "block",
    start: (src) => src.indexOf(":::"),
    tokenize(src, _tokens, lexer) {
      const m = /^:::\s*(left|right)\s*\n([\s\S]*?)\n:::[ \t]*(?:\n|$)/.exec(
        src,
      );
      if (!m) return undefined;
      return {
        type: "layoutBlock",
        raw: m[0],
        side: m[1],
        tokens: lexer.blockTokens(m[2]),
      };
    },
  },
  parseMarkdown(token, helpers) {
    return {
      type: "layoutBlock",
      attrs: { side: token.side },
      content: helpers.parseChildren(token.tokens || []),
    };
  },
  renderMarkdown(node, helpers) {
    return `::: ${node.attrs?.side || "left"}\n${helpers.renderChildren(node.content || [], "\n\n")}\n:::`;
  },
});

/** 保留 Tiptap 原有节点与命令，在序列化时附加对齐信息。 */
export const MarkdownParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    const content = this.parent?.(node, helpers, context) ?? "";
    const alignment = node.attrs?.textAlign;
    return isMarkdownAlignment(alignment)
      ? formatAlignedMarkdown(content, alignment)
      : content;
  },
});

/** 复用官方标题序列化，输出可在源码与预览中还原的对齐块。 */
export const MarkdownHeading = Heading.extend({
  renderMarkdown(node, helpers, context) {
    const content = this.parent?.(node, helpers, context) ?? "";
    const alignment = node.attrs?.textAlign;
    return isMarkdownAlignment(alignment)
      ? formatAlignedMarkdown(content, alignment)
      : content;
  },
});

/** 读取 Markdown 对齐围栏并恢复现有 textAlign 属性，保持协作节点结构不变。 */
export const MarkdownTextAlign = Extension.create({
  name: "markdownTextAlign",
  markdownTokenName: "textAlignBlock",
  markdownTokenizer: {
    name: "textAlignBlock",
    level: "block",
    start: (src) => src.indexOf("::: align="),
    tokenize(src, _tokens, lexer) {
      const match = markdownAlignmentBlock.exec(src);
      if (!match || match.index !== 0) return undefined;
      return {
        type: "textAlignBlock",
        raw: match[0],
        align: match[1],
        tokens: lexer.blockTokens(match[2]),
      };
    },
  },
  parseMarkdown(token, helpers) {
    return helpers.parseChildren(token.tokens || []).map((node) =>
      node.type === "paragraph" || node.type === "heading"
        ? { ...node, attrs: { ...node.attrs, textAlign: token.align } }
        : node,
    );
  },
});

export const MarkdownUnderline = Underline.extend({
  markdownTokenizer: {
    name: "underline",
    level: "inline",
    start: (src) => src.indexOf("++"),
    tokenize(src, _tokens, lexer) {
      const m = /^\+\+([^+\n]+)\+\+/.exec(src);
      if (!m) return undefined;
      return { type: "underline", raw: m[0], tokens: lexer.inlineTokens(m[1]) };
    },
  },
  parseMarkdown(token, helpers) {
    return helpers.applyMark(
      "underline",
      helpers.parseInline(token.tokens || []),
    );
  },
  renderMarkdown(node, helpers) {
    return `++${helpers.renderChildren(node)}++`;
  },
});
export const RawHtml = Node.create({
  name: "rawHtml",
  group: "block",
  atom: true,
  addAttributes() {
    return { raw: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "pre[data-raw-html]" }];
  },
  renderHTML({ node }) {
    return [
      "pre",
      { "data-raw-html": "", class: "raw-html-block" },
      String(node.attrs.raw),
    ];
  },
  markdownTokenName: "html",
  parseMarkdown(token) {
    return { type: "rawHtml", attrs: { raw: token.raw || token.text || "" } };
  },
  renderMarkdown(node) {
    return String(node.attrs?.raw || "");
  },
});
