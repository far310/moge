import { Extension, Node, mergeAttributes } from "@tiptap/core";
import Paragraph from "@tiptap/extension-paragraph";
import Heading from "@tiptap/extension-heading";
import HardBreak from "@tiptap/extension-hard-break";
import Underline from "@tiptap/extension-underline";
import { resumeHtmlOutput } from "./markdown-inline-html";
import { markdownHeadingAfterHtml, readResumeHtml } from "@/features/resume/markdown/safe-html";
import { findInlineFormatEnd } from "./markdown-text-colors";
import { forEachEditorContent } from "./column-content";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { formatColumnBlock, readLeadingColumnBlock } from "@/features/resume/markdown/columns";
import { resumeHeaderMarker, sidebarHeadingMarker } from "@/features/resume/markdown/section-column";
import {
  countMarkdownHardBreaks,
  markdownHardBreak,
  markdownHardBreakTag,
} from "@/features/resume/markdown/hard-break";
import {
  formatAlignedMarkdown,
  isMarkdownAlignment,
  markdownAlignmentBlock,
} from "@/features/resume/markdown/alignment";
/** 左右栏以 Markdown 围栏保存，空栏在文档中保留可编辑的段落。 */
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
    start: (src) => src.search(/^:::[ \t]*(?:left|right)[ \t]*\r?$/m),
    tokenize(src, _tokens, lexer) {
      // 起始围栏只吃一行，避免把空栏的换行吞掉并匹配到下一栏的结束围栏。
      const m = /^:::[ \t]*(left|right)[ \t]*\r?\n([\s\S]*?)\r?\n:::[ \t]*(?:\r?\n|$)/.exec(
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
    const children = helpers.parseChildren(token.tokens || []);
    return {
      type: "layoutBlock",
      attrs: { side: token.side },
      content: children.length ? children : [helpers.createNode("paragraph")],
    };
  },
  renderMarkdown(node, helpers) {
    return `::: ${node.attrs?.side || "left"}\n${helpers.renderChildren(node.content || [], "\n\n")}\n:::`;
  },
});

/** 双栏中的独立可编辑栏位，不复用左右布局的拖动和调宽语义。 */
export const TwoColumnLane = Node.create({
  name: "twoColumnLane",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return { side: { default: "left" } };
  },
  parseHTML() {
    return [{ tag: "div[data-column]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-column": node.attrs.side }), 0];
  },
});

/** 左右内容彼此独立编辑，以专用 Markdown 围栏保存，不参与旧左右布局操作。 */
export const TwoColumnBlock = Node.create({
  name: "twoColumnBlock",
  group: "block",
  content: "twoColumnLane twoColumnLane",
  defining: true,
  parseHTML() {
    return [{ tag: "div[data-columns]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-columns": "true",
        class: "two-column-block",
      }),
      0,
    ];
  },
  markdownTokenizer: {
    name: "twoColumnBlock",
    level: "block",
    start: (src) => src.search(/^:::[ \t]*columns[ \t]*\r?$/m),
    tokenize(src, _tokens, lexer) {
      // 只消费当前行起始的完整围栏，避免跳过前文或误读代码块中的结束标记。
      if (!/^:::[ \t]*columns[ \t]*\r?\n/.test(src)) return undefined;
      const block = readLeadingColumnBlock(src);
      if (block?.kind !== "two") return undefined;
      return {
        type: "twoColumnBlock",
        raw: src.slice(0, block.end),
        leftTokens: lexer.blockTokens(block.left.text),
        rightTokens: lexer.blockTokens(block.right.text),
      };
    },
  },
  parseMarkdown(token, helpers) {
    const left = helpers.parseChildren(token.leftTokens || []);
    const right = helpers.parseChildren(token.rightTokens || []);
    return {
      type: "twoColumnBlock",
      content: [
        { type: "twoColumnLane", attrs: { side: "left" }, content: left.length ? left : [helpers.createNode("paragraph")] },
        { type: "twoColumnLane", attrs: { side: "right" }, content: right.length ? right : [helpers.createNode("paragraph")] },
      ],
    };
  },
  renderMarkdown(node, helpers) {
    const left = node.content?.find((lane) => lane.attrs?.side === "left");
    const right = node.content?.find((lane) => lane.attrs?.side === "right");
    return formatColumnBlock(helpers.renderChildren(left?.content || [], "\n\n"), helpers.renderChildren(right?.content || [], "\n\n"));
  },
});

