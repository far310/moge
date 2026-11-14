"use client";
import { Fragment, type CSSProperties } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { defaultAppearance, type Appearance } from "@/lib/model";
import { iconText, scopeCss, splitLayout } from "@/lib/markdown";
import { themes } from "@/lib/templates";
interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string };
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
        const re = /(==([^=\n]+)==|\+\+([^+\n]+)\+\+)/g;
        const nodes: MdNode[] = [];
        let last = 0;
        for (const m of value.matchAll(re)) {
          if (m.index! > last)
            nodes.push({ type: "text", value: value.slice(last, m.index) });
          nodes.push({
            type: "emphasis",
            data: { hName: m[2] ? "mark" : "u" },
            children: [{ type: "text", value: m[2] || m[3] }],
          });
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
      {iconText(text)}
    </ReactMarkdown>
  );
}
export function ResumePaper({
  markdown,
  appearance = defaultAppearance,
  compact = false,
  id,
  fitScale = 1,
}: {
  markdown: string;
  appearance?: Appearance;
  compact?: boolean;
  id?: string;
  fitScale?: number;
}) {
  const parts = splitLayout(markdown);
  const theme = themes.find((t) => t.id === appearance.theme) || themes[0];
  return (
    <article
      id={id}
      data-testid={compact ? undefined : "resume-paper"}
      className={`resume-paper theme-${appearance.layout || theme.style} ${compact ? "compact" : ""}`}
      style={
        {
          "--resume-color": appearance.color,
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
        <img className="resume-photo" src={appearance.photo} alt="证件照" />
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
