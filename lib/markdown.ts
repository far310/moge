export interface LayoutPart {
  kind: "markdown" | "left" | "right";
  content: string;
}
export function splitLayout(markdown: string): LayoutPart[] {
  const parts: LayoutPart[] = [];
  const re = /^:::\s*(left|right)\s*\n([\s\S]*?)\n:::\s*$/gm;
  let last = 0;
  for (const match of markdown.matchAll(re)) {
    if (match.index! > last)
      parts.push({
        kind: "markdown",
        content: markdown.slice(last, match.index),
      });
    parts.push({ kind: match[1] as "left" | "right", content: match[2] });
    last = match.index! + match[0].length;
  }
  if (last < markdown.length)
    parts.push({ kind: "markdown", content: markdown.slice(last) });
  return parts.filter((p) => p.content.trim());
}
export const iconSymbols: Record<string, string> = {
  email: "✉",
  email2: "✉",
  phone: "☎",
  location: "⌖",
  github: "◈",
  blog: "↗",
  weixin: "◉",
  info: "●",
  school: "◇",
  link: "↗",
  calendar: "◷",
  award: "✦",
};
export function iconText(markdown: string) {
  return markdown.replace(
    /icon:([a-z0-9_-]+)/gi,
    (match, name: string) => iconSymbols[name] || match,
  );
}
export function scopeCss(css: string) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("}")
    .map((rule) => {
      const match = rule.match(/^\s*([^{}@]+)\{([^{}]*)$/);
      if (!match) return "";
      const declarations = match[2]
        .replace(/(?:url|expression)\s*\([^)]*\)/gi, "")
        .replace(/(?:position|z-index|content)\s*:[^;]+;?/gi, "");
      return (
        match[1]
          .split(",")
          .map((s) => `.resume-paper ${s.trim()}`)
          .join(",") +
        "{" +
        declarations +
        "}"
      );
    })
    .join("\n");
}