/** 保留连续内容自动换栏的模式，和左右栏独立编辑的“双栏”节点互不混用。 */
export const FlowColumnBlock = Node.create({
  name: "flowColumnBlock",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML() {
    return [{ tag: "div[data-columns-flow]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-columns-flow": "true", class: "flow-column-block" }), 0];
  },
  markdownTokenizer: {
    name: "flowColumnBlock",
    level: "block",
    start: (src) => src.search(/^:::[ \t]*columns-flow[ \t]*\r?$/m),
    tokenize(src, _tokens, lexer) {
      // 与纸面共用围栏边界，同时把旧左右布局留在各自正文中解析。
      if (!/^:::[ \t]*columns-flow[ \t]*\r?\n/.test(src)) return undefined;
      const block = readLeadingColumnBlock(src);
      if (block?.kind !== "flow") return undefined;
      return { type: "flowColumnBlock", raw: src.slice(0, block.end), tokens: lexer.blockTokens(block.content.text) };
    },
  },
  parseMarkdown(token, helpers) {
    const children = helpers.parseChildren(token.tokens || []);
    return { type: "flowColumnBlock", content: children.length ? children : [helpers.createNode("paragraph")] };
  },
  renderMarkdown(node, helpers) {
    return `::: columns-flow\n${helpers.renderChildren(node.content || [], "\n\n")}\n::: end-columns-flow`;
  },
});

/** 保护会被 Markdown 识别为列表、标题、分隔线或简历围栏的段落开头。 */
function escapeParagraphStart(content: string) {
  return content.replace(
    /^ {0,3}(?:\d{1,9}[.)](?=[ \t]|$)|[+-](?=[ \t]|$)|#{1,6}(?=[ \t]|$)|-(?:[ \t]*-){2,}[ \t]*$|=+[ \t]*$|:::(?=[ \t]|$))/,
    (start) => start.replace(/[.)+#=:\-]/, "\\$&"),
  );
}

/** 保留段落语义与对齐属性，供源码切换和协作保存往返。 */
export const MarkdownParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    const content = escapeParagraphStart(this.parent?.(node, helpers, context) ?? "");
    const alignment = node.attrs?.textAlign;
    return isMarkdownAlignment(alignment)
      ? formatAlignedMarkdown(content, alignment)
      : content;
  },
});

/** 折叠旧工具栏生成的整标题重复标记，仅匹配首尾完全配对的包装。 */
function normalizeHeadingWrappers(text: string) {
  const prefix = /^(?:\*{1,3}|<u>)+/.exec(text)?.[0];
  if (!prefix) return;
  const marks = prefix.match(/\*{1,3}|<u>/g) ?? [];
  if (marks.filter((mark) => mark === "<u>").length < 2) return;
  const closing = [...marks].reverse().map((mark) => mark === "<u>" ? "</u>" : mark).join("");
  if (!text.endsWith(closing) || prefix.length + closing.length >= text.length) return;
  const bold = marks.some((mark) => mark === "**" || mark === "***");
  const italic = marks.some((mark) => mark === "*" || mark === "***");
  const delimiter = "*".repeat((bold ? 2 : 0) + (italic ? 1 : 0));
  return `${delimiter}<u>${text.slice(prefix.length, -closing.length)}</u>${delimiter}`;
}

