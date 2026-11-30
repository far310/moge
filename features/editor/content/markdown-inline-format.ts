import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState, Transaction, type ChangeSpec } from "@codemirror/state";
import { readResumeColorTag, resumeTextColors } from "@/features/resume/markdown/text-colors";
import { readResumeFontTag } from "@/features/resume/markdown/text-fonts";
import { readResumeTextSizeTag } from "@/features/resume/markdown/text-size";

/** 工具栏支持的行内格式，读入时也识别旧的下划线和高亮语法。 */
export type MarkdownInlineKind = "bold" | "italic" | "underline" | "strike" | "code" | "text" | "highlight" | "size";

type Range = { from: number; to: number };
type Pair = Range & { open: Range; close: Range; kind: MarkdownInlineKind | "font" | "link" | "html" };
type InlineBlock = Range & { pairs: Pair[] };

/** 从 CodeMirror 语法树提取正文和成对标记。围栏、代码和 HTML 块不作为格式化目标。 */
function readInlineBlocks(state: EditorState, from: number, to: number) {
  const tree = ensureSyntaxTree(state, Math.min(state.doc.length, state.doc.lineAt(to).to + 1), 40);
  const blocks: InlineBlock[] = [];
  if (!tree) return blocks;
  tree.iterate({ from, to, enter(ref) {
    if (!/^(Paragraph|ATXHeading[1-6]|SetextHeading[12]|Task|TableCell)$/.test(ref.name)) return;
    const node = ref.node;
    const pairs: Pair[] = [];
    const openings: { tag: string; range: Range; kind: Pair["kind"] }[] = [];
    const skip: Range[] = [];
    let start = node.from;
    let end = node.to;
    node.cursor().iterate((child) => {
      const { from, to, name } = child;
      const value = state.sliceDoc(from, to);
      if (name === "HeaderMark" || name === "TaskMarker") {
        if (from === start) start = to;
        else if (to === end) end = from;
      }
      const kind = name === "StrongEmphasis" ? "bold" : name === "Emphasis" ? "italic"
        : name === "Strikethrough" ? "strike" : name === "InlineCode" ? "code"
        : name === "Link" || name === "Image" ? "link" : undefined;
      if (kind) {
        const first = child.node.firstChild;
        const last = child.node.lastChild;
        if (first && last && first.to < last.from) {
          const closing = kind === "link" ? child.node.getChildren("LinkMark")[1] : last;
          if (closing) pairs.push({ from, to, open: { from, to: first.to }, close: { from: closing.from, to }, kind });
        }
        if (kind === "code") {
          skip.push({ from, to });
          return false;
        }
      }
      if (name === "Escape") skip.push({ from, to });
      if (name !== "HTMLTag") return;
      skip.push({ from, to });
      const tag = /^<(\/?)([a-z][\w-]*)(?=[\s/>])/i.exec(value);
      if (!tag || /^(br|img|hr|input|wbr)$/i.test(tag[2])) return false;
      const nameLower = tag[2].toLowerCase();
      if (!tag[1]) {
        const color = readResumeColorTag(value);
        const format = color ? color.tag === "span" ? "text" : "highlight"
          : readResumeTextSizeTag(value) ? "size" : readResumeFontTag(value) ? "font"
          : nameLower === "u" ? "underline" : "html";
        openings.push({ tag: nameLower, range: { from, to }, kind: format });
      } else if (openings.at(-1)?.tag === nameLower) {
        const opening = openings.pop()!;
        pairs.push({ from: opening.range.from, to, open: opening.range, close: { from, to }, kind: opening.kind });
      }
      return false;
    });
    // Lezer 没有项目历史语法，使用与 Tiptap 一致的单行边界识别旧标记。
    for (const match of state.sliceDoc(start, end).matchAll(/\+\+[^+\n]+\+\+|==[^=\n]+==/g)) {
      const from = start + match.index;
      const to = from + match[0].length;
      const open = { from, to: from + 2 };
      const close = { from: to - 2, to };
      if (skip.some((range) => overlaps(range, open) || overlaps(range, close))) continue;
      pairs.push({ from, to, open, close, kind: match[0][0] === "+" ? "underline" : "highlight" });
    }
    blocks.push({ from: start, to: end, pairs });
    return false;
  } });
  return blocks;
}

/** 判断半开区间是否相交，共用边界的两个范围可以独立编辑。 */
function overlaps(a: Range, b: Range) {
  return a.from < b.to && b.from < a.to;
}

