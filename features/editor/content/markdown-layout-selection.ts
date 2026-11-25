import { markdownLanguage } from "@codemirror/lang-markdown";
import { markdownHardBreakTag } from "@/features/resume/markdown/hard-break";
import { markdownAlignmentBlock } from "@/features/resume/markdown/alignment";
import { findColumnBlocks, formatColumnBlock } from "@/features/resume/markdown/columns";
import { readSkillProgress, skillProgressLanguage } from "@/features/resume/markdown/skill-progress";
import { getLayoutItems, splitLayout } from "@/features/resume/markdown/markdown";
import { getColumnWidthKey, resumeHeaderMarker } from "@/features/resume/markdown/section-column";
import { formatResumeSectionColumns, getResumeSections, type ResumeSection } from "@/features/resume/model/resume-sections";
import { chooseColumnSplit } from "./column-content";

// 这些语法需要保留完整边界。普通段落可以按源码换行拆分，列表可以从相邻项之间拆分。
const indivisibleNodes = new Set([
  "FencedCode", "CodeBlock", "Table", "HTMLBlock", "Blockquote", "ListItem",
  "Link", "Image", "InlineCode", "StrongEmphasis", "Emphasis", "Strikethrough",
]);

/** 将已选源码按实际换行尽量均分，在代码、表格或多行格式内部不切分。 */
export function splitMarkdownColumns(text: string): [string, string] {
  const tree = markdownLanguage.parser.parse(text);
  const separator = new RegExp(`\\r?\\n(?:[ \\t]*\\r?\\n)*|${markdownHardBreakTag.source}`, "gi");
  const first = text.search(/\S/);
  const end = text.trimEnd().length;
  const breaks = Array.from(text.matchAll(separator)).filter((match) => {
    const from = match.index;
    const to = from + match[0].length;
    if (from <= first || to >= end) return false;
    for (let node = tree.resolveInner(from, 1); node.parent; node = node.parent) {
      if (from > node.from && to < node.to && indivisibleNodes.has(node.name)) return false;
    }
    return true;
  });
  const split = breaks[Math.floor(breaks.length / 2)];
  if (!split) return [text, "右侧内容"];
  return [text.slice(0, split.index), text.slice(split.index + split[0].length)];
}

/** 扩展源码选区到完整 Markdown 块，保留原始正文、左右布局围栏及章节标题。 */
export function assignMarkdownToColumns(markdown: string, from: number, to: number) {
  const columns = findColumnBlocks(markdown);
  if (columns.some((block) => from < block.end && to > block.start)) return undefined;
  const before = columns.findLast((block) => block.end <= from)?.end ?? 0;
  const after = columns.find((block) => block.start >= to)?.start ?? markdown.length;
  const source = markdown.slice(before, after);
  // 代码示例中的左右围栏是字面量，屏蔽开头字符后再查找真正的布局，保留所有偏移。
  let layoutSource = source;
  markdownLanguage.parser.parse(source).iterate({
    enter(node) {
      if (node.name !== "FencedCode") return;
      const code = source.slice(node.from, node.to).replace(/^:::/gm, "___");
      layoutSource = layoutSource.slice(0, node.from) + code + layoutSource.slice(node.to);
      return false;
    },
  });
  const parts = splitLayout(layoutSource);
  const blocks = parts.flatMap((part, index) => {
    if (part.kind === "markdown") {
      return getLayoutItems(source.slice(part.start, part.start + part.content.length)).map((item) => {
        const body = markdownAlignmentBlock.exec(item.text)?.[2] ?? item.text;
        const nodeName = markdownLanguage.parser.parse(body).topNode.firstChild?.name;
        const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(nodeName ?? "")?.[1];
        return {
          start: before + part.start + item.start,
          end: before + part.start + item.end,
          weight: 24 + body.length,
          heading: heading ? Number(heading) : undefined,
          keepWithNext: heading !== undefined,
        };
      });
    }
    // 结束围栏属于当前布局，与下一块之间的换行留在选区之外。
    return [{
      start: before + part.start,
      end: before + part.end,
      weight: 24 + part.content.length,
      heading: undefined,
      keepWithNext: part.kind === "left" && parts[index + 1]?.kind === "right",
    }];
  });
  let first = blocks.findIndex((block) => block.end > from);
  let last = blocks.findLastIndex((block) => block.start < to);
  if (first < 0 || last < first) return undefined;
  // 选区边缘只覆盖旧布局的一侧时，补齐相邻的另一侧。
  if (first > 0 && blocks[first - 1].keepWithNext && blocks[first - 1].heading === undefined) first--;
  if (blocks[last].keepWithNext && blocks[last].heading === undefined) last++;
  const start = blocks[first].start;
  const end = blocks[last].end;
  if (markdown.slice(Math.min(from, start), Math.max(to, end)).includes(resumeHeaderMarker)) return undefined;
  const selected = blocks.slice(first, last + 1);
  const split = chooseColumnSplit(selected);
  return {
    start,
    end,
    left: markdown.slice(start, selected[split - 1].end),
    right: markdown.slice(selected[split]?.start ?? end, end),
  };
}

