import { resumeHeaderMarker, sidebarHeadingMarker } from "../markdown/section-column";
import { markdownAlignmentBlock } from "../markdown/alignment";
import { readResumeColorTag } from "../markdown/text-colors";
import { readResumeFontTag } from "../markdown/text-fonts";

/** 正文顶层章节的源码范围与版式信息。 */
export interface ResumeSection {
  title: string;
  level: 1 | 2;
  start: number;
  headingEnd: number;
  end: number;
  line: number;
  group: number;
  sidebar?: true;
  headerMarker?: true;
}

export function getSectionTagTitle(title: string) {
  const text = title.normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "");
  return Array.from(text).slice(0, 4).join("") || "章节";
}

/** 提取章节名时，只移除成对的简历行内样式标签，保留文字和原稿偏移。 */
function stripSectionInlineFormats(source: string) {
  // 转义和行内代码先作为整体匹配，避免把其中的字面标签误识别为样式。
  const boundaries = /\\[\s\S]|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|<\/?(?:span|mark)\b[^>]*>/g;
  const openings: { tag: "span" | "mark"; offset: number }[] = [];
  const pairedOffsets = new Set<number>();
  for (const { 0: value, index } of source.matchAll(boundaries)) {
    const current = openings.at(-1);
    if (current && value === `</${current.tag}>`) {
      openings.pop();
      pairedOffsets.add(current.offset);
      pairedOffsets.add(index);
    } else {
      const tag =
        readResumeColorTag(value)?.tag ??
        (readResumeFontTag(value) ? "span" : undefined);
      if (tag) openings.push({ tag, offset: index });
    }
  }
  return source.replace(
    boundaries,
    (value: string, _codeFence: string | undefined, offset: number) =>
      pairedOffsets.has(offset) ? "" : value,
  );
}

