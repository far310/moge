import { isResumeIconName } from "../config/icon-names";
import { resumeHeaderMarker, sidebarHeadingMarker } from "../markdown/section-column";
import { findColumnBlocks, formatColumnBlock } from "../markdown/columns";
import { markdownAlignmentBlock } from "../markdown/alignment";
import { readResumeColorTag } from "../markdown/text-colors";
import { readResumeTextSizeTag } from "../markdown/text-size";
import { readResumeFontTag } from "../markdown/text-fonts";

/** 章节的源码范围与版式信息。栏内章节记录所属栏的正文边界。 */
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
  column?: { start: number; end: number; blockStart: number; side?: "left" | "right" };
}

export function getSectionTagTitle(title: string) {
  const text = title.normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "");
  return Array.from(text).slice(0, 4).join("") || "章节";
}

/** 提取章节名时，只移除成对的简历行内样式标签，保留文字和原稿偏移。 */
function stripSectionInlineFormats(source: string) {
  // 转义和行内代码先作为整体匹配，避免把其中的字面标签误识别为样式。
  const boundaries = /\\[\s\S]|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|<\/?(?:span|mark|u)\b[^>]*>/g;
  const openings: { tag: "span" | "mark" | "u"; offset: number }[] = [];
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
        (readResumeFontTag(value) || readResumeTextSizeTag(value) ? "span" : value === "<u>" ? "u" : undefined);
      if (tag) openings.push({ tag, offset: index });
    }
  }
  return source.replace(
    boundaries,
    (value: string, _codeFence: string | undefined, offset: number) =>
      pairedOffsets.has(offset) ? "" : value,
  );
}