/** 从选区中扣除标记或已覆盖的范围，保留剩余的连续片段。 */
function subtractRanges(range: Range, exclusions: Range[]) {
  const result: Range[] = [];
  let start = range.from;
  for (const cut of exclusions.filter((cut) => overlaps(range, cut)).sort((a, b) => a.from - b.from)) {
    if (start < cut.from) result.push({ from: start, to: cut.from });
    start = Math.max(start, cut.to);
  }
  if (start < range.to) result.push({ from: start, to: range.to });
  return result;
}

/** 删除碰到一半行内标记时一并移除配对标记，所选正文照常删除。 */
export function protectInlineDelete(transaction: Transaction) {
  if (!transaction.docChanged || !transaction.isUserEvent("delete")) return transaction;
  const state = transaction.startState;
  const deletions: Range[] = [];
  transaction.changes.iterChanges((from, to, _newFrom, _newTo, inserted) => {
    if (to > from && !inserted.length) deletions.push({ from, to });
  });
  if (!deletions.length) return transaction;
  const blocks = readInlineBlocks(state, deletions[0].from, deletions.at(-1)!.to);
  const added: Range[] = [];
  for (const { pairs } of blocks) {
    for (const { open, close, kind } of pairs) {
      if (kind === "link" || kind === "html") continue;
      if (!deletions.some((range) => overlaps(range, open) || overlaps(range, close)
        || (range.from <= open.to && range.to >= close.from))) continue;
      if ([open, close].every((mark) => deletions.some((range) => range.from <= mark.from && range.to >= mark.to))) continue;
      added.push(open, close);
    }
  }
  if (!added.length) return transaction;
  const merged: Range[] = [];
  for (const range of [...deletions, ...added].sort((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to);
    else merged.push({ ...range });
  }
  const changes = state.changes(merged);
  return {
    changes,
    selection: state.selection.map(changes),
    scrollIntoView: true,
    userEvent: "delete",
  };
}

/** 读取行内格式覆盖情况，选区端点处的标签和空白不计入正文。 */
function readFormatCoverage(state: EditorState, range: InlineBlock, kind: MarkdownInlineKind) {
  const markers = range.pairs.flatMap(({ open, close }) => [open, close]);
  const parts = subtractRanges(range, markers).filter(({ from, to }) => state.sliceDoc(from, to).trim());
  const same = range.pairs.filter((pair) => pair.kind === kind && (range.from === range.to
    ? pair.open.to <= range.from && range.to <= pair.close.from
    : parts.some((part) => overlaps(part, { from: pair.open.to, to: pair.close.from }))));
  const covered = same.map(({ open, close }) => ({ from: open.to, to: close.from }));
  return {
    same,
    hasText: parts.length > 0 || range.from === range.to,
    active: same.length > 0 && parts.every((part) =>
      subtractRanges(part, covered).every(({ from, to }) => !state.sliceDoc(from, to).trim())),
  };
}

/** 返回同一选区的格式开关和统一色值，混合颜色不高亮任一色块。 */
export function markdownInlineStatus(state: EditorState) {
  const { from, to } = state.selection.main;
  const blocks = readInlineBlocks(state, from, to).map((block) => ({
    ...block, from: Math.max(from, block.from), to: Math.min(to, block.to),
  })).filter((block) => block.from <= block.to && (from === to || block.from < block.to));
  const read = (kind: MarkdownInlineKind) => {
    const coverage = blocks.map((block) => readFormatCoverage(state, block, kind)).filter(({ hasText }) => hasText);
    return { active: coverage.length > 0 && coverage.every(({ active }) => active), pairs: coverage.flatMap(({ same }) => same) };
  };
  /** 只报告整个选区一致的属性值，旧版等号高亮对应默认黄色。 */
  function value(kind: "text" | "highlight" | "size") {
    const { active, pairs } = read(kind);
    if (!active) return { present: pairs.length > 0, value: undefined };
    const values = new Set(pairs.map(({ open }) => {
      const tag = state.sliceDoc(open.from, open.to);
      if (kind === "size") return readResumeTextSizeTag(tag);
      if (kind === "highlight" && tag === "==") {
        return resumeTextColors.find(({ key }) => key === "yellow")?.background;
      }
      return readResumeColorTag(tag)?.color;
    }));
    return { present: true, value: values.size === 1 ? values.values().next().value : undefined };
  }
  const size = value("size").value;
  const text = value("text");
  const highlight = value("highlight");
  return {
    bold: read("bold").active, italic: read("italic").active, underline: read("underline").active,
    strike: read("strike").active, code: read("code").active, size: typeof size === "number" ? size : undefined,
    text: typeof text.value === "string" ? text.value : undefined, hasTextColor: text.present,
    highlight: typeof highlight.value === "string" ? highlight.value : undefined, hasHighlight: highlight.present,
  };
}

/** 在块内应用或移除格式，返回一次事务所需的编辑与映射后的选区。 */
export function formatMarkdownSelection(
  state: EditorState, kind: MarkdownInlineKind, opening: string, closing: string, fallback: string,
) {
  const { from, to } = state.selection.main;
  const blocks = readInlineBlocks(state, from, to);
  const edits: ChangeSpec[] = [];
  const ranges: (Range & { pairs: Pair[] })[] = [];
  let placeholder = false;
  if (from === to) {
    const existing = blocks.flatMap(({ pairs }) => pairs)
      .filter((pair) => pair.kind === kind && pair.open.to <= from && from <= pair.close.from)
      .sort((a, b) => (a.to - a.from) - (b.to - b.from))[0];
    if (existing) ranges.push({ from, to, pairs: [existing] });
    else if (opening && (blocks.some((block) => block.from <= from && from <= block.to)
      || !state.doc.lineAt(from).text.trim())) {
      edits.push({ from, insert: opening + fallback + closing });
      placeholder = true;
    }
  } else {
    for (const block of blocks) {
      const first = Math.max(from, block.from);
      const last = Math.min(to, block.to);
      if (first >= last) continue;
      let offset = first;
      // 按行写入标记，保留软换行、列表缩进及项目结构标记。
      for (const line of state.sliceDoc(first, last).split("\n")) {
        const text = line.trim();
        if (text && !/^:::/.test(text)) {
          const start = offset + line.length - line.trimStart().length;
          ranges.push({ from: start, to: start + text.length, pairs: block.pairs });
        }
        offset += line.length + 1;
      }
    }
  }
  const targets = ranges.map((range) => readFormatCoverage(state, range, kind));
  const colorOrSize = kind === "text" || kind === "highlight" || kind === "size";
  const toggleOff = !opening || (!colorOrSize && targets.length > 0 && targets.every(({ active }) => active));
  const changedPairs = new Set<Pair>();
  for (const [index, range] of ranges.entries()) {
    const { same, active } = targets[index];
    for (const pair of same) {
      if (changedPairs.has(pair) || (!toggleOff && !colorOrSize)) continue;
      changedPairs.add(pair);
      edits.push({ ...pair.open, insert: toggleOff ? "" : opening }, { ...pair.close, insert: toggleOff ? "" : closing });
    }
    if (toggleOff || active) continue;
    // 混合选区中的已有格式保留，未覆盖部分按原来的正文边界补齐。
    const gaps = subtractRanges(range, same);
    for (const gap of gaps) wrap(gap, range.pairs);
  }
  /** 边界落在一半标记内时扩到整对，避免生成交叉标记。 */
  function wrap(range: Range, pairs: Pair[]) {
    const text = state.sliceDoc(range.from, range.to);
    let start = range.from + text.length - text.trimStart().length;
    let end = range.to - (text.length - text.trimEnd().length);
    if (start >= end) return;
    for (let changed = true; changed;) {
      changed = false;
      for (const pair of pairs) {
        if (pair.open.to <= start && end <= pair.close.from && !["html", "code", "link"].includes(pair.kind)) continue;
        if (!overlaps({ from: start, to: end }, pair)) continue;
        const nextStart = Math.min(start, pair.from);
        const nextEnd = Math.max(end, pair.to);
        changed ||= nextStart !== start || nextEnd !== end;
        start = nextStart;
        end = nextEnd;
      }
    }
    edits.push({ from: start, insert: opening }, { from: end, insert: closing });
  }
  if (!edits.length) return null;
  const changes = state.changes(edits);
  const entireBlocks = ranges.length > 1 || (from < to && blocks.some((block) => from <= block.from && block.to <= to));
  return {
    changes,
    from: placeholder ? from + opening.length : changes.mapPos(from, entireBlocks ? -1 : 1),
    to: placeholder ? from + opening.length + fallback.length
      : changes.mapPos(to, entireBlocks ? 1 : -1),
  };
}
