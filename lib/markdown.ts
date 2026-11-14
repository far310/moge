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
/** A conservative typography subset: shared resumes cannot load CSS resources or style the application shell. */
export function scopeCss(css: string) {
  const allowed =
    /^(?:color|background-color|font-(?:family|size|weight|style)|line-height|letter-spacing|word-spacing|text-(?:align|decoration|transform|indent)|white-space|vertical-align|border(?:-(?:top|right|bottom|left|color|style|width|radius))?|padding(?:-(?:top|right|bottom|left))?|margin(?:-(?:top|right|bottom|left))?|list-style-type|break-(?:before|after|inside)|page-break-(?:before|after|inside))$/;
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("}")
    .map((rule) => {
      const match = rule.match(/^\s*([^{}@]+)\{([^{}]*)$/);
      if (!match) return "";
      const selectors = match[1].split(",").map((s) => s.trim());
      if (selectors.some((s) => !s || !/^[a-zA-Z0-9_.*# >-]+$/.test(s)))
        return "";
      const declarations = match[2].split(";").flatMap((declaration) => {
        const colon = declaration.indexOf(":");
        if (colon < 0) return [];
        const property = declaration.slice(0, colon).trim().toLowerCase(),
          value = declaration.slice(colon + 1).trim();
        if (
          !allowed.test(property) ||
          !value ||
          /[\\@{}<>]/.test(value) ||
          /(?:url|expression|image|attr|var|env)\s*\(/i.test(value) ||
          /!important/i.test(value)
        )
          return [];
        return [property + ":" + value];
      });
      return declarations.length
        ? selectors.map((s) => ".resume-paper " + s).join(",") +
            "{" +
            declarations.join(";") +
            "}"
        : "";
    })
    .filter(Boolean)
    .join("\n");
}
