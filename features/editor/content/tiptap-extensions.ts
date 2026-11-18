import { Node, mergeAttributes } from "@tiptap/core";
import Underline from "@tiptap/extension-underline";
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