/** 让排版属性随标题节点进入正文历史、协作与 Markdown。 */
export const MarkdownHeading = Heading.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      sidebar: {
        default: false,
        parseHTML: (element) => element.getAttribute("data-resume-sidebar") === "true",
        renderHTML: (attrs) => attrs.sidebar ? { "data-resume-sidebar": "true" } : {},
      },
    };
  },
  parseMarkdown(token, helpers) {
    const normalized = normalizeHeadingWrappers(token.text ?? "");
    if (normalized && helpers.tokenizeInline) {
      token = { ...token, tokens: helpers.tokenizeInline(normalized) };
    }
    const last = token.tokens?.at(-1);
    if (token.depth === 2 && last?.type === "html" && last.raw === sidebarHeadingMarker) {
      return helpers.createNode("heading", { level: 2, sidebar: true },
        helpers.parseInline(token.tokens?.slice(0, -1) ?? []));
    }
    return this.parent?.(token, helpers) ?? [];
  },
  renderMarkdown(node, helpers, context) {
    // 章节标题末尾的井号可能是文字（如 C #），不能作为 Markdown 的结束标记。
    const heading = (this.parent?.(node, helpers, context) ?? "")
      .replace(/(^#{1,6} |[ \t])(#+)$/, "$1\\$2");
    // 空标题可能处于改名过程中，也需要保留栏位。
    const content = node.attrs?.level === 2 && node.attrs.sidebar
      ? (heading || "## ") + sidebarHeadingMarker
      : heading;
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
    start: (src) => src.search(/^::: align=/m),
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

/** 读取旧下划线写法以及支持嵌套 Markdown 的 u 标签。 */
export const MarkdownUnderline = Underline.extend({
  markdownTokenizer: {
    name: "underline",
    level: "inline",
    start: (src) => src.search(/\+\+|<u>/),
    tokenize(src, _tokens, lexer) {
      if (src.startsWith("<u>")) {
        const content = src.slice(3).split("\n", 1)[0];
        const end = findInlineFormatEnd(content, "u");
        if (end > 0) return { type: "underline", raw: src.slice(0, end + 7), tokens: lexer.inlineTokens(content.slice(0, end)) };
      }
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
    return `<u>${helpers.renderChildren(node)}</u>`;
  },
});
/** 保留 Tiptap 的节点和快捷键，直接往返无属性的 HTML 换行，不依赖浏览器 DOM。 */
export const MarkdownHardBreak = HardBreak.extend({
  markdownTokenizer: {
    name: "resumeHardBreak",
    level: "inline",
    start: (src) => src.search(markdownHardBreakTag),
    tokenize(src) {
      const match = markdownHardBreakTag.exec(src);
      return match?.index === 0 ? { type: "br", raw: match[0] } : undefined;
    },
  },
  renderMarkdown: () => markdownHardBreak,
});

/** 换行标签块还原为硬换行，手写 HTML 块保留原稿并显示过滤后的内容。 */
export const RawHtml = Node.create({
  name: "rawHtml",
  group: "block",
  atom: true,
  addAttributes() {
    return { raw: { default: "" } };
  },
  parseHTML() {
    return [
      { tag: "div[data-raw-html]", getAttrs: (element) => ({ raw: element.getAttribute("data-raw-html") ?? "" }) },
      { tag: "pre[data-raw-html]", getAttrs: (element) => ({ raw: element.textContent ?? "" }) },
    ];
  },
  renderHTML({ node }) {
    const raw = String(node.attrs.raw);
    // 页眉标记是目录锚点，注释也只保留在源码中。
    const content = readResumeHtml(raw);
    return ["div", { "data-raw-html": raw, hidden: content.length ? null : "hidden" }, ...content.map(resumeHtmlOutput)];
  },
  markdownTokenName: "html",
  markdownTokenizer: {
    name: "html",
    level: "block",
    // 原生 HTML 已能打断段落，禁止探测以免探测 Lexer 改写当前分词状态。
    start: () => -1,
    tokenize(source) {
      const boundary = markdownHeadingAfterHtml(source);
      if (boundary) return { type: "html", raw: source.slice(0, boundary), block: true };
    },
  },
  parseMarkdown(token) {
    const raw = token.raw || token.text || "";
    const breaks = countMarkdownHardBreaks(raw);
    return breaks
      ? { type: "paragraph", content: Array.from({ length: breaks }, () => ({ type: "hardBreak" })) }
      // Marked 把闭合标签后的分块空行计入 raw；栏位序列化会重新加入段间距。
      // 只移除标签外的行尾，pre 等标签内部的缩进与换行仍由节点保存。
      : { type: "rawHtml", attrs: { raw: raw.replace(/>(?:[ \t]*\r?\n)+$/, ">") } };
  },
  renderMarkdown(node) {
    return String(node.attrs?.raw || "");
  },
});

/** 正文目录按顶层标题和页眉锚点计数，避免姓名换栏后后续目录错位。 */
export function isResumeOutlineNode(node: ProseMirrorNode) {
  return (node.type.name === "heading" && node.attrs.level <= 2) ||
    (node.type.name === "rawHtml" && String(node.attrs.raw).trim() === resumeHeaderMarker);
}

/** 按原稿顺序读取顶层和栏内标题的位置，浮动目录可额外包含三级及更低标题。 */
export function readEditorHeadings(doc: ProseMirrorNode, includeSubheadings = false) {
  const headings: { node: ProseMirrorNode; position: number }[] = [];
  forEachEditorContent(doc, (parent, start) => {
    parent.forEach((node, offset) => {
      const include = includeSubheadings ? node.type.name === "heading" : isResumeOutlineNode(node);
      if (include) headings.push({ node, position: start + offset });
    });
  });
  return headings.sort((left, right) => left.position - right.position);
}
