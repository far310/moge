"use client";
import { Fragment, type CSSProperties } from "react";
import ReactMarkdown, { defaultUrlTransform, type UrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { defaultAppearance } from "@/features/resume/model/model";
import type { Appearance } from "@/types/business/resume/model";
import {
  markdownAlignmentBlock,
  markdownAlignmentOpening,
  markdownAlignmentClosing,
} from "@/features/resume/markdown/alignment";
import { getResumeSections } from "@/features/resume/model/resume-sections";
import { isResumeImageDataUrl } from "@/features/resume/markdown/image";
import { readResumeTable, resumeTableLanguage } from "@/features/resume/markdown/table";
import { readImageLayout } from "@/features/resume/markdown/image-layout";
import { readResumeColorTag } from "@/features/resume/markdown/text-colors";
import { readResumeFont, readResumeFontTag } from "@/features/resume/markdown/text-fonts";
import { resumeListHint, resumeNumbering } from "@/features/resume/markdown/list-numbering";
import { scopeCss, splitLayout } from "@/features/resume/markdown/markdown";
import { themes } from "@/features/resume/config/themes";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { ResumeIcon } from "@/components/business/resume/resume-icons";
import { resumeIconMap } from "@/components/business/resume/resume-icons";
import { ResumePhoto } from "./resume-photo";
import type { PhotoPosition } from "@/features/resume/rendering/photo";
/** 预览处理 Markdown 行内格式时使用的节点字段。 */
interface MdNode {
  type: string;
  value?: string;
  lang?: string;
  ordered?: boolean;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, string> };
}

/** 查找允许渲染的字体和色值标签，其他 HTML 继续按源码转义。 */
function readInlineFormat(value: string) {
  const font = readResumeFontTag(value);
  if (font) return { tag: "span", style: `font-family: ${font.family}` };
  const color = readResumeColorTag(value);
  return color && { tag: color.tag, style: `${color.property}: ${color.color}${color.tag === "mark" ? "; color: inherit" : ""}` };
}

/** 将配对的行内标签转换成普通 Markdown 节点，同名标签可嵌套。 */
function groupInlineFormats(children: MdNode[]) {
  const result: MdNode[] = [];
  const pairs = new Map<number, number>();
  const openings: { tag: string; index: number }[] = [];
  for (let index = 0; index < children.length; index++) {
    const node = children[index];
    if (node.type !== "html" || !node.value) continue;
    const current = openings.at(-1);
    if (current && node.value === `</${current.tag}>`) {
      pairs.set(current.index, index);
      openings.pop();
    } else {
      const format = readInlineFormat(node.value);
      if (format) openings.push({ tag: format.tag, index });
    }
  }
  for (let index = 0; index < children.length; index++) {
    const end = pairs.get(index);
    const node = children[index];
    const format = end && readInlineFormat(node.value ?? "");
    if (!end || !format) {
      result.push(node);
      continue;
    }
    result.push({
      type: "emphasis",
      data: {
        hName: format.tag,
        hProperties: { style: format.style },
      },
      children: children.slice(index + 1, end),
    });
    index = end;
  }
  return result;
}

/** 在转义原始 HTML 前还原编号、局部文字样式和其他简历专用写法。 */
function inlineExtras() {
  return (tree: MdNode) => {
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
      node.children = groupInlineFormats(node.children).flatMap((child) => {
        if (child.type === "html")
          return [{ type: "code", value: child.value }];
        if (child.type !== "text") {
          if (child.type !== "code" && child.type !== "inlineCode") walk(child);
          return [child];
        }
        const value = child.value || "";
        const re = /(==([^=\n]+)==|\+\+([^+\n]+)\+\+|icon:([a-z0-9_-]+))/gi;
        const nodes: MdNode[] = [];
        let last = 0;
        for (const m of value.matchAll(re)) {
          if (m.index! > last)
            nodes.push({ type: "text", value: value.slice(last, m.index) });
          if (
            m[4] &&
            resumeIconMap[m[4].toLowerCase() as keyof typeof resumeIconMap]
          ) {
            nodes.push({
              type: "emphasis",
              data: {
                hName: "span",
                hProperties: { "data-resume-icon": m[4].toLowerCase() },
              },
            });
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
  const parts: string[] = [];
  let start = 0;
  for (const section of getResumeSections(text)) {
    if (section.level !== 2 || section.start <= start) continue;
    if (alignedBlocks.some((block) => block.index < section.start && section.start < block.index + block[0].length)) continue;
    parts.push(text.slice(start, section.start));
    start = section.start;
  }
  parts.push(text.slice(start));
  return parts;
}

/** 只转换合法富表格围栏，普通代码块和其他 HTML 继续走原有规则。 */
function resumeTableBlocks() {
  return (root: MdNode) => {
    /** 允许正文与列表中的表格使用相同的渲染规则。 */
    function visit(node: MdNode) {
      if (node.type === "code" && node.lang === resumeTableLanguage && node.value && readResumeTable(node.value)) {
        node.data = { ...node.data, hName: "div", hProperties: { "data-resume-rich-table": node.value } };
        return;
      }
      node.children?.forEach(visit);
    }
    visit(root);
  };
}

/** 预览和导出共享安全的表格结构，单元格正文继续使用 Markdown 渲染。 */
function ResumeRichTable({ source, interactive }: { source: string; interactive: boolean }) {
  const rows = readResumeTable(source);
  if (!rows) return null;
  const widths = rows[0].flatMap((cell) => cell.colwidth ?? Array<number>(cell.colspan ?? 1).fill(0));
  const total = widths.reduce((sum, width) => sum + width, 0);
  const hasWidths = total > 0;
  const columnTotal = total + widths.filter((width) => !width).length * (total / widths.filter(Boolean).length);
  return (
    <table>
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
              <Markdown text={cell.markdown} interactive={interactive} />
            </Tag>
          );
        })}</tr>
      ))}</tbody>
    </table>
  );
}

