import { markdownLanguage } from "@codemirror/lang-markdown";
import { markdownAlignmentBlock } from "./alignment";
import { resumeHeaderMarker } from "./section-column";

/** 纸面片段及其正文在原始 Markdown 中的起始位置。 */
export interface LayoutPart {
  kind: "markdown" | "left" | "right";
  content: string;
  start: number;
  contentStart: number;
}

/** 拆分局部双栏并保留源码偏移，以便纸面操作只改动对应片段。 */
export function splitLayout(markdown: string): LayoutPart[] {
  const parts: LayoutPart[] = [];
  const re = /^:::[ \t]*(left|right)[ \t]*\r?\n([\s\S]*?)\r?\n:::[ \t]*\r?$/gm;
  let last = 0;
  for (const match of markdown.matchAll(re)) {
    if (match.index > last)
      parts.push({
        kind: "markdown",
        content: markdown.slice(last, match.index),
        start: last,
        contentStart: last,
      });
    parts.push({
      kind: match[1] === "left" ? "left" : "right",
      content: match[2],
      start: match.index,
      contentStart: match.index + match[0].indexOf("\n") + 1,
    });
    last = match.index + match[0].length;
  }
  if (last < markdown.length)
    parts.push({ kind: "markdown", content: markdown.slice(last), start: last, contentStart: last });
  // 保留空栏围栏，最后一项移走后仍可将内容拖回该栏。
  return parts.filter((part) => part.kind !== "markdown" || part.content.trim());
}

/** 返回栏内独立 Markdown 块的源码范围，列表、引用、表格和对齐块整体移动。 */
export function getLayoutItems(content: string) {
  const nodes = markdownLanguage.parser.parse(content).topNode;
  const aligned = [...content.matchAll(new RegExp(markdownAlignmentBlock, "gm"))];
  const blocks: { start: number; end: number }[] = [];
  let alignedIndex = 0;
  for (let node = nodes.firstChild; node; node = node.nextSibling) {
    while (aligned[alignedIndex] && aligned[alignedIndex].index + aligned[alignedIndex][0].length <= node.from) alignedIndex++;
    const alignment = aligned[alignedIndex];
    if (alignment && alignment.index <= node.from) {
      const end = alignment.index + alignment[0].length;
      if (blocks.at(-1)?.end !== end) blocks.push({ start: alignment.index, end });
    } else {
      blocks.push({ start: node.from, end: node.to });
    }
  }
  // 块与块间的空白由 Markdown 分隔符补足，保留每块原始链接、标记和正文。
  return blocks.flatMap(({ start, end }) => {
    const text = content.slice(start, end);
    return text.trim() === resumeHeaderMarker ? [] : [{ start, end, text }];
  });
}

/** 读取页眉顶部的通栏正文和第一组双栏，后续局部双栏仍是独立布局。 */
export function getResumeHeaderLayout(markdown: string, parts = splitLayout(markdown)) {
  const index = parts[0]?.kind === "markdown" ? 1 : 0;
  const left = parts[index];
  const right = parts[index + 1];
  const pair = left?.kind === "left" && right?.kind === "right" ? { left, right } : undefined;
  const topEnd = left?.start ?? markdown.length;
  return { top: markdown.slice(0, topEnd), topEnd, pair };
}

/** 页眉单项的位置，空坐标表示放在目标区域末尾。 */
export type HeaderItemDestination = { side: "left" | "right"; top?: boolean; start?: number; after?: boolean };

