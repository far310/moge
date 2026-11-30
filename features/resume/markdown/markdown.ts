import { markdownLanguage } from "@codemirror/lang-markdown";
import { findColumnBlocks } from "./columns";
import { markdownAlignmentBlock } from "./alignment";
import { resumeHeaderMarker } from "./section-column";
import { getResumeOutline, getResumeSections, movePaperBlock } from "../model/resume-sections";

/** 纸面片段及其正文在原始 Markdown 中的起始位置。 */
export interface LayoutPart {
  kind: "markdown" | "left" | "right";
  content: string;
  start: number;
  end: number;
  contentStart: number;
}

/** 拆分局部双栏并保留源码偏移，以便纸面操作只改动对应片段。 */
export function splitLayout(markdown: string): LayoutPart[] {
  const parts: LayoutPart[] = [];
  const re = /^:::[ \t]*(left|right)[ \t]*\r?\n([\s\S]*?)\r?\n:::[ \t]*\r?$/gm;
  const columns = findColumnBlocks(markdown);
  let last = 0;
  let column = 0;
  for (const match of markdown.matchAll(re)) {
    // 双栏先作为原子正文交给内层渲染，不能在这里拆掉它内部的左/右围栏。
    while (columns[column] && columns[column].end <= match.index) column++;
    if (columns[column] && columns[column].start <= match.index) continue;
    if (match.index > last)
      parts.push({
        kind: "markdown",
        content: markdown.slice(last, match.index),
        start: last,
        end: match.index,
        contentStart: last,
      });
    parts.push({
      kind: match[1] === "left" ? "left" : "right",
      content: match[2],
      start: match.index,
      end: match.index + match[0].length - Number(match[0].endsWith("\r")),
      contentStart: match.index + match[0].indexOf("\n") + 1,
    });
    last = match.index + match[0].length;
  }
  if (last < markdown.length)
    parts.push({ kind: "markdown", content: markdown.slice(last), start: last, end: markdown.length, contentStart: last });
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
      // 解析器可能把 CRLF 的 CR 算进块末尾，分块时保留完整的行分隔符。
      const end = content.slice(node.to - 1, node.to + 1) === "\r\n" ? node.to - 1 : node.to;
      blocks.push({ start: node.from, end });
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

/** 识别页眉姓名的一级标题，兼容外层文字对齐围栏。 */
function isResumeHeaderTitle(text: string) {
  return /^(?:::: align=[^\n]+\r?\n\r?\n)? {0,3}#(?:[ \t]|$)/.test(text);
}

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
  const isHeading = isResumeHeaderTitle(item.text);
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

/** 按绝对偏移查找同一正文容器里的局部布局，避免把双栏内的围栏与外部配对。 */
function findLayoutPair(markdown: string, group: number, offset = 0): [LayoutPart, LayoutPart] | null {
  for (const block of findColumnBlocks(markdown)) {
    if (group < offset + block.start || group >= offset + block.end) continue;
    const lanes = block.kind === "flow" ? [block.content] : [block.left, block.right];
    const lane = lanes.find(({ start, text }) => group >= offset + start && group <= offset + start + text.length);
    return lane ? findLayoutPair(lane.text, group, offset + lane.start) : null;
  }
  const parts = splitLayout(markdown);
  const index = parts.findIndex((part) => part.kind === "left" && offset + part.contentStart === group);
  const left = parts[index];
  const right = parts[index + 1];
  if (!left || right?.kind !== "right") return null;
  return [
    { ...left, start: left.start + offset, end: left.end + offset, contentStart: left.contentStart + offset },
    { ...right, start: right.start + offset, end: right.end + offset, contentStart: right.contentStart + offset },
  ];
}

/** 将一个 Markdown 块移到同一双栏的指定位置，空栏落点代表追加到该栏。 */
export function moveResumeLayoutItem(markdown: string, group: number, from: number, side: "left" | "right", target?: number, after = false) {
  const pair = findLayoutPair(markdown, group);
  if (!pair) return null;
  const [left, right] = pair;
  return movePairedItems(markdown, [
    { start: left.contentStart, text: left.content },
    { start: right.contentStart, text: right.content },
  ], getLayoutItems, from, side, target, after);
}

/** 读取独立双栏的一栏，左右布局的两个相邻围栏使用一个共同的落点范围。 */
function getColumnLaneItems(text: string) {
  const parts = splitLayout(text);
  return parts.flatMap((part, index) => {
    if (part.kind === "markdown") {
      return getLayoutItems(part.content).map((item) => ({ start: part.start + item.start, text: item.text }));
    }
    if (part.kind === "right" && parts[index - 1]?.kind === "left") return [];
    const next = parts[index + 1];
    const last = part.kind === "left" && next?.kind === "right" ? next : part;
    return [{ start: part.start, text: text.slice(part.start, last.end).replace(/\r$/, "") }];
  });
}

/** 纸面的双栏落点使用整份原稿的偏移，栏框本身代表追加到栏尾。 */
type ColumnDropTarget = { kind: string; group: number; side: "left" | "right"; start?: number; after?: boolean };

/** 解析一个实际双栏内的落点，保持段落、章节和局部布局边界。 */
function resolveColumnDrop(markdown: string, target: ColumnDropTarget) {
  const block = findColumnBlocks(markdown).find((entry) => entry.start === target.group);
  if (block?.kind !== "two") return undefined;
  const lane = block[target.side];
  if (target.kind === "column-lane") return lane.start + lane.text.length;
  if (target.kind === "column-section") {
    const chapter = getResumeOutline(markdown).find((entry) => entry.level === 2 && entry.start === target.start
      && entry.column?.blockStart === block.start && entry.column.side === target.side);
    return chapter ? (target.after ? chapter.end : chapter.start) : undefined;
  }
  if (target.kind === "column-item") {
    const anchor = getColumnLaneItems(lane.text).find((item) => lane.start + item.start === target.start);
    if (anchor) return lane.start + anchor.start + (target.after ? anchor.text.length : 0);
  }
  return undefined;
}

/** 将纸面页眉或局部左右布局的一项移入双栏，姓名移走时保留原页眉锚点。 */
export function moveResumeRowItemIntoColumn(markdown: string, group: number, from: number, header: number | undefined, target: ColumnDropTarget) {
  const insert = resolveColumnDrop(markdown, target);
  if (insert === undefined) return null;
  let areas: { start: number; text: string }[];
  let headingStart: number | undefined;
  if (header === undefined) {
    const pair = findLayoutPair(markdown, group);
    if (!pair) return null;
    areas = pair.map((part) => ({ text: part.content, start: part.contentStart }));
  } else {
    const section = getResumeSections(markdown).find((entry) => entry.start === header && entry.level === 1);
    if (!section) return null;
    // 纸面将首个双栏及其后的正文单独渲染，读取页眉时沿用同一边界。
    const firstColumns = findColumnBlocks(markdown).find((entry) => entry.start >= header && entry.start < section.end);
    const { top, pair } = getResumeHeaderLayout(markdown.slice(header, firstColumns?.start ?? section.end));
    areas = [{ text: top, start: header }];
    if (pair) areas.push(...[pair.left, pair.right].map((part) => ({ text: part.content, start: header + part.contentStart })));
    if (!section.headerMarker) headingStart = section.start;
  }
  for (const area of areas) {
    const item = getLayoutItems(area.text).find((entry) => area.start + entry.start === from);
    if (!item) continue;
    const end = area.start + item.end;
    if (insert >= from && insert <= end) return null;
    return movePaperBlock(markdown, from, end, insert, item.text, from === headingStart ? resumeHeaderMarker : "");
  }
  return null;
}

/** 移动纸面上的成对左右布局，保留两个原始围栏并校验落点不会拆开已有布局。 */
export function moveResumeLayoutGroup(markdown: string, group: number, target: ColumnDropTarget) {
  const pair = findLayoutPair(markdown, group);
  if (!pair) return null;
  const [left, right] = pair;
  const columns = findColumnBlocks(markdown);
  const frame = columns.find((entry) => entry.start === target.group);
  let insert: number | undefined;
  switch (target.kind) {
    case "layout-group": {
      const anchor = findLayoutPair(markdown, target.group);
      if (anchor) insert = target.after ? anchor[1].end : anchor[0].start;
      break;
    }
    case "column-frame":
      if (frame) insert = target.after ? frame.end : frame.start;
      break;
    case "column-lane":
    case "column-item":
    case "column-section":
      insert = resolveColumnDrop(markdown, target);
      break;
    case "section": {
      const chapter = getResumeSections(markdown).find((entry) => entry.level === 2 && entry.start === target.start);
      if (chapter) {
        insert = target.after ? chapter.end : chapter.start;
      }
      break;
    }
  }
  if (insert === undefined || (insert >= left.start && insert <= right.end)) return null;
  return movePaperBlock(markdown, left.start, right.end, insert, markdown.slice(left.start, right.end));
}

/** 用纸面落点移动编辑器的同一组独立双栏，保留块内容及两个栏位围栏。 */
export function moveResumeColumnItem(markdown: string, group: number, from: number, side: "left" | "right", target?: number, after = false) {
  const block = findColumnBlocks(markdown).find((entry) => entry.start === group);
  return block?.kind === "two"
    ? movePairedItems(markdown, [block.left, block.right], getColumnLaneItems, from, side, target, after)
    : null;
}

/** 将双栏中的单项或整章移回栏外，姓名可恢复到本页原先的页眉位置。 */
export function moveResumeColumnItemOutside(markdown: string, group: number, from: number, wholeSection: boolean, target: ColumnDropTarget) {
  const blocks = findColumnBlocks(markdown);
  const frame = blocks.find((entry) => entry.start === group);
  if (frame?.kind !== "two") return null;
  let end: number | undefined;
  if (wholeSection) {
    end = getResumeOutline(markdown).find((section) =>
      section.level === 2 && section.start === from && section.column?.blockStart === group)?.end;
  } else {
    for (const lane of [frame.left, frame.right]) {
      const item = getColumnLaneItems(lane.text).find((entry) => lane.start + entry.start === from);
      if (item) end = from + item.text.length;
    }
  }
  if (end === undefined) return null;
  const sections = getResumeSections(markdown);
  const moved = markdown.slice(from, end);
  const header = target.kind === "header-lane"
    ? sections.find((section) => section.level === 1 && section.start === target.group)
    : sections.findLast((section) => section.level === 1 && section.start < frame.start);
  if (isResumeHeaderTitle(moved) && header?.headerMarker) {
    // 删除隐藏锚点后，把保留原格式的姓名标题移到锚点原位。
    const withoutMarker = markdown.slice(0, header.start) + markdown.slice(header.headingEnd);
    const shift = header.headingEnd <= from ? header.headingEnd - header.start : 0;
    return movePaperBlock(withoutMarker, from - shift, end - shift, header.start, moved);
  }

  let insert: number | undefined;
  if (target.kind === "column-frame") {
    const boundary = blocks.find((entry) => entry.start === target.group);
    if (boundary) insert = target.after ? boundary.end : boundary.start;
  } else if (target.kind === "section") {
    const chapter = sections.find((section) => section.level === 2 && section.start === target.start);
    if (chapter) insert = target.after ? chapter.end : chapter.start;
  } else if (target.kind === "header-lane" && header && !wholeSection) {
    const firstColumns = blocks.find((entry) => entry.start >= header.start && entry.start < header.end);
    const { top } = getResumeHeaderLayout(markdown.slice(header.start, firstColumns?.start ?? header.end));
    insert = header.start + top.trimEnd().length;
  }
  if (insert === undefined || (insert >= frame.start && insert < frame.end && insert !== frame.start)) return null;
  return movePaperBlock(markdown, from, end, insert, moved);
}

/** 在左右内容片段间移动一项，保留片段以外的原稿与围栏。 */
function movePairedItems(
  markdown: string,
  pair: [{ start: number; text: string }, { start: number; text: string }],
  read: (text: string) => { start: number; text: string }[],
  from: number, side: "left" | "right", target?: number, after = false,
) {
  if (from === target) return null;
  const [left, right] = pair;

  /** 将栏内解析偏移转换为整份原稿偏移，避免同名段落命中错误。 */
  function readItems(part: { start: number; text: string }) {
    return read(part.text).map((item) => ({ ...item, start: part.start + item.start }));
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
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  const leftEnd = left.start + left.text.length;
  const rightEnd = right.start + right.text.length;
  /** 兼容没有空白正文行的栏，首次放入内容时补出围栏前的换行。 */
  function render(items: { text: string }[], end: number) {
    const text = items.map((item) => item.text).join(eol + eol);
    return text && markdown.startsWith(":::", end) ? text + eol : text;
  }
  return markdown.slice(0, left.start) + render(leftItems, leftEnd) +
    markdown.slice(leftEnd, right.start) + render(rightItems, rightEnd) + markdown.slice(rightEnd);
}

/** 交换同一局部双栏行的正文，保留围栏、空白和其他段落原样。 */
export function swapResumeLayout(markdown: string, leftStart: number, rightStart?: number) {
  const pair = findLayoutPair(markdown, leftStart);
  if (!pair) return null;
  const [left, right] = pair;
  if (rightStart !== undefined && right.contentStart !== rightStart) return null;
  rightStart = right.contentStart;
  return markdown.slice(0, leftStart) + right.content +
    markdown.slice(leftStart + left.content.length, rightStart) + left.content +
    markdown.slice(rightStart + right.content.length);
}

/** 纸张 CSS 可调整的常规排版属性。 */
export const paperCssProperty =
  /^(?:color|background-color|font(?:-(?:family|size|weight|style|variant|stretch))?|line-height|letter-spacing|word-spacing|text-(?:align|decoration(?:-(?:line|color|style|thickness))?|transform|indent|wrap(?:-mode|-style)?)|white-space|overflow-wrap|word-break|vertical-align|border(?:-(?:color|style|width|radius|(?:top|right|bottom|left)(?:-(?:color|style|width))?|(?:top|bottom)-(?:left|right)-radius))?|(?:padding|margin)(?:-(?:top|right|bottom|left|(?:block|inline)(?:-start|-end)?))?|list-style-(?:type|position)|break-(?:before|after|inside)|page-break-(?:before|after|inside))$/;

/** 清理自定义样式，将显式纸张根节点和后代规则限定到当前纸面。 */
export function scopeCss(css: string, scope = ".resume-paper") {
  const paperRoot = /^\.resume-paper(?=$|[.# >])/;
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
          !paperCssProperty.test(property) ||
          !value ||
          /[\\@{}<>]/.test(value) ||
          /(?:url|expression|image|attr|var|env)\s*\(/i.test(value) ||
          /!important/i.test(value)
        )
          return [];
        return [property + ":" + value];
      });
      return declarations.length
        ? selectors.map((s) => {
            // 显式根选择器使用当前实例标记。其余选择器仍限定为纸面后代。
            return paperRoot.test(s) ? s.replace(paperRoot, () => scope) : `${scope} ${s}`;
          }).join(",") +
            "{" +
            declarations.join(";") +
            "}"
        : "";
    })
    .filter(Boolean)
    .join("\n");
}
