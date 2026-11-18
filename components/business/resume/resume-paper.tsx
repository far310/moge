"use client";
import { Fragment, type CSSProperties } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { defaultAppearance } from "@/features/resume/model/model";
import type { Appearance } from "@/types/business/resume/model";
import { scopeCss, splitLayout } from "@/features/resume/markdown/markdown";
import { themes } from "@/features/resume/config/themes";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { ResumeIcon } from "@/components/business/resume/resume-icons";
import { resumeIconMap } from "@/components/business/resume/resume-icons";
import { ResumePhoto } from "./resume-photo";
import type { PhotoPosition } from "@/features/resume/rendering/photo";
interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, string> };
}
function inlineExtras() {
  return (tree: MdNode) => {
    function walk(node: MdNode) {
      if (!node.children) return;
      node.children = node.children.flatMap((child) => {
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
function Markdown({
  text,
  interactive = true,
}: {
  text: string;
  interactive?: boolean;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, inlineExtras]}
      components={{
        span: ({ node, children }) => {
          const name = String(node?.properties?.["data-resume-icon"] || "");
          return name ? (
            <span className="resume-icon-inline">
              <ResumeIcon name={name} size={14} />
            </span>
          ) : (
            <span>{children}</span>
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
        img: ({ src, alt }) =>
          src ? (
            <img
              src={src}
              alt={alt || "简历图片"}
              crossOrigin={
                typeof src === "string" && src.startsWith("data:")
                  ? undefined
                  : "anonymous"
              }
            />
          ) : null,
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
          "--resume-font":
            appearance.font === "serif"
              ? 'Georgia, "Songti SC", serif'
              : appearance.font === "mono"
                ? '"SFMono-Regular", Consolas, monospace'
                : '"PingFang SC", "Microsoft YaHei", sans-serif',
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
            {part.content.split(/(?=^## )/m).map((text, n) => (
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