/** 扫描顶层标题和页眉边界，跳过代码、普通注释和所有栏内标题。 */
function* scanResumeHeadings(markdown: string) {
  let fence: { character: string; length: number } | null = null;
  let layout = false;
  let comment = false;
  let line = 0;
  let column = 0;
  const columns = findColumnBlocks(markdown);
  for (const match of markdown.matchAll(/[^\n]*(?:\n|$)/g)) {
    const raw = match[0];
    if (!raw) break;
    const text = raw.replace(/\r?\n$/, "");
    const lineNumber = line++;
    // 顶层章节用于纸面分节，必须完整保留双栏围栏。
    while (columns[column] && columns[column].end <= match.index) column++;
    if (columns[column] && columns[column].start <= match.index) continue;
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
    // 只跳过已知图标；转义文本和行内代码仍保留在目录名称中。
    .replace(/\\[\s\S]|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|icon:([a-z0-9_-]+)/gi,
      (raw, _codeFence, name?: string) => name && isResumeIconName(name.toLowerCase()) ? "" : raw)
    .replace(/(?<!\\)[*_`]/g, "")
    .replace(/\\([\\`*_{}\[\]()#+.!|>~-])/g, "$1")
    .trim() || "未命名章节";
}

/** 一级、二级标题形成顶层章节，移动整章时保留对齐围栏与下属内容。 */
export function getResumeSections(markdown: string): ResumeSection[] {
  const sections: ResumeSection[] = [];
  const alignedStarts = new Map<number, number>();
  for (const match of markdown.matchAll(new RegExp(markdownAlignmentBlock, "gm"))) {
    // 无论原稿使用何种换行，空行之后都是对齐块的正文起点。
    const headingPosition = match.index + match[0].indexOf("\n", match[0].indexOf("\n") + 1) + 1;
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

/** 读取编辑器章节导航，按原稿顺序合并顶层和各栏标题，栏内范围止于栏尾。 */
export function getResumeOutline(markdown: string): ResumeSection[] {
  const sections = getResumeSections(markdown);
  for (const block of findColumnBlocks(markdown)) {
    const lanes = block.kind === "flow" ? [block.content] : [
      { ...block.left, side: "left" as const }, { ...block.right, side: "right" as const },
    ];
    for (const lane of lanes) {
      const { start, text } = lane;
      const column = { start, end: start + text.length, blockStart: block.start, side: "side" in lane ? lane.side : undefined };
      for (const section of getResumeSections(text)) {
        sections.push({
          ...section, column,
          start: start + section.start,
          headingEnd: start + section.headingEnd,
          end: start + section.end,
          group: section.group < 0 ? -1 : start + section.group,
        });
      }
    }
  }
  sections.sort((left, right) => left.start - right.start);
  // 顺序扫描行分隔，避免给每个双栏标题重复统计整段前缀。
  const breaks = markdown.matchAll(/\n/g);
  let nextBreak = breaks.next().value;
  let line = 0;
  for (const section of sections) {
    while (nextBreak && nextBreak.index < section.start) {
      line++;
      nextBreak = breaks.next().value;
    }
    section.line = line;
    // 对齐围栏是章节移动起点，行号仍指向实际标题。
    if (markdown.startsWith("::: align=", section.start)) section.line += 2;
  }
  return sections;
}

/** 一个二级章节内可独立拖动的三级标题及其正文范围，偏移相对于传入的整章源码。 */
export function getResumeSubsections(chapter: string) {
  const blocks: { title: string; start: number; end: number }[] = [];
  const aligned = [...chapter.matchAll(new RegExp(markdownAlignmentBlock, "gm"))];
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

/** 只接受同一个正文容器和页眉分组内的二级章节排序。 */
export function canMoveSection(
  sections: ResumeSection[],
  from: number,
  to: number,
) {
  return (
    from !== to &&
    sections[from]?.level === 2 &&
    sections[to]?.level === 2 &&
    sections[from].column?.start === sections[to].column?.start &&
    sections[from].group === sections[to].group
  );
}

/** 在局部正文内重排顶层章节，保留其他正文和分隔空行。 */
function moveLocalSection(markdown: string, from: number, to: number) {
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

/** 按编辑器章节索引移动整章，栏内移动只替换该栏正文。 */
export function moveResumeSection(markdown: string, from: number, to: number) {
  const outline = getResumeOutline(markdown);
  if (!canMoveSection(outline, from, to)) return null;
  const source = outline[from];
  const target = outline[to];
  const { start, end } = source.column ?? { start: 0, end: markdown.length };
  const text = markdown.slice(start, end);
  const local = getResumeSections(text);
  const result = moveLocalSection(text,
    local.findIndex((section) => start + section.start === source.start),
    local.findIndex((section) => start + section.start === target.start),
  );
  if (!result) return null;
  const updated = markdown.slice(0, start) + result.markdown + markdown.slice(end);
  const section = getResumeOutline(updated).find((entry) => entry.start === start + result.section.start);
  return section ? { markdown: updated, section } : null;
}

/** 在选中章节结束处插入二级标题，栏内章节的新标题写在结束围栏之前。 */
export function addResumeSection(
  markdown: string,
  title: string,
  after: number,
) {
  const sections = getResumeOutline(markdown);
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

/** 把一组连续章节写入独立双栏，保留正文和对齐围栏，仅清除旧侧栏标记。 */
export function formatResumeSectionColumns(markdown: string, left: ResumeSection[], right: ResumeSection[], boundary: number) {
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  /** 从原稿取各章文本；双栏之外的内容由调用方保留。 */
  function renderLane(items: ResumeSection[]) {
    return items.map((section) => {
      const heading = markdown.slice(section.start, section.headingEnd);
      const clean = section.sidebar ? heading.trimEnd().slice(0, -sidebarHeadingMarker.length) : heading;
      return (clean + markdown.slice(section.headingEnd, Math.min(section.end, boundary))).trimEnd();
    }).join(eol + eol);
  }
  return formatColumnBlock(renderLane(left), renderLane(right), eol);
}

/** 让纸面章节换栏写入可编辑双栏；同栏排序沿用原有章节范围。 */
export function placeResumeSection(
  markdown: string,
  from: number,
  side: "left" | "right",
  target?: number,
  after = false,
) {
  const sections = getResumeSections(markdown);
  const source = sections.find((section) => section.start === from);
  if (!source) {
    const column = getResumeOutline(markdown).find((section) => section.start === from)?.column;
    return column?.side ? placeResumeColumnSection(markdown, column.blockStart, from, side, target, after) : null;
  }
  if (source.level !== 2 || from === target) return null;
  const right = side === "right";
  const group = sections.filter((section) => section.level === 2 && section.group === source.group);
  const destination = group.find((section) => section.start === target);
  if (target !== undefined && (!destination || !!destination.sidebar !== right)) return null;
  if (!destination && !!source.sidebar === right) return null;

  if (!!source.sidebar !== right) {
    // 已有双栏是独立正文块。只转换源章节所在的连续范围，避免围栏嵌套或吞掉后续区块。
    const columns = findColumnBlocks(markdown);
    const before = columns.findLast((block) => block.end <= from)?.end ?? 0;
    const boundary = columns.find((block) => block.start > from)?.start ?? markdown.length;
    const run = group.filter((section) => section.start >= before && section.start < boundary);
    if (destination && !run.includes(destination)) return null;
    const left = run.filter((section) => section !== source && !section.sidebar);
    const rightLane = run.filter((section) => section !== source && section.sidebar);
    const lane = right ? rightLane : left;
    lane.splice(destination ? lane.indexOf(destination) + Number(after) : lane.length, 0, source);
    const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
    const end = Math.min(run.at(-1)!.end, boundary);
    return markdown.slice(0, run[0].start) + formatResumeSectionColumns(markdown, left, rightLane, boundary)
      + (end < markdown.length ? eol + eol : "") + markdown.slice(end);
  }

  const insertAt = destination ? (after ? destination.end : destination.start) : from;
  if (insertAt >= from && insertAt <= source.end) return null;
  return movePaperBlock(markdown, from, source.end, insertAt, markdown.slice(from, source.end));
}

/** 在同一独立双栏内移动整个章节，保留栏首正文与章节下的所有块。 */
export function placeResumeColumnSection(markdown: string, group: number, from: number, side: "left" | "right", target?: number, after = false) {
  if (from === target) return null;
  const block = findColumnBlocks(markdown).find((entry) => entry.start === group);
  if (block?.kind !== "two") return null;
  const outline = getResumeOutline(markdown).filter((section) => section.level === 2 && section.column?.blockStart === group);
  const source = outline.find((section) => section.start === from);
  const destination = outline.find((section) => section.start === target && section.column?.side === side);
  if (!source?.column?.side || (target !== undefined && !destination)) return null;
  const lane = block[side];
  const insertAt = destination ? (after ? destination.end : destination.start) : lane.start + lane.text.length;
  if (insertAt >= from && insertAt <= source.end) return null;
  return movePaperBlock(markdown, from, source.end, insertAt, markdown.slice(from, source.end));
}

/** 移动三级标题及其正文，落到二级章节时追加到该章末尾。 */
export function placeResumeSubsection(markdown: string, from: number, target: number, after = false, intoChapter = false) {
  if (from === target) return null;
  const sections = getResumeOutline(markdown);
  /** 校验纸面偏移仍对应二级章节内的三级标题，避免提交过期落点。 */
  function findParent(offset: number) {
    return sections.findLast((section) => section.level === 2 && section.start <= offset && offset < section.end);
  }
  const sourceParent = findParent(from);
  const targetParent = findParent(target);
  if (!sourceParent || !targetParent || sourceParent.column?.blockStart !== targetParent.column?.blockStart
    || sourceParent.group !== targetParent.group) return null;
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

/** 移动不重叠的原稿范围，必要时补空行；页眉标题移走时可在原位留下锚点。 */
export function movePaperBlock(markdown: string, from: number, end: number, insertAt: number, moved: string, sourceReplacement = "") {
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  const before = insertAt < from
    ? markdown.slice(0, insertAt)
    : markdown.slice(0, from) + sourceReplacement + markdown.slice(end, insertAt);
  const rest = insertAt < from
    ? markdown.slice(insertAt, from) + sourceReplacement + markdown.slice(end)
    : markdown.slice(insertAt);
  /** 末尾原本没有空行时补足块边界，避免相邻标题和围栏粘连。 */
  function separate(text: string) {
    return !text || text.endsWith(eol + eol) ? text : text + (text.endsWith(eol) ? eol : eol + eol);
  }
  const result = separate(before) + (rest ? separate(moved) : moved) + rest;
  return result === markdown ? null : result;
}