/** 移动页眉单项，可在顶部、左栏和右栏间转移，并保持一级标题代表的页面边界。 */
export function moveResumeHeaderItem(markdown: string, from: number, target: HeaderItemDestination) {
  const { top, topEnd, pair } = getResumeHeaderLayout(markdown);
  const topItems = getLayoutItems(top);
  /** 将两栏内容定位到当前页眉的相对偏移。 */
  function read(part?: LayoutPart) {
    return part ? getLayoutItems(part.content).map((item) => ({ ...item, start: part.contentStart + item.start })) : [];
  }
  const left = read(pair?.left);
  const right = read(pair?.right);
  const source = [topItems, left, right].find((items) => items.some((item) => item.start === from));
  if (!source || from === target.start) return null;
  const destination = target.top ? topItems : target.side === "left" ? left : right;
  const fromIndex = source.findIndex((item) => item.start === from);
  const item = source[fromIndex];
  let hasMarker = top.startsWith(resumeHeaderMarker);
  // 通栏中的一级标题位于页眉开头。进栏时留下页眉边界，回通栏时恢复原位置。
  const isHeading = /^(?:::: align=[^\n]+\r?\n\r?\n)? {0,3}#(?:[ \t]|$)/.test(item.text);
  const returnsTitle = isHeading && hasMarker && destination === topItems;
  let insertAt = target.start === undefined ? destination.length : destination.findIndex((entry) => entry.start === target.start);
  if (insertAt < 0) return null;
  if (target.start !== undefined && target.after) insertAt++;
  if (returnsTitle) insertAt = 0;
  else if (destination === topItems && !hasMarker) insertAt = Math.max(1, insertAt);
  if (source === destination && fromIndex < insertAt) insertAt--;
  if (source === destination && fromIndex === insertAt) return null;
  source.splice(fromIndex, 1);
  destination.splice(insertAt, 0, item);
  if (isHeading && source === topItems && destination !== topItems) hasMarker = true;
  if (returnsTitle) hasMarker = false;

  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  const gap = eol + eol;
  const wide = [...(hasMarker ? [resumeHeaderMarker] : []), ...topItems.map(({ text }) => text)].join(gap);
  const leftText = left.map(({ text }) => text).join(gap);
  const rightText = right.map(({ text }) => text).join(gap);
  if (pair) {
    const { left: leftPart, right: rightPart } = pair;
    return (wide ? wide + gap : "") + markdown.slice(topEnd, leftPart.contentStart) + leftText +
      markdown.slice(leftPart.contentStart + leftPart.content.length, rightPart.contentStart) + rightText +
      markdown.slice(rightPart.contentStart + rightPart.content.length);
  }
  if (target.top) return wide + markdown.slice(top.trimEnd().length);
  // 普通通栏模板首次接收左、右落点时，创建可继续编辑的双栏围栏。
  const columns = `::: left${eol}${leftText}${eol}:::${gap}::: right${eol}${rightText}${eol}:::`;
  return (wide ? wide + gap : "") + columns + (topEnd < markdown.length || markdown.endsWith(eol) ? gap : "") + markdown.slice(topEnd);
}

/** 将一个 Markdown 块移到同一双栏的指定位置，空栏落点代表追加到该栏。 */
export function moveResumeLayoutItem(markdown: string, group: number, from: number, side: "left" | "right", target?: number, after = false) {
  const parts = splitLayout(markdown);
  const index = parts.findIndex((part) => part.kind === "left" && part.contentStart === group);
  const left = parts[index];
  const right = parts[index + 1];
  if (!left || right?.kind !== "right" || from === target) return null;

  /** 将栏内解析偏移转换为整份原稿偏移，避免同名段落命中错误。 */
  function readItems(part: LayoutPart) {
    return getLayoutItems(part.content).map((item) => ({ ...item, start: part.contentStart + item.start }));
  }
  const leftItems = readItems(left);
  const rightItems = readItems(right);
  const source = leftItems.some((item) => item.start === from) ? leftItems : rightItems;
  const destination = side === "left" ? leftItems : rightItems;
  const fromIndex = source.findIndex((item) => item.start === from);
  if (fromIndex < 0) return null;
  const targetIndex = target === undefined ? destination.length : destination.findIndex((item) => item.start === target);
  if (targetIndex < 0) return null;
  const insertAt = targetIndex + (target !== undefined && after ? 1 : 0);
  const indexAfterRemoval = insertAt - (source === destination && fromIndex < insertAt ? 1 : 0);
  if (source === destination && fromIndex === indexAfterRemoval) return null;

  const [moved] = source.splice(fromIndex, 1);
  destination.splice(indexAfterRemoval, 0, moved);
  const gap = markdown.includes("\r\n") ? "\r\n\r\n" : "\n\n";
  const leftEnd = left.contentStart + left.content.length;
  const rightEnd = right.contentStart + right.content.length;
  return markdown.slice(0, left.contentStart) + leftItems.map((item) => item.text).join(gap) +
    markdown.slice(leftEnd, right.contentStart) + rightItems.map((item) => item.text).join(gap) + markdown.slice(rightEnd);
}

/** 交换同一局部双栏行的正文，保留围栏、空白和其他段落原样。 */
export function swapResumeLayout(markdown: string, leftStart: number, rightStart?: number) {
  const parts = splitLayout(markdown);
  const index = parts.findIndex((part) => part.kind === "left" && part.contentStart === leftStart);
  const left = parts[index];
  const right = parts[index + 1];
  if (!left || right?.kind !== "right" || (rightStart !== undefined && right.contentStart !== rightStart)) return null;
  rightStart = right.contentStart;
  return markdown.slice(0, leftStart) + right.content +
    markdown.slice(leftStart + left.content.length, rightStart) + left.content +
    markdown.slice(rightStart + right.content.length);
}

/** 清理自定义纸张样式，并限定到传入的可信纸张选择器。 */
export function scopeCss(css: string, scope = ".resume-paper") {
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
        ? selectors.map((s) => `${scope} ${s}`).join(",") +
            "{" +
            declarations.join(";") +
            "}"
        : "";
    })
    .filter(Boolean)
    .join("\n");
}