/** 光标位于已有块时从块后插入，避免把技能、代码或双栏围栏拆开。 */
export function parallelSourceInsertion(markdown: string, cursor: number) {
  const columns = findColumnBlocks(markdown).find(({ start, end }) => start <= cursor && cursor < end);
  if (columns) return columns.end;
  return getLayoutItems(markdown).find(({ start, end }) => start <= cursor && cursor < end)?.end ?? cursor;
}

/** 保留选区覆盖的完整正文和技能块，空白保留在布局围栏外。 */
export function assignMarkdownToParallel(markdown: string, from: number, to: number) {
  // 已有双栏的源码边界不能被这次替换切断，栏内排版可在可视化模式操作。
  if (findColumnBlocks(markdown).some((block) => from < block.end && to > block.start)) return;
  const blocks = getLayoutItems(markdown).filter(({ start, end }) => start < to && end > from);
  if (!blocks.length || markdown.slice(blocks[0].start, blocks.at(-1)!.end).includes(resumeHeaderMarker)) return;
  const items = blocks.map(({ text }) => text);
  if (!items.every((text) => {
    const body = markdownAlignmentBlock.exec(text)?.[2] ?? text;
    const skill = new RegExp("^```" + skillProgressLanguage + "\\r?\\n([\\s\\S]*?)\\r?\\n```$").exec(body);
    if (skill) return !!readSkillProgress(skill[1]);
    const child = markdownLanguage.parser.parse(body).topNode.firstChild;
    return child?.name === "Paragraph" && !child.nextSibling && !body.startsWith(":::");
  })) return;
  if (items.length === 1) items.push("");
  return { start: blocks[0].start, end: blocks.at(-1)!.end, items };
}

/** 选择双栏基础样式时，将未分栏的正文按页眉分组写入可编辑双栏。 */
export function applyMarkdownColumnStyle(markdown: string) {
  // 已经手动分配或经过旧版流排的原稿，按作者保存的栏位读取。
  if (findColumnBlocks(markdown).length) return markdown;
  const sections = getResumeSections(markdown);
  const groups = new Map<number, ResumeSection[]>();
  for (const section of sections) {
    if (section.level !== 2) continue;
    const group = groups.get(section.group);
    if (group) group.push(section);
    else groups.set(section.group, [section]);
  }
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  let next = markdown;
  if (!sections.length) {
    const result = assignMarkdownToColumns(markdown, 0, markdown.length);
    return result ? markdown.slice(0, result.start) + formatColumnBlock(result.left, result.right, eol) + markdown.slice(result.end) : markdown;
  }
  // 自后向前替换正文，页眉和各组的原稿偏移不受前面替换影响。
  for (const group of [...groups.values()].reverse()) {
    const { start } = group[0];
    const end = group[group.length - 1].end;
    const legacyRight = group.filter((section) => section.sidebar);
    if (legacyRight.length) {
      const left = group.filter((section) => !section.sidebar);
      next = next.slice(0, start) + formatResumeSectionColumns(markdown, left, legacyRight, end)
        + (end < markdown.length ? eol + eol : "") + next.slice(end);
      continue;
    }
    const result = assignMarkdownToColumns(markdown.slice(start, end), 0, end - start);
    if (result) {
      next = next.slice(0, start + result.start) + formatColumnBlock(result.left, result.right, eol)
        + next.slice(start + result.end);
    }
  }
  return next;
}

/** 应用双栏样式后，将已保存的布局比例重新对应到原稿位置。 */
export function remapColumnStyleWidths(before: string, after: string, widths: Record<string, number>) {
  /** 按原稿顺序读取成对左右布局，保留正文作为匹配依据，起点用于存储栏宽。 */
  function rows(text: string, start: number) {
    const parts = splitLayout(text);
    return parts.flatMap((part, index) => {
      const right = parts[index + 1];
      return part.kind === "left" && right?.kind === "right" ? [{
        signature: JSON.stringify([part.content.trim(), right.content.trim()]),
        start: start + part.contentStart,
        key: getColumnWidthKey("row", start + part.contentStart),
      }] : [];
    });
  }
  const blocks = findColumnBlocks(after);
  const updated = rows(after, 0).concat(blocks.flatMap((block) => block.kind === "two"
    ? rows(block.left.text, block.left.start).concat(rows(block.right.text, block.right.start)) : []));
  const positions = new Map<string, string[]>();
  for (const { signature, key } of updated.sort((a, b) => a.start - b.start)) {
    const keys = positions.get(signature);
    if (keys) keys.push(key);
    else positions.set(signature, [key]);
  }
  const original = rows(before, 0);
  const next = { ...widths };
  for (const { key } of original) delete next[key];
  for (const { signature, key } of original) {
    const position = positions.get(signature)?.shift();
    if (position !== undefined && widths[key] !== undefined) next[position] = widths[key];
  }
  // 每个有正文的页眉组按相同顺序生成双栏，旧章节栏的实例比例随该组迁移。
  const sections = getResumeSections(before).filter((section) => section.level === 2);
  if (sections.some((section) => section.sidebar)) {
    Array.from(new Set(sections.map((section) => section.group))).forEach((group, index) => {
      const key = getColumnWidthKey("section", group);
      const block = blocks[index];
      if (block && widths[key] !== undefined) {
        next[getColumnWidthKey("columns", block.start)] = widths[key];
        delete next[key];
      }
    });
  }
  return next;
}
