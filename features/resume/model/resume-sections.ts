import { markdownAlignmentBlock } from "../markdown/alignment";

export interface ResumeSection {
  title: string;
  level: 1 | 2;
  start: number;
  headingEnd: number;
  end: number;
  line: number;
  group: number;
}

export function getSectionTagTitle(title: string) {
  const text = title.normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "");
  return Array.from(text).slice(0, 4).join("") || "章节";
}

/** 顶层标题形成章节，移动章节时一并保留其对齐围栏；代码和双栏中的标题不形成章节。 */
export function getResumeSections(markdown: string): ResumeSection[] {
  const sections: ResumeSection[] = [];
  const alignedStarts = new Map<number, number>();
  for (const match of markdown.matchAll(new RegExp(markdownAlignmentBlock, "gm"))) {
    const headingPosition = match.index + match[0].indexOf("\n\n") + 2;
    alignedStarts.set(headingPosition, match.index);
  }
  let fence: { character: string; length: number } | null = null;
  let layout = false;
  let comment = false;
  let group = -1;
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
    const heading = /^ {0,3}(#{1,2})(?:[ \t]+(.*)|[ \t]*)$/.exec(text);
    if (!heading) continue;
    const headingStart = match.index;
    const start = alignedStarts.get(headingStart) ?? headingStart;
    const level = heading[1].length as 1 | 2;
    if (level === 1) group = start;
    if (sections.length) sections[sections.length - 1].end = start;
    sections.push({
      title:
        (heading[2] || "")
          .replace(/[ \t]+#+[ \t]*$/, "")
          .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
          .replace(/(?<!\\)[*_`]/g, "")
          .replace(/\\([\\`*_{}\[\]()#+.!|>~-])/g, "$1")
          .trim() || "未命名章节",
      level,
      start,
      headingEnd: headingStart + text.length,
      end: markdown.length,
      line: lineNumber,
      group,
    });
  }
  return sections;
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
