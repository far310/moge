"use client";

import { readResumeHtml, resumeInlineHtmlTags, type ResumeHtmlElement } from "@/features/resume/markdown/safe-html";
import { createContext, Fragment, useContext, useId, useLayoutEffect, useMemo, useRef, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform, type ExtraProps, type UrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { defaultAppearance } from "@/features/resume/model/model";
import type { Appearance } from "@/types/business/resume/model";
import {
  markdownAlignmentBlock,
  markdownAlignmentOpening,
  markdownAlignmentClosing,
} from "@/features/resume/markdown/alignment";
import { getResumeSections, getResumeSubsections } from "@/features/resume/model/resume-sections";
import { isResumeImageDataUrl } from "@/features/resume/markdown/image";
import { readSkillProgress, skillProgressLanguage } from "@/features/resume/markdown/skill-progress";
import { parallelLayoutLanguage, readParallelLayout } from "@/features/resume/markdown/parallel-layout";
import { readResumeTable, resumeTableLanguage } from "@/features/resume/markdown/table";
import { countMarkdownHardBreaks } from "@/features/resume/markdown/hard-break";
import { readResumeColorTag } from "@/features/resume/markdown/text-colors";
import { readResumeTextSizeTag } from "@/features/resume/markdown/text-size";
import { readResumeFont, readResumeFontTag } from "@/features/resume/markdown/text-fonts";
import { resumeListHint, resumeNumbering } from "@/features/resume/markdown/list-numbering";
import { findColumnBlocks } from "@/features/resume/markdown/columns";
import { scopePaperBaseCss } from "@/features/resume/rendering/paper-styles";
import { getLayoutItems, getResumeHeaderLayout, scopeCss, splitLayout } from "@/features/resume/markdown/markdown";
import { themes } from "@/features/resume/config/themes";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { getPaperBackgroundStyle, isPaperImage } from "@/features/resume/rendering/paper-images";
import { PaperDecorations, type PaperDecorationActions } from "./paper-decorations";
import { getSectionPlacementKeys, positionFreeSections, type SectionPosition } from "@/features/resume/rendering/section-position";
import { bindFreeSectionSelection, maskCoveredFreeSectionHandles } from "./paper-free-section-feedback";
import {
  getColumnWidthKey,
  layoutRowFallbackKey,
  readColumnLeft,
  resumeHeaderMarker,
  sidebarHeadingMarker,
} from "@/features/resume/markdown/section-column";
import { ResumeIcon } from "@/components/business/resume/resume-icons";
import { isResumeIconName } from "@/features/resume/config/icon-names";
import { ResumeSkillProgress } from "./skill-progress";
import { ResumePhoto } from "./resume-photo";
import { ResumeBodyImage } from "./resume-body-image";
import { PaperParallelGrid, PaperParallelResizeContext, type PaperParallelResize } from "./paper-parallel-grid";
import { PaperColumnLane, PaperColumnResizer, PaperDesignContext, PaperDragBlock, PaperDropColumn, PaperHeaderLane, type PaperDrop } from "./paper-design";
import type { PhotoPosition } from "@/features/resume/rendering/photo";
import type { ImageTransform } from "@/features/resume/rendering/image-transform";
import { paperSourceAttributes, type PaperSourceAttributes } from "./paper-source-range";
import { PaperFreeSection, PaperFreeSectionContext } from "./paper-free-section";
/** 预览处理 Markdown 行内格式时使用的节点字段。 */
interface MdNode {
  type: string;
  value?: string;
  url?: string;
  lang?: string;
  meta?: string;
  ordered?: boolean;
  position?: { start: { offset?: number }; end?: { offset?: number } };
  children?: MdNode[];
  data?: { resumeHtml?: boolean; hName?: string; hProperties?: Record<string, string> };
}

/** 查找其内部仍按 Markdown 解释的项目行内格式。 */
function readInlineFormat(value: string) {
  if (value === "<u>") return { tag: "u", style: undefined };
  const size = readResumeTextSizeTag(value);
  if (size) return { tag: "span", style: `font-size: ${size}px` };
  const font = readResumeFontTag(value);
  if (font) return { tag: "span", style: `font-family: ${font.family}` };
  const color = readResumeColorTag(value);
  return color && { tag: color.tag, style: `${color.property}: ${color.color}${color.tag === "mark" ? "; color: inherit" : ""}` };
}

/** 将过滤后的 HTML 映射为普通渲染节点，使纸面复用现有链接和图片组件。 */
function paperHtmlNode(node: ResumeHtmlElement | string): MdNode {
  return typeof node === "string" ? { type: "text", value: node } : {
    type: "emphasis",
    data: { resumeHtml: true, hName: node.tag, hProperties: node.attrs },
    children: node.children.map(paperHtmlNode),
  };
}

/** 匹配行内 HTML 的标签对，项目格式递归处理 Markdown，手写 HTML 按原始片段解析。 */
function groupInlineFormats(children: MdNode[], source: string) {
  const result: MdNode[] = [];
  const pairs = new Map<number, number>();
  const openings: { tag: string; index: number }[] = [];
  for (let index = 0; index < children.length; index++) {
    const node = children[index];
    if (node.type !== "html" || !node.value) continue;
    const current = openings.at(-1);
    if (current && new RegExp(`^</${current.tag}\\s*>`, "i").test(node.value)) {
      pairs.set(current.index, index);
      openings.pop();
    } else {
      const tag = /^<([a-z][\w-]*)(?=[\s/>])/i.exec(node.value)?.[1].toLowerCase();
      if (tag && tag !== "br" && tag !== "img") openings.push({ tag, index });
    }
  }
  for (let index = 0; index < children.length; index++) {
    const end = pairs.get(index);
    const node = children[index];
    const format = end && readInlineFormat(node.value ?? "");
    if (!end) {
      result.push(node);
      continue;
    }
    if (!format) {
      const start = node.position?.start.offset;
      const finish = children[end].position?.end?.offset;
      if (start !== undefined && finish !== undefined) {
        result.push(...readResumeHtml(source.slice(start, finish)).map(paperHtmlNode));
        index = end;
      } else {
        result.push(node);
      }
      continue;
    }
    result.push({
      type: "emphasis",
      data: {
        hName: format.tag,
        hProperties: format.style ? { style: format.style } : {},
      },
      children: children.slice(index + 1, end),
    });
    index = end;
  }
  return result;
}

/** 邮箱图标后的链接若被转义或重复套用，只显示一次同一个邮箱地址。 */
function normalizeEmailContact(children: MdNode[]) {
  const first = children[0];
  const prefix = first?.type === "text" && /^icon:email[ \t]+/i.exec(first.value ?? "")?.[0];
  if (!prefix) return children;

  const link = children.find((child) => child.type === "link");
  const href = link?.url;
  const address = href && /^mailto:([^\s?@]+@[^\s?@]+)$/i.exec(href)?.[1];
  if (!link || !address) return children;

  // 只识别邮箱图标后独占一段的冗余写法，正常链接、代码和自定义链接文字照常渲染。
  const text = children.map((child) => {
    if (child.type === "text") return child.value ?? "";
    if (child.type !== "link" || child.url !== href || child.children?.length !== 1 || child.children[0].type !== "text") return null;
    return child.children[0].value ?? "";
  });
  if (text.includes(null) || text.join("").trimEnd() !== `${prefix}[${address}](${href})`) return children;
  return [{ ...first, value: prefix }, { ...link, children: [{ type: "text", value: address }] }];
}

/** 在转义原始 HTML 前还原编号、局部文字样式和其他简历专用写法。 */
function inlineExtras() {
  return (tree: MdNode, file: { value: unknown }) => {
    const source = String(file.value);
    /** 浏览器默认不为段末最后一个 br 生成新行，只在渲染时补一个零宽字符。 */
    function keepTrailingBreak(node: MdNode) {
      const tail = node.children?.at(-1);
      if (tail?.type === "break") {
        node.children?.push({ type: "text", value: "\u200b" });
      } else if (tail?.children) {
        keepTrailingBreak(tail);
      }
    }

    /** 逐层处理可渲染文本，并跳过代码节点。 */
    function walk(node: MdNode) {
      if (!node.children) return;
      if (node.type === "list" && node.ordered) {
        const paragraph = node.children[0]?.children?.[0];
        const [open, close, ...rest] = paragraph?.children ?? [];
        const value = open?.type === "html" && close?.type === "html" && close.value === "</span>"
          ? resumeListHint.exec(open.value ?? "")?.[1] : undefined;
        const numbering = resumeNumbering.find((option) => option.value === value);
        if (numbering && paragraph) {
          paragraph.children = rest;
          node.data = { ...node.data, hProperties: { ...node.data?.hProperties, type: numbering.value, style: `list-style-type: ${numbering.style}` } };
        }
      }
      const children = node.type === "paragraph" ? normalizeEmailContact(node.children) : node.children;
      node.children = groupInlineFormats(children, source).flatMap((child) => {
        if (child.type === "html") {
          // 页眉边界用于原稿分组，不出现在纸张或导出中。
          if (node.type === "root" && child.value?.trim() === resumeHeaderMarker) return [];
          const count = countMarkdownHardBreaks(child.value ?? "");
          if (!count) {
            const raw = child.value ?? "";
            // 不成对的行内标签保留原稿，块级片段和独立媒体正常渲染。
            if (/^<\/?[a-z]+(?:\s[^>]*)?>$/i.test(raw) && node.type !== "root"
              && resumeInlineHtmlTags.has(/^<\/?([a-z]+)/i.exec(raw)?.[1].toLowerCase() ?? "")
              && !/^<img\b/i.test(raw)) return [];
            return readResumeHtml(raw).map(paperHtmlNode);
          }
          // 由 Markdown 树生成普通 br 元素，不启用原始 HTML 渲染。
          const breaks = Array.from({ length: count }, () => ({ type: "break" }));
          if (node.type === "root" || node.type === "blockquote" || node.type === "listItem") {
            const paragraph = { type: "paragraph", children: breaks };
            keepTrailingBreak(paragraph);
            return [paragraph];
          }
          return breaks;
        }
        if (child.type !== "text") {
          if (child.type !== "code" && child.type !== "inlineCode" && !child.data?.resumeHtml) walk(child);
          return [child];
        }
        const value = child.value || "";
        const re = /(==([^=\n]+)==|\+\+([^+\n]+)\+\+|icon:([a-z0-9_-]+)(?:\{(#[\da-f]{6})\})?)/gi;
        const nodes: MdNode[] = [];
        let last = 0;
        for (const m of value.matchAll(re)) {
          if (m.index! > last)
            nodes.push({ type: "text", value: value.slice(last, m.index) });
          // 与可视化编辑器共用短码名称，未知短码保持原文。
          const icon = m[4]?.toLowerCase();
          if (icon && isResumeIconName(icon)) {
            nodes.push({
              type: "emphasis",
              data: {
                hName: "span",
                hProperties: { "data-resume-icon": icon, ...(m[5] ? { style: `--resume-icon-color: ${m[5]}` } : {}) },
              },
            });
          } else if (icon) {
            nodes.push({ type: "text", value: m[0] });
          } else {
            nodes.push({
              type: "emphasis",
              data: { hName: m[2] ? "mark" : "u" },
              children: [{ type: "text", value: m[2] || m[3] || m[0] }],
            });
          }
          last = m.index! + m[0].length;
        }
        if (last < value.length)
          nodes.push({ type: "text", value: value.slice(last) });
        return nodes;
      });
      if (node.type === "paragraph" || node.type === "heading" || node.type === "tableCell") {
        keepTrailingBreak(node);
      }
    }
    walk(tree);
  };
}

/** 在 Markdown 树上给正文节点附加对齐样式，保留标题、链接及其他行内格式。 */
function alignMarkdownBlocks() {
  /** 围栏必须独占段落，代码块和普通行内文本不参与匹配。 */
  function marker(node: MdNode) {
    const child = node.children?.[0];
    return node.type === "paragraph" && node.children?.length === 1 && child?.type === "text"
      ? child.value ?? ""
      : "";
  }
  return function walk(node: MdNode) {
    const children = node.children;
    if (!children) return;
    const result: MdNode[] = [];
    let start = -1;
    let align: string | undefined;
    for (const child of children) {
      const text = marker(child);
      const opening = markdownAlignmentOpening.exec(text);
      if (opening) {
        start = result.length;
        align = opening[1];
      } else if (align && markdownAlignmentClosing.test(text) && start < result.length - 1) {
        // 属性值来自固定白名单，任意 HTML 仍沿用原来的转义行为。
        for (let position = start + 1; position < result.length; position++) {
          const block = result[position];
          if (block.type === "paragraph" || block.type === "heading") {
            block.data = {
              ...block.data,
              hProperties: { ...block.data?.hProperties, style: `text-align: ${align}` },
            };
          }
        }
        result.splice(start, 1);
        align = undefined;
        continue;
      }
      walk(child);
      result.push(child);
    }
    node.children = result;
  };
}

/** 仅允许图片节点使用内嵌位图，其他链接继续走默认的协议过滤。 */
const resumeUrlTransform: UrlTransform = (url, key, node) =>
  node.tagName === "img" && key === "src" && isResumeImageDataUrl(url)
    ? url
    : defaultUrlTransform(url);

/** 在完整对齐块的边界分节，避免二级标题把围栏与正文拆开。 */
function splitPaperSections(text: string) {
  const alignedBlocks = Array.from(text.matchAll(new RegExp(markdownAlignmentBlock, "gm")));
  const parts: { text: string; start: number }[] = [];
  let start = 0;
  for (const section of getResumeSections(text)) {
    if (section.level !== 2 || section.start <= start) continue;
    if (alignedBlocks.some((block) => block.index < section.start && section.start < block.index + block[0].length)) continue;
    parts.push({ text: text.slice(start, section.start), start });
    start = section.start;
  }
  parts.push({ text: text.slice(start), start });
  return parts;
}

/** 转换已校验的正文围栏。单元格内只解析内容，避免手写围栏产生嵌套网格。 */
function resumeContentBlocks({ inParallel }: { inParallel: boolean }) {
  return (root: MdNode) => {
    /** 正文和列表中的内容块沿用同一套纸面规则。 */
    function visit(node: MdNode) {
      if (node.type === "code" && node.lang === resumeTableLanguage && node.value && readResumeTable(node.value)) {
        node.data = { ...node.data, hName: "div", hProperties: { "data-resume-rich-table": node.value } };
        return;
      }
      if (node.type === "code" && node.lang === skillProgressLanguage && !node.meta && node.value && readSkillProgress(node.value)) {
        node.type = "resumeSkillProgress";
        node.data = { hName: "div", hProperties: { "data-resume-skill-progress": node.value } };
        return;
      }
      if (!inParallel && node.type === "code" && node.lang === parallelLayoutLanguage && !node.meta
        && node.value && readParallelLayout(node.value)) {
        node.type = "resumeParallelLayout";
        node.data = { hName: "div", hProperties: { "data-resume-parallel": node.value } };
        return;
      }
      node.children?.forEach(visit);
    }
    visit(root);
  };
}

/** 预览和导出共享安全的表格结构，单元格正文继续使用 Markdown 渲染。 */
function ResumeRichTable({ source, interactive, sourceRange }: { source: string; interactive: boolean; sourceRange?: PaperSourceAttributes }) {
  const rows = readResumeTable(source);
  if (!rows) return null;
  const widths = rows[0].flatMap((cell) => cell.colwidth ?? Array<number>(cell.colspan ?? 1).fill(0));
  const total = widths.reduce((sum, width) => sum + width, 0);
  const hasWidths = total > 0;
  const columnTotal = total + widths.filter((width) => !width).length * (total / widths.filter(Boolean).length);
  return (
    <table {...sourceRange}>
      {hasWidths && <colgroup>{widths.map((width, index) => (
        <col key={index} style={width ? { width: `${width / columnTotal * 100}%` } : undefined} />
      ))}</colgroup>}
      <tbody>{rows.map((row, y) => (
        <tr key={y}>{row.map((cell, x) => {
          const Tag = cell.header ? "th" : "td";
          return (
            <Tag key={x} colSpan={cell.colspan} rowSpan={cell.rowspan} style={{
              textAlign: cell.align,
              verticalAlign: cell.verticalAlign,
              backgroundColor: cell.background,
            }}>
              <Markdown text={cell.markdown} interactive={interactive} trackSource={false} />
            </Tag>
          );
        })}</tr>
      ))}</tbody>
    </table>
  );
}

/** 设计态为栏内块添加拖动边界，同时保留整栏的 Markdown 引用上下文。 */
function wrapLayoutItems(items: ReturnType<typeof getLayoutItems>) {
  return () => (root: MdNode) => {
    let index = 0;
    let lastIndex = -1;
    const children: MdNode[] = [];
    for (const child of root.children ?? []) {
      const offset = child.position?.start.offset;
      if (offset !== undefined) {
        while (items[index] && items[index].end <= offset) index++;
      }
      if (offset === undefined || !items[index] || offset < items[index].start || child.type === "definition") {
        children.push(child);
        lastIndex = -1;
      } else if (lastIndex === index) {
        children.at(-1)?.children?.push(child);
      } else {
        children.push({
          type: "layoutItem",
          data: { hName: "div", hProperties: { "data-resume-layout-item": String(index) } },
          children: [child],
        });
        lastIndex = index;
      }
    }
    root.children = children;
  };
}

/** 为常见联系方式提供简短、明确的把手名称，其余内容使用首行。 */
function layoutItemLabel(text: string) {
  const heading = /^(?:[ \t]*::: align=[^\n]+\n\s*\n)?[ \t]*#{1,6}[ \t]+([^\r\n]+)/.exec(text)?.[1];
  if (heading) return heading.trim();
  const icon = /^\s*icon:(email|phone|location|github)\b/i.exec(text)?.[1].toLowerCase();
  const labels: Record<string, string> = { email: "邮箱", phone: "电话", location: "地点", github: "GitHub" };
  return (icon && labels[icon]) || text.trim().split(/\r?\n/, 1)[0].slice(0, 48);
}

/** 双栏有自己的默认比例；各组双栏和左右布局分别按实例保存调整值。 */
type PaperLayoutOptions = {
  fallbackDoubleLeft?: number;
  columnWidths?: Record<string, number>;
  onColumnWidthChange?: (key: string, left: number) => void;
};

/** 标识独立双栏中的一侧，原稿偏移与编辑器共用。 */
type PaperColumnDrag = { group: number; side: "left" | "right"; insideChapter?: boolean };

/** 判断这组独立双栏是否承载完整章节，以复用纸面的整章操作和栏宽。 */
function hasColumnChapters(block: ReturnType<typeof findColumnBlocks>[number]) {
  return block.kind === "two" && [block.left, block.right].some(({ text }) =>
    getResumeSections(text).some((section) => section.level === 2));
}

/** Markdown 设计态的块偏移随局部段落、双栏和页眉一起传递。 */
type PaperMarkdownLayout = PaperColumnDrag & { start: number; header?: number; top?: boolean; kind?: "column-item" };

/** 只有编辑器纸面需要记录原稿位置。 */
const PaperSourceContext = createContext(false);

type PaperHtmlElement = NonNullable<ExtraProps["node"]>;
type PaperHtmlChild = PaperHtmlElement["children"][number] | { type: "doctype" };

/** 为直接渲染的内容块记录范围，跨过仅负责拖放的包装层。 */
function markPaperSource(start: number) {
  return (root: { children: PaperHtmlChild[] }) => {
    /** 顶层块用于正文定位，列表和引用中的表格另记范围以便绑定单元格。 */
    function markChildren(children: PaperHtmlChild[], nested = false) {
      for (const node of children) {
        if (node.type !== "element") continue;
        if (node.properties["data-resume-layout-item"] !== undefined) markChildren(node.children, nested);
        else {
          if (!nested || node.tagName === "table") Object.assign(node.properties, paperSourceAttributes(node, start));
          markChildren(node.children, true);
        }
      }
    }
    markChildren(root.children);
  };
}

const PaperMarkdownContext = createContext<{
  text: string;
  start: number;
  interactive: boolean;
  trackSource: boolean;
  layout?: PaperMarkdownLayout;
  freeHeader: boolean;
  items?: ReturnType<typeof getLayoutItems>;
} | null>(null);

/** 还原纸面布局节点，并给页眉单项分别挂载原稿拖放与自由移动控件。 */
function PaperMarkdownDiv({ node, children }: ComponentProps<"div"> & ExtraProps) {
  const context = useContext(PaperMarkdownContext);
  const resizeParallel = useContext(PaperParallelResizeContext);
  if (!context) return <div>{children}</div>;
  const { text, start, interactive, trackSource, layout, freeHeader, items } = context;
  const sourceRange = trackSource && node?.properties["data-paper-source-start"] !== undefined
    ? paperSourceAttributes(node, start) : undefined;
  const index = node?.properties?.["data-resume-layout-item"];
  const item = typeof index === "string" && items ? items[Number(index)] : undefined;
  if (item) {
    // 二级和三级标题由整章或子章节把手负责，其余正文仍可单独拖动。
    if (layout?.insideChapter && /^(?:[ \t]*::: align=[^\n]+\n\s*\n)?[ \t]*#{2,3}[ \t]/.test(item.text)) return <>{children}</>;
    const content = layout ? (
      <PaperDragBlock item={{ ...layout, kind: layout.kind ?? "row-item", start: layout.start + item.start }} label={layoutItemLabel(item.text)}>
        {children}
      </PaperDragBlock>
    ) : children;
    return freeHeader ? <PaperFreeSection start={start + item.start} title={layoutItemLabel(item.text)}>
      {content}
    </PaperFreeSection> : <>{content}</>;
  }
  const parallelSource = node?.properties?.["data-resume-parallel"];
  const parallel = typeof parallelSource === "string" ? readParallelLayout(parallelSource) : undefined;
  if (parallel && typeof parallelSource === "string") {
    // 保留半空并排的列位，整组为空时不在纸面占行。
    if (!parallel.items.some((item) => item.trim())) return null;
    const from = node?.position?.start.offset;
    const to = node?.position?.end.offset;
    const offset = from === undefined ? undefined : start + from;
    const onResize = resizeParallel && from !== undefined && to !== undefined && offset !== undefined
      ? (change: Pick<PaperParallelResize, "count" | "sizes" | "index">) =>
        resizeParallel({ ...change, start: offset, fence: text.slice(from, to), body: parallelSource })
      : undefined;
    return (
      <PaperParallelGrid layout={parallel} start={offset} onResize={onResize} sourceRange={sourceRange}>
        {parallel.items.map((item, index) => (
          <div key={index} className="resume-parallel-cell">
            <Markdown text={item} interactive={interactive} inParallel trackSource={false} />
          </div>
        ))}
      </PaperParallelGrid>
    );
  }
  const skillSource = node?.properties?.["data-resume-skill-progress"];
  const skill = typeof skillSource === "string" ? readSkillProgress(skillSource) : undefined;
  if (skill) return <ResumeSkillProgress skill={skill} sourceRange={sourceRange}
    label={skill.labelMarkdown ? <Markdown text={skill.labelMarkdown} interactive={interactive} trackSource={false} /> : undefined}
    level={skill.levelMarkdown ? <Markdown text={skill.levelMarkdown} interactive={interactive} trackSource={false} /> : undefined} />;
  const source = node?.properties?.["data-resume-rich-table"];
  return typeof source === "string"
    ? <ResumeRichTable source={source} interactive={interactive}
        sourceRange={trackSource ? paperSourceAttributes(node, start) : undefined} />
    : <div {...sourceRange}>{children}</div>;
}

/** 渲染简历 Markdown，通过源码偏移绑定局部拖放或页眉自由布局，保留整栏的引用上下文。 */
function Markdown({
  text,
  interactive = true,
  start = 0,
  layoutOptions,
  layout,
  freeHeader = false,
  inParallel = false,
  trackSource: trackSourceOverride,
}: {
  text: string;
  inParallel?: boolean;
  interactive?: boolean;
  start?: number;
  layoutOptions?: PaperLayoutOptions;
  layout?: PaperMarkdownLayout;
  freeHeader?: boolean;
  /** JSON 围栏内的独立 Markdown 使用外层围栏的位置。 */
  trackSource?: boolean;
}) {
  const design = useContext(PaperDesignContext);
  const freeLayout = useContext(PaperFreeSectionContext);
  const trackSource = useContext(PaperSourceContext) && trackSourceOverride !== false;
  // ReactMarkdown 不解析项目自定义围栏；先在源码层拆分，并保留代码块中的同名文本。
  const columnBlocks = inParallel ? [] : findColumnBlocks(text);
  if (columnBlocks.length) {
    const parts: ReactNode[] = [];
    let last = 0;
    /** 保留双栏外 Markdown 的绝对位置，纸面单项拖动仍写回正确的源码。 */
    function renderText(end: number) {
      return <Markdown key={last} text={text.slice(last, end)} interactive={interactive}
        start={start + last} layoutOptions={layoutOptions} freeHeader={freeHeader}
        layout={layout && { ...layout, start: layout.start + last }} />;
    }
    for (const block of columnBlocks) {
      if (block.start > last) parts.push(renderText(block.start));
      const group = start + block.start;
      const chapters = hasColumnChapters(block);
      const widthKey = getColumnWidthKey("columns", group);
      const left = readColumnLeft(layoutOptions?.columnWidths, widthKey, layoutOptions?.fallbackDoubleLeft ?? 50);
      const frame = design ? { "data-paper-drop": "column-frame", "data-drop-group": group, "data-drop-start": group } : {};
      parts.push(block.kind === "flow" ? (
        <div className="resume-flow-columns" key={`columns-${block.start}`} {...frame}>
          <PaperContent markdown={block.content.text} start={start + block.content.start} interactive={interactive} embedded {...layoutOptions} />
        </div>
      ) : (
        <div className="resume-two-column"
          style={{ "--resume-left-ratio": left / 100 } as CSSProperties} key={`columns-${block.start}`} {...frame}>
          {(["left", "right"] as const).map((side) => {
            return <PaperColumnLane key={side} group={group} side={side} chapters={chapters}>
              <PaperContent markdown={block[side].text} start={start + block[side].start}
                interactive={interactive} embedded columnDrag={{ group, side }} {...layoutOptions} />
            </PaperColumnLane>;
          })}
          {layoutOptions?.onColumnWidthChange &&
            <PaperColumnResizer left={left} onChange={(value) => layoutOptions.onColumnWidthChange?.(widthKey, value)} />}
        </div>
      ));
      last = block.end;
    }
    if (last < text.length) parts.push(renderText(text.length));
    return <>{parts}</>;
  }
  const items = (layout || (freeHeader && freeLayout)) && getLayoutItems(text);
  return (
    <PaperMarkdownContext.Provider value={{ text, start, interactive, trackSource, layout, freeHeader, items: items || undefined }}>
      <ReactMarkdown
        urlTransform={resumeUrlTransform}
        remarkPlugins={[remarkGfm, alignMarkdownBlocks, inlineExtras, [resumeContentBlocks, { inParallel }] as const, ...(items ? [wrapLayoutItems(items)] : [])]}
        rehypePlugins={trackSource ? [[markPaperSource, start]] : undefined}
        components={{
          div: PaperMarkdownDiv,
          span: ({ node, children, style }) => {
            const name = String(node?.properties?.["data-resume-icon"] || "");
            return name ? (
              <span className="resume-icon-inline">
                <ResumeIcon name={name} size={14} style={{ color: (node?.properties?.style as string | undefined)?.match(/--resume-icon-color:\s*(#[\da-f]{6})/i)?.[1] }} />
              </span>
            ) : (
              <span style={style}>{children}</span>
            );
          },
          a: ({ children, href, title }) =>
            interactive ? (
              <a href={href} title={title} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>
                {children}
              </a>
            ) : (
              <span className="resume-link" style={{ color: "inherit" }}>{children}</span>
            ),
          // 使用稳定的图片组件，等待浏览器读取侧转图片的自然宽高。
          img: PaperBodyImage,
        }}
      >
        {text}
      </ReactMarkdown>
    </PaperMarkdownContext.Provider>
  );
}

/** Markdown 图片可含原始标题，布局元数据由纸面图片组件解析。 */
function PaperBodyImage({ src, alt, title }: ComponentProps<"img">) {
  return typeof src === "string" && src
    ? <ResumeBodyImage key={src} src={src} alt={alt} title={title} />
    : null;
}
/** 渲染正文和局部双栏，页眉通栏按单项移动，成对的左右布局整组移动。 */
function PaperContent({ markdown, interactive, start = 0, header = false, preface = false, embedded = false, fallbackDoubleLeft = 50, columnWidths, onColumnWidthChange, columnDrag, withinChapter = false }: {
  markdown: string;
  interactive: boolean;
  start?: number;
  header?: boolean;
  preface?: boolean;
  embedded?: boolean;
  columnDrag?: PaperColumnDrag;
  withinChapter?: boolean;
} & PaperLayoutOptions) {
  const design = useContext(PaperDesignContext);
  const freeLayout = useContext(PaperFreeSectionContext);
  const layoutOptions = { fallbackDoubleLeft, columnWidths, onColumnWidthChange };
  // 双栏里的章节沿用原来的栏位样式，也可以按整章自由移动。
  const chapters = embedded && !withinChapter && (freeLayout || (design && columnDrag))
    ? getResumeSections(markdown).filter((section) => section.level === 2) : [];
  if (chapters.length) {
    const insideChapter = columnDrag && { ...columnDrag, insideChapter: true };
    const chapterNodes = chapters.map((chapter) => {
      const content = markdown.slice(chapter.start, chapter.end);
      const entries = design && columnDrag ? getResumeSubsections(content) : [];
      const chapterStart = start + chapter.start;
      const body = <>
        <PaperContent markdown={content.slice(0, entries[0]?.start ?? content.length)} start={chapterStart}
          interactive={interactive} embedded withinChapter columnDrag={insideChapter} {...layoutOptions} />
        {columnDrag && entries.map((entry) => (
          <PaperDragBlock key={entry.start} item={{ ...columnDrag, kind: "subsection", start: chapterStart + entry.start }} label={entry.title}>
            <PaperContent markdown={content.slice(entry.start, entry.end)} start={chapterStart + entry.start}
              interactive={interactive} embedded withinChapter columnDrag={insideChapter} {...layoutOptions} />
          </PaperDragBlock>
        ))}
      </>;
      return (
        <PaperFreeSection key={chapter.start} start={chapterStart} title={chapter.title}>
          {columnDrag ? <PaperDragBlock item={{ ...columnDrag, kind: "column-section", start: chapterStart }} label={chapter.title}>
            {body}
          </PaperDragBlock> : body}
        </PaperFreeSection>
      );
    });
    return <>
      <PaperContent markdown={markdown.slice(0, chapters[0].start)} start={start} interactive={interactive}
        embedded columnDrag={insideChapter} {...layoutOptions} />
      {chapterNodes}
    </>;
  }
  const parts = splitLayout(markdown);
  const headerLayout = header && design ? getResumeHeaderLayout(markdown, parts) : undefined;
  const freeHeader = header || preface;
  const rendered = parts.map((part, i) => {
    if (headerLayout && part.kind === "markdown" && part.start < headerLayout.topEnd) return null;
    if (i > 0 && part.kind === "right" && parts[i - 1].kind === "left")
      return null;
    const next = parts[i + 1];
    if (part.kind === "left" && next?.kind === "right") {
      const group = start + part.contentStart;
      const rightStart = start + next.contentStart;
      const header = headerLayout?.pair?.left === part ? start : undefined;
      const widthKey = getColumnWidthKey("row", group);
      // 旧稿继续显示原比例；双栏首次调宽后，左右布局改读单独保存的回退值。
      const layoutLeft = readColumnLeft(columnWidths, layoutRowFallbackKey, fallbackDoubleLeft);
      const left = readColumnLeft(columnWidths, widthKey, layoutLeft);
      const rowStart = start + part.start;
      // 左右两侧共用一个自由布局框，拖动时沿用跟手的内容宽度。
      const row = (
        <PaperDragBlock
          item={{ kind: "layout-group", group, side: columnDrag?.side ?? "left", start: rowStart }}
          label="整组左右布局"
          className={embedded ? "resume-row resume-resizable-columns resume-embedded-row" : "resume-row resume-resizable-columns"}
          style={{ "--resume-left-ratio": left / 100 } as CSSProperties}
        >
          <PaperDragBlock item={{ kind: "row", group, side: "left", start: group, header }} label="局部左栏内容">
            <Markdown text={part.content} start={group} interactive={interactive} layoutOptions={layoutOptions} layout={design ? { group, side: "left", start: group, header } : undefined} />
          </PaperDragBlock>
          <PaperDragBlock item={{ kind: "row", group, side: "right", start: rightStart, header }} label="局部右栏内容">
            <Markdown text={next.content} start={rightStart} interactive={interactive} layoutOptions={layoutOptions} layout={design ? { group, side: "right", start: rightStart, header } : undefined} />
          </PaperDragBlock>
          {onColumnWidthChange && (
            <PaperColumnResizer
              left={left}
              label="左右布局比例"
              onChange={(value) => onColumnWidthChange(widthKey, value)}
            />
          )}
        </PaperDragBlock>
      );
      return freeHeader ? (
        <PaperFreeSection key={i} start={rowStart} title="整组左右布局">{row}</PaperFreeSection>
      ) : <Fragment key={i}>{row}</Fragment>;
    }
    if (part.kind !== "markdown")
      return (
        <div className={`resume-${part.kind}`} key={i}>
          <Markdown text={part.content} start={start + part.contentStart} interactive={interactive} layoutOptions={layoutOptions} />
        </div>
      );
    // 双栏正文已由外层容器负责流排，不额外包一层分节元素。
    if (embedded) return <Markdown key={i} text={part.content} start={start + part.start} interactive={interactive} layoutOptions={layoutOptions}
      layout={design && columnDrag ? { ...columnDrag, kind: "column-item", start: start + part.start } : undefined} />;
    return (
      <Fragment key={i}>
        {splitPaperSections(part.content).map(({ text, start: offset }, n) => (
          <section className="resume-section" key={n}>
            <Markdown text={text} start={start + part.start + offset} interactive={interactive} layoutOptions={layoutOptions} freeHeader={freeHeader} />
          </section>
        ))}
      </Fragment>
    );
  });
  if (!headerLayout) return rendered;
  const hasTop = getLayoutItems(headerLayout.top).length > 0;
  return (
    <div data-paper-header>
      <PaperHeaderLane header={start} top virtual={!hasTop}>
        {hasTop && (
          <section className="resume-section">
            <Markdown text={headerLayout.top} start={start} interactive={interactive} layoutOptions={layoutOptions} freeHeader layout={{ group: start, header: start, start, side: "left", top: true }} />
          </section>
        )}
      </PaperHeaderLane>
      {!headerLayout.pair && (
        <div className="resume-header-drop-columns">
          <PaperHeaderLane header={start} side="left" virtual />
          <PaperHeaderLane header={start} side="right" virtual />
        </div>
      )}
      {rendered}
    </div>
  );
}

/** 各页先排页眉，再按左右栏流动。设计态提供章节把手和栏宽分隔条。 */
/** 整页侧栏容纳技能、教育和补充资料，项目和经历留在主栏。 */
const sidebarSectionTitle = /^(?:(?:专业|个人|技术|核心)?技能|教育|证书|资格|语言|兴趣|联系方式|基本信息|(?:technical )?skills\b|education\b|certifications?\b|languages?\b|interests?\b|contact\b)/i;

/** 渲染显式栏位或模板侧栏，两种方式都保留原稿的章节范围供编辑器定位。 */
function PaperColumns({ markdown, sections, interactive, left, design, styled, templateSidebar, columnWidths, onColumnWidthChange }: {
  markdown: string;
  sections: ReturnType<typeof getResumeSections>;
  interactive: boolean;
  left: number;
  design: boolean;
  styled?: boolean;
  templateSidebar?: Appearance["templateSidebar"];
  columnWidths?: Record<string, number>;
  onColumnWidthChange?: (key: string, left: number) => void;
}) {
  const groups = new Map<number, typeof sections>();
  for (const section of sections) {
    const group = groups.get(section.group) ?? [];
    group.push(section);
    groups.set(section.group, group);
  }
  return (
    <>
      <PaperContent
        markdown={markdown.slice(0, sections[0].start)}
        preface
        interactive={interactive}
        fallbackDoubleLeft={left}
        columnWidths={columnWidths}
        onColumnWidthChange={onColumnWidthChange}
      />
      {[...groups].map(([groupId, group]) => {
        const header = group[0].level === 1 ? group[0] : undefined;
        const body = header ? group.slice(1) : group;
        const hasRight = body.some((section) => section.sidebar);
        const widthKey = getColumnWidthKey("section", groupId);
        const sectionLeft = readColumnLeft(columnWidths, widthKey, left);
        /** 保留原稿偏移，设计态把三级标题及其正文包装成独立的可拖动块。 */
        function renderSection(section: (typeof sections)[number], side: "left" | "right" = "left") {
          const heading = markdown.slice(section.start, section.headingEnd);
          const text = section.sidebar
            ? heading.trimEnd().slice(0, -sidebarHeadingMarker.length).padEnd(heading.length)
            : heading;
          const content = text + markdown.slice(section.headingEnd, section.end);
          /** 固定内置纸样的页眉边界，跟随其后的双栏仍由正文负责。 */
          function wrapHeader(children: ReactNode) {
            return styled && section.level === 1 ? <header className="resume-page-header">{children}</header> : children;
          }
          const firstColumns = section.level === 1 ? findColumnBlocks(content)[0] : undefined;
          if (firstColumns) {
            // 顶级章节换栏后双栏紧跟页眉，仍以正文身份渲染并保留独立落点。
            const offset = firstColumns.start;
            return <>
              {wrapHeader(<PaperContent markdown={content.slice(0, offset)} start={section.start} interactive={interactive}
                header fallbackDoubleLeft={left} columnWidths={columnWidths} onColumnWidthChange={onColumnWidthChange} />)}
              <PaperContent markdown={content.slice(offset)} start={section.start + offset} interactive={interactive}
                fallbackDoubleLeft={left} columnWidths={columnWidths} onColumnWidthChange={onColumnWidthChange} />
            </>;
          }
          const entries = (design || styled) && section.level === 2 ? getResumeSubsections(content) : [];
          if (!entries.length)
            return wrapHeader(
              <PaperContent
                start={section.start}
                markdown={content}
                interactive={interactive}
                header={section.level === 1}
                fallbackDoubleLeft={left}
                columnWidths={columnWidths}
                onColumnWidthChange={onColumnWidthChange}
              />
            );

          return (
            <>
              <PaperContent
                start={section.start}
                markdown={content.slice(0, entries[0].start)}
                interactive={interactive}
                fallbackDoubleLeft={left}
                columnWidths={columnWidths}
                onColumnWidthChange={onColumnWidthChange}
              />
              {entries.map((entry) => (
                <PaperDragBlock key={entry.start} className={styled ? "resume-page-entry" : undefined} item={{ kind: "subsection", group: groupId, side, start: section.start + entry.start }} label={entry.title}>
                  <PaperContent
                    start={section.start + entry.start}
                    markdown={content.slice(entry.start, entry.end)}
                    interactive={interactive}
                    fallbackDoubleLeft={left}
                    columnWidths={columnWidths}
                    onColumnWidthChange={onColumnWidthChange}
                  />
                </PaperDragBlock>
              ))}
            </>
          );
        }
        /** 纸面把手移动标题及其正文，局部双栏把手独立处理行内布局。 */
        function renderColumn(chapters: typeof sections, side: "left" | "right") {
          return chapters.map((section) => (
            <PaperFreeSection key={section.start} start={section.start} title={section.title}>
              <PaperDragBlock className={styled ? "resume-page-chapter" : undefined} item={{ kind: "section", group: groupId, side, start: section.start }} label={section.title}>
                {renderSection(section, side)}
              </PaperDragBlock>
            </PaperFreeSection>
          ));
        }
        if (templateSidebar && body.length) {
          const sidebar = body.filter(({ title }) => sidebarSectionTitle.test(title));
          const main = body.filter((section) => !sidebar.includes(section));
          /** 自动分栏只影响纸面，各章节仍使用原稿中的逻辑栏位和拖动锚点。 */
          function renderTemplateLane(side: "left" | "right") {
            const narrow = side === templateSidebar;
            return <div data-column={side}>
              {!narrow && header && renderSection(header)}
              {renderColumn(narrow ? sidebar : main, "left")}
            </div>;
          }
          return (
            <div key={groupId} className="resume-two-column" data-template-sidebar={templateSidebar}>
              {renderTemplateLane("left")}
              {renderTemplateLane("right")}
            </div>
          );
        }
        return (
          <Fragment key={groupId}>
            {header && renderSection(header)}
            {body.length > 0 && (
              <div
                className={hasRight ? "resume-section-columns" : "resume-section-flow"}
                // 单栏组也需要该比例，供拖动时出现的虚拟右栏读取。
                style={{ "--resume-left-ratio": sectionLeft / 100 } as CSSProperties}
              >
                <PaperDropColumn group={groupId} side="left">{renderColumn(body.filter((section) => !section.sidebar), "left")}</PaperDropColumn>
                <PaperDropColumn group={groupId} side="right" virtual={!hasRight}>{renderColumn(body.filter((section) => section.sidebar), "right")}</PaperDropColumn>
                {hasRight && onColumnWidthChange && (
                  <PaperColumnResizer
                    left={sectionLeft}
                    onChange={(value) => onColumnWidthChange(widthKey, value)}
                  />
                )}
              </div>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

/** 为模板、编辑器、分享和导出提供同一份真实纸张布局。 */
export function ResumePaper({
  markdown,
  appearance = defaultAppearance,
  compact = false,
  id,
  fitScale = 1,
  onPhotoPositionChange,
  onPhotoScaleChange,
  onPhotoLockChange,
  decorationActions,
  onPhotoTransformChange,
  onPhotoEdit,
  onColumnWidthChange,
  onParallelResize,
  onDesignDrop,
  onSectionPositionChange,
  trackSource = false,
}: {
  markdown: string;
  appearance?: Appearance;
  compact?: boolean;
  id?: string;
  fitScale?: number;
  onPhotoPositionChange?: (position: PhotoPosition) => void;
  onPhotoScaleChange?: (
    scale: number,
    position: PhotoPosition,
    scaleY: number,
  ) => void;
  /** 编辑预览可移动装饰图，分享和导出只绘制图片。 */
  decorationActions?: PaperDecorationActions;
  /** 编辑态写回证件照的位置固定状态。 */
  onPhotoLockChange?: (locked: boolean) => void;
  /** 编辑态才提供写入证件照方向的入口。 */
  onPhotoTransformChange?: (transform: ImageTransform) => void;
  onPhotoEdit?: () => void;
  /** 编辑态按布局实例保存独立的左栏比例。 */
  onColumnWidthChange?: (key: string, left: number) => void;
  /** 可写纸面使用原稿中的并排围栏保存列宽。 */
  onParallelResize?: (change: PaperParallelResize) => void;
  /** 正文可编辑时接收纸面落点，偏移以当前 Markdown 为准。 */
  onDesignDrop?: (source: PaperDrop, target: PaperDrop) => void;
  /** 启用纸面的自由布局手柄，将坐标写入外观或恢复内容块的流式布局。 */
  onSectionPositionChange?: (key: string, value: SectionPosition | null) => void;
  /** 为编辑器预览提供每个内容块的 Markdown 范围。 */
  trackSource?: boolean;
}) {
  const instance = useId().replace(/[^a-z0-9_-]/gi, "-");
  const paperElement = useRef<HTMLElement>(null);
  const placedSections = appearance.sectionPositions;
  const hasPlacedSections = Boolean(placedSections && Object.keys(placedSections).length);
  const freeEditing = Boolean(onSectionPositionChange);
  const freeLayout = hasPlacedSections || freeEditing;
  const placementKeys = useMemo(() => freeLayout ? getSectionPlacementKeys(markdown) : new Map<number, string>(), [freeLayout, markdown]);
  useLayoutEffect(() => {
    const element = paperElement.current;
    if (!element || (!hasPlacedSections && !freeEditing)) return;
    /** 先对齐保存的坐标，再让底层章节的把手避开上层玻璃框。 */
    const place = () => {
      if (hasPlacedSections) positionFreeSections(element);
      if (freeEditing) maskCoveredFreeSectionHandles(element);
    };
    place();
    const stopSelection = freeEditing ? bindFreeSectionSelection(element, element) : undefined;
    const observer = new ResizeObserver(place);
    observer.observe(element);
    for (const lane of element.querySelectorAll(".resume-two-column, .resume-section-columns")) observer.observe(lane);
    // 静态样张也可能在字体或图片加载后换行，观察实际占位以同步避让。
    const observed = freeEditing ? "[data-section-position]" : "[data-avoid-overlap]";
    for (const section of element.querySelectorAll(observed)) observer.observe(section);
    if (element.querySelector("[data-avoid-overlap]")) {
      for (const header of element.querySelectorAll(".resume-section:has(h1), .resume-photo")) observer.observe(header);
    }
    element.addEventListener("load", place, true);
    document.fonts.addEventListener("loadingdone", place);
    return () => {
      stopSelection?.();
      if (!element.hasAttribute("data-free-section-editing")) {
        element.querySelector("[data-free-section-front]")?.removeAttribute("data-free-section-front");
      }
      observer.disconnect();
      element.removeEventListener("load", place, true);
      document.fonts.removeEventListener("loadingdone", place);
    };
  }, [appearance, markdown, hasPlacedSections, fitScale, freeEditing]);
  const sections = getResumeSections(markdown);
  const hasSidebar = sections.some((section) => section.sidebar);
  // 内置纸样在所有渲染模式下都需要稳定的章节和页眉边界。
  const variant = appearance.paperVariant;
  // 有实际双栏时直接使用原稿栏位，旧版纸张自动分栏不再套在外层。
  const columnBlocks = findColumnBlocks(markdown);
  const hasExplicitColumns = columnBlocks.length > 0;
  // 旧稿的内置侧栏仍可识别，手动分栏优先于模板生成的栏位。
  const preferredSidebar = appearance.templateSidebar === undefined
    && (variant === "ribbon-sidebar" || variant === "navy-sidebar") ? "left" : appearance.templateSidebar;
  const templateSidebar = !hasSidebar && !hasExplicitColumns && sections.some(({ level }) => level === 2)
    ? preferredSidebar
    : undefined;
  const design = !compact && onDesignDrop ? { markdown, onDrop: onDesignDrop } : undefined;
  const left = appearance.sidebarWidth === undefined ? 50 : 100 - appearance.sidebarWidth;
  // 整页分色以首组独立双栏的实际位置为准，局部布局仍各自读取自己的比例。
  const firstColumns = columnBlocks.find((block) => block.kind === "two");
  const paperLeft = firstColumns
    ? readColumnLeft(appearance.columnWidths, getColumnWidthKey("columns", firstColumns.start), left)
    : left;
  const theme = themes.find((t) => t.id === appearance.theme) || themes[0];
  const paper = getPaperSize(appearance.paperSize);
  const background = appearance.paperBackground;
  const hasBackground = Boolean(background && isPaperImage(background));
  return (
    <article
      id={id}
      ref={paperElement}
      data-free-section-editing={onSectionPositionChange ? "" : undefined}
      data-testid={compact ? undefined : "resume-paper"}
      data-paper-size={paper.id}
      data-break-after-opening-columns={appearance.breakAfterOpeningColumns || undefined}
      data-paper-has-images={hasBackground || appearance.paperDecorations?.length ? "" : undefined}
      data-paper-variant={variant || undefined}
      data-section-columns={hasSidebar || hasExplicitColumns || Boolean(templateSidebar) || undefined}
      data-resume-style={instance}
      className={`resume-paper theme-${appearance.layout || theme.style} ${compact ? "compact" : ""}`}
      style={
        {
          "--resume-color": appearance.color,
          "--resume-paper-color": appearance.paperColor || "#ffffff",
          "--resume-width": `${paper.width}px`,
          "--resume-height": `${paper.height}px`,
          "--resume-print-width": `${paper.widthMm}mm`,
          "--resume-print-height": `${paper.heightMm}mm`,
          // 整页默认字体与选区字体共用字族定义，局部设置仍优先。
          "--resume-font": readResumeFont(appearance.font)?.family ?? readResumeFont("sans")?.family,
          "--resume-size": `${appearance.fontSize * fitScale}px`,
          "--resume-line": appearance.lineHeight,
          "--resume-left-ratio": paperLeft / 100,
          "--resume-padding": `${appearance.pagePadding}px`,
        } as CSSProperties
      }
    >
      {/* 曲线属于连续正文图层，分页裁切与正文共用同一个起点。 */}
      {placedSections && Object.values(placedSections).some(p => p.x !== undefined && p.timelineStop) &&
        <svg data-timeline-curve="" aria-hidden="true" width="100%" height="1" fill="none"
          stroke="var(--resume-color)" strokeWidth="2.5" style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}>
          <path /><g fill="var(--resume-paper-color)" />
        </svg>}
      {appearance.photo && (
        <ResumePhoto
          key={appearance.photo}
          src={appearance.photo}
          position={appearance.photoPosition}
          photoScale={appearance.photoScale}
          photoScaleY={appearance.photoScaleY}
          orientation={appearance.photoTransform}
          locked={appearance.photoLocked}
          onLockChange={compact ? undefined : onPhotoLockChange}
          onPositionChange={compact ? undefined : onPhotoPositionChange}
          onScaleChange={compact ? undefined : onPhotoScaleChange}
          onTransformChange={compact ? undefined : onPhotoTransformChange}
          onEdit={compact ? undefined : onPhotoEdit}
        />
      )}
      <PaperDesignContext.Provider value={design}>
        <PaperFreeSectionContext.Provider value={freeLayout ? { keys: placementKeys, positions: placedSections, onChange: onSectionPositionChange } : null}>
        <PaperSourceContext.Provider value={trackSource}>
          <PaperParallelResizeContext.Provider value={!compact ? onParallelResize : undefined}>
            {hasSidebar || templateSidebar || ((design || variant || freeLayout) && sections.length > 0) ? (
              <PaperColumns
                markdown={markdown}
                sections={sections}
                interactive={!compact}
                left={left}
                design={!!design}
                styled={!!variant}
                templateSidebar={templateSidebar}
                columnWidths={appearance.columnWidths}
                onColumnWidthChange={!compact ? onColumnWidthChange : undefined}
              />
            ) : (
              <PaperContent
                markdown={markdown}
                preface={freeLayout}
                interactive={!compact}
                fallbackDoubleLeft={left}
                columnWidths={appearance.columnWidths}
                onColumnWidthChange={!compact ? onColumnWidthChange : undefined}
              />
            )}
          </PaperParallelResizeContext.Provider>
        </PaperSourceContext.Provider>
        </PaperFreeSectionContext.Provider>
      </PaperDesignContext.Provider>
      {/* 背景图与装饰图独立于正文，避免影响换行和分页测量。 */}
      {hasBackground && background && <div className="resume-paper-images" data-paper-images="" aria-hidden="true">
        <div style={getPaperBackgroundStyle(background, appearance.paperBackgroundStyle)} />
      </div>}
      <PaperDecorations images={appearance.paperDecorations ?? []} paperWidth={paper.width}
        actions={compact ? undefined : decorationActions} />
      {/* 同一渲染器用于纸面、导出和模板预览，先加载基础改动，再加载自定义 CSS。 */}
      {(appearance.baseCss || appearance.css) && (
        <style>{[
          // 版头留白随当前证件照调整，涵盖旧稿以及应用模板后保留原照的情况。
          scopePaperBaseCss(appearance.baseCss ?? "", `.resume-paper[data-resume-style="${instance}"]`, Boolean(appearance.photo)),
          scopeCss(appearance.css, `.resume-paper[data-resume-style="${instance}"]`),
        ].join("\n")}</style>
      )}
    </article>
  );
}