/** 扫描顶层标题和页眉边界，跳过代码、普通注释和局部栏内标题。 */
function* scanResumeHeadings(markdown: string) {
  let fence: { character: string; length: number } | null = null;
  let layout = false;
  let comment = false;
  let line = 0;
  for (const match of markdown.matchAll(/[^\n]*(?:\n|$)/g)) {
    const raw = match[0];
    if (!raw) break;
    const text = raw.replace(/\r?\n$/, "");
    const lineNumber = line++;
    if (comment) {
      if (text.includes("-->")) comment = false;
      continue;
    }
    if (fence) {
      const closing = /^ {0,3}(`+|~+)[ \t]*$/.exec(text);
      if (
        closing &&
        closing[1][0] === fence.character &&
        closing[1].length >= fence.length
      )
        fence = null;
      continue;
    }
    if (!layout && text === resumeHeaderMarker) {
      yield { start: match.index, headingEnd: match.index + text.length, level: 1 as const, title: "页眉", line: lineNumber, headerMarker: true as const };
      continue;
    }
    if (/^ {0,3}<!--/.test(text)) {
      comment = !text.includes("-->");
      continue;
    }
    const opening = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if (opening && !(opening[1][0] === "`" && opening[2].includes("`"))) {
      fence = { character: opening[1][0], length: opening[1].length };
      continue;
    }
    if (/^:::[ \t]*(left|right)[ \t]*$/.test(text)) {
      layout = true;
      continue;
    }
    if (layout) {
      if (/^:::[ \t]*$/.test(text)) layout = false;
      continue;
    }
    const heading = /^ {0,3}(#{1,3})(?:[ \t]+(.*)|[ \t]*)$/.exec(text);
    if (!heading) continue;
    yield {
      start: match.index,
      headingEnd: match.index + text.length,
      level: heading[1].length as 1 | 2 | 3,
      title: heading[2] || "",
      line: lineNumber,
    };
  }
}

/** 把 Markdown 标题转成把手或目录使用的可读名称。 */
function resumeHeadingLabel(title: string) {
  return stripSectionInlineFormats(title.replace(/[ \t]+#+[ \t]*$/, ""))
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(?<!\\)[*_`]/g, "")
    .replace(/\\([\\`*_{}\[\]()#+.!|>~-])/g, "$1")
    .trim() || "未命名章节";
}

/** 一级、二级标题形成顶层章节，移动整章时保留对齐围栏与下属内容。 */
export function getResumeSections(markdown: string): ResumeSection[] {
  const sections: ResumeSection[] = [];
  const alignedStarts = new Map<number, number>();
  for (const match of markdown.matchAll(new RegExp(markdownAlignmentBlock, "gm"))) {
    const headingPosition = match.index + match[0].indexOf("\n\n") + 2;
    alignedStarts.set(headingPosition, match.index);
  }
  let group = -1;
  for (const { level, start: headingStart, headingEnd, title: sourceTitle, line, headerMarker } of scanResumeHeadings(markdown)) {
    if (level === 3) continue;
    const start = alignedStarts.get(headingStart) ?? headingStart;
    const sidebar = level === 2 && sourceTitle.trimEnd().endsWith(sidebarHeadingMarker);
    const title = sidebar ? sourceTitle.trimEnd().slice(0, -sidebarHeadingMarker.length) : sourceTitle;
    if (level === 1) group = start;
    if (sections.length) sections[sections.length - 1].end = start;
    sections.push({
      title: resumeHeadingLabel(title),
      level,
      start,
      headingEnd,
      end: markdown.length,
      line,
      group,
      ...(sidebar ? { sidebar: true } : {}),
      ...(headerMarker ? { headerMarker } : {}),
    });
  }
  return sections;
}

/** 一个二级章节内可独立拖动的三级标题及其正文范围，偏移相对于传入的整章源码。 */
export function getResumeSubsections(chapter: string) {
  const blocks: { title: string; start: number; end: number }[] = [];
  const aligned = [...chapter.matchAll(new RegExp(markdownAlignmentBlock.source.replaceAll("\\n", "\\r?\\n"), "gm"))];
  let alignedIndex = 0;
  for (const heading of scanResumeHeadings(chapter)) {
    if (heading.level !== 3) continue;
    while (aligned[alignedIndex] && aligned[alignedIndex].index + aligned[alignedIndex][0].length <= heading.start) alignedIndex++;
    const block = aligned[alignedIndex];
    let start = heading.start;
    if (block && block.index < start) {
      // 对齐块只能整体移动，只有它的第一行正文是三级标题时才设置把手。
      if (block.index + block[0].indexOf("\n") + (block[0].includes("\r\n") ? 3 : 2) !== start) continue;
      start = block.index;
    }
    const previous = blocks.at(-1);
    if (previous) previous.end = start;
    blocks.push({ title: resumeHeadingLabel(heading.title), start, end: chapter.length });
  }
  return blocks;
}

export function canMoveSection(
  sections: ResumeSection[],
  from: number,
  to: number,
) {
  return (
    from !== to &&
    sections[from]?.level === 2 &&
    sections[to]?.level === 2 &&
    sections[from].group === sections[to].group
  );
}

export function moveResumeSection(markdown: string, from: number, to: number) {
  const sections = getResumeSections(markdown);
  if (!canMoveSection(sections, from, to)) return null;
  const blocks = sections.map((section) =>
    markdown.slice(section.start, section.end),
  );
  blocks.splice(to, 0, blocks.splice(from, 1)[0]);
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  let result = markdown.slice(0, sections[0].start);
  for (const [index, block] of blocks.entries()) {
    // A chapter that used to end the document may have no final newline.
    if (index > 0 && !result.endsWith(eol + eol))
      result += result.endsWith(eol) ? eol : eol + eol;
    result += block;
  }
  return { markdown: result, section: getResumeSections(result)[to] };
}

export function addResumeSection(
  markdown: string,
  title: string,
  after: number,
) {
  const sections = getResumeSections(markdown);
  const position = sections[after]?.end ?? markdown.length;
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  const before = markdown.slice(0, position);
  const separator =
    !before || before.endsWith(eol + eol)
      ? ""
      : before.endsWith(eol)
        ? eol
        : eol + eol;
  const safeTitle = title
    .replace(/[\r\n]+/g, " ")
    .trim()
    .replace(/[\\`*_{}\[\]()#+.!|>~-]/g, "\\$&");
  const heading = `## ${safeTitle || "新的章节"}`;
  const start = before.length + separator.length;
  return {
    markdown:
      before + separator + heading + eol + eol + eol + markdown.slice(position),
    start,
    cursor: start + heading.length + eol.length * 2,
  };
}

/** 调整同页内容组内的栏位和顺序，保留标题、正文与对齐围栏。 */
export function placeResumeSection(
  markdown: string,
  from: number,
  side: "left" | "right",
  target?: number,
  after = false,
) {
  const sections = getResumeSections(markdown);
  const source = sections.find((section) => section.start === from);
  if (source?.level !== 2 || from === target) return null;
  const right = side === "right";
  const group = sections.filter((section) => section.level === 2 && section.group === source.group);
  const destination = group.find((section) => section.start === target);
  if (target !== undefined && (!destination || !!destination.sidebar !== right)) return null;
  if (!destination && !!source.sidebar === right) return null;

  const heading = markdown.slice(from, source.headingEnd);
  const cleanHeading = source.sidebar ? heading.trimEnd().slice(0, -sidebarHeadingMarker.length) : heading;
  const movedHeading = right ? cleanHeading.trimEnd() + sidebarHeadingMarker : cleanHeading;
  const moved = movedHeading + markdown.slice(source.headingEnd, source.end);
  const insertAt = destination ? (after ? destination.end : destination.start) : from;
  if (insertAt >= from && insertAt <= source.end)
    return !!source.sidebar === right ? null : markdown.slice(0, from) + moved + markdown.slice(source.end);
  return movePaperBlock(markdown, from, source.end, insertAt, moved);
}

/** 移动三级标题及其正文，落到二级章节时追加到该章末尾。 */
export function placeResumeSubsection(markdown: string, from: number, target: number, after = false, intoChapter = false) {
  if (from === target) return null;
  const sections = getResumeSections(markdown);
  /** 校验纸面偏移仍对应二级章节内的三级标题，避免提交过期落点。 */
  function findParent(offset: number) {
    return sections.find((section) => section.level === 2 && section.start <= offset && offset < section.end);
  }
  const sourceParent = findParent(from);
  const targetParent = findParent(target);
  if (!sourceParent || !targetParent || sourceParent.group !== targetParent.group) return null;
  if (intoChapter && (targetParent.start !== target || sourceParent === targetParent)) return null;
  const sourceBlocks = getResumeSubsections(markdown.slice(sourceParent.start, sourceParent.end));
  const source = sourceBlocks.find((block) => sourceParent.start + block.start === from);
  if (!source) return null;

  let insertAt = targetParent.end;
  if (!intoChapter) {
    const targetBlocks = sourceParent === targetParent
      ? sourceBlocks : getResumeSubsections(markdown.slice(targetParent.start, targetParent.end));
    const destination = targetBlocks.find((block) => targetParent.start + block.start === target);
    if (!destination) return null;
    insertAt = targetParent.start + (after ? destination.end : destination.start);
  }

  const end = sourceParent.start + source.end;
  // 边界相接时，落入其他章节仍按章节末尾插入。
  if (insertAt >= from && insertAt <= end) return null;
  return movePaperBlock(markdown, from, end, insertAt, markdown.slice(from, end));
}

/** 挪动不重叠的原稿范围，必要时补充分隔空行以保持 Markdown 块边界。 */
function movePaperBlock(markdown: string, from: number, end: number, insertAt: number, moved: string) {
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  const before = insertAt < from
    ? markdown.slice(0, insertAt)
    : markdown.slice(0, from) + markdown.slice(end, insertAt);
  const rest = insertAt < from
    ? markdown.slice(insertAt, from) + markdown.slice(end)
    : markdown.slice(insertAt);
  /** 末尾原本没有空行时补足块边界，避免相邻标题和围栏粘连。 */
  function separate(text: string) {
    return !text || text.endsWith(eol + eol) ? text : text + (text.endsWith(eol) ? eol : eol + eol);
  }
  const result = separate(before) + (rest ? separate(moved) : moved) + rest;
  return result === markdown ? null : result;
}