/** 渲染简历 Markdown，交互模式下可打开链接。 */
function Markdown({
  text,
  interactive = true,
}: {
  text: string;
  interactive?: boolean;
}) {
  return (
    <ReactMarkdown
      urlTransform={resumeUrlTransform}
      remarkPlugins={[remarkGfm, alignMarkdownBlocks, inlineExtras, resumeTableBlocks]}
      components={{
        div: ({ node, children }) => {
          const source = node?.properties?.["data-resume-rich-table"];
          return typeof source === "string"
            ? <ResumeRichTable source={source} interactive={interactive} />
            : <div>{children}</div>;
        },
        span: ({ node, children, style }) => {
          const name = String(node?.properties?.["data-resume-icon"] || "");
          return name ? (
            <span className="resume-icon-inline">
              <ResumeIcon name={name} size={14} />
            </span>
          ) : (
            <span style={style}>{children}</span>
          );
        },
        a: ({ children, href, title }) =>
          interactive ? (
            <a href={href} title={title} target="_blank" rel="noreferrer">
              {children}
            </a>
          ) : (
            <span className="resume-link">{children}</span>
          ),
        // 预览和导出使用同一份图片布局；原始标题不显示内部元数据。
        img: ({ src, alt, title }) => {
          if (!src) return null;
          const layout = readImageLayout(title);
          const image = <img src={src} alt={alt || "简历图片"} title={layout.title ?? undefined}
            width={layout.width ?? undefined} data-resume-image-align={layout.alignment ?? undefined} />;
          if (!layout.captionVisible || !layout.caption) return image;
          // Markdown 图片可以位于段落中，使用合法的行内容组合图像和图注。
          return <span className="resume-captioned-image" role="figure" aria-label={layout.caption}
            data-align={layout.alignment ?? "left"} style={{ width: layout.width ?? undefined }}>
            {image}<span className="resume-image-caption">{layout.caption}</span>
          </span>;
        },
      }}
    >
      {text}
    </ReactMarkdown>
  );
}
export function ResumePaper({
  markdown,
  appearance = defaultAppearance,
  compact = false,
  id,
  fitScale = 1,
  onPhotoPositionChange,
  onPhotoScaleChange,
  onPhotoEdit,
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
  onPhotoEdit?: () => void;
}) {
  const parts = splitLayout(markdown);
  const theme = themes.find((t) => t.id === appearance.theme) || themes[0];
  const paper = getPaperSize(appearance.paperSize);
  return (
    <article
      id={id}
      data-testid={compact ? undefined : "resume-paper"}
      data-paper-size={paper.id}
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
          "--resume-padding": `${appearance.pagePadding}px`,
        } as CSSProperties
      }
    >
      {appearance.photo && (
        <ResumePhoto
          key={appearance.photo}
          src={appearance.photo}
          position={appearance.photoPosition}
          photoScale={appearance.photoScale}
          photoScaleY={appearance.photoScaleY}
          onPositionChange={compact ? undefined : onPhotoPositionChange}
          onScaleChange={compact ? undefined : onPhotoScaleChange}
          onEdit={compact ? undefined : onPhotoEdit}
        />
      )}
      {parts.map((part, i) => {
        if (i > 0 && part.kind === "right" && parts[i - 1].kind === "left")
          return null;
        if (part.kind === "left" && parts[i + 1]?.kind === "right")
          return (
            <div className="resume-row" key={i}>
              <div>
                <Markdown text={part.content} interactive={!compact} />
              </div>
              <div>
                <Markdown text={parts[i + 1].content} interactive={!compact} />
              </div>
            </div>
          );
        if (part.kind !== "markdown")
          return (
            <div className={`resume-${part.kind}`} key={i}>
              <Markdown text={part.content} interactive={!compact} />
            </div>
          );
        return (
          <Fragment key={i}>
            {splitPaperSections(part.content).map((text, n) => (
              <section className="resume-section" key={n}>
                <Markdown text={text} interactive={!compact} />
              </section>
            ))}
          </Fragment>
        );
      })}
      {appearance.css && <style>{scopeCss(appearance.css)}</style>}
    </article>
  );
}
