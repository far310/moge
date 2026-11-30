import { ensureSyntaxTree } from "@codemirror/language";
import { Annotation, EditorState, Prec, StateField, type Transaction, type TransactionSpec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdownAlignmentClosing, markdownAlignmentOpening } from "@/features/resume/markdown/alignment";
import { parallelLayoutLanguage } from "@/features/resume/markdown/parallel-layout";
import { skillProgressLanguage } from "@/features/resume/markdown/skill-progress";
import { resumeTableLanguage } from "@/features/resume/markdown/table";

/** 围栏范围保留首尾行，单独删除其中任一标记会破坏对应的排版。 */
type Range = { from: number; to: number };
/** 将需要保护的围栏行映射到可整体选中的范围。 */
type Fence = Range & { markers: Range[] };
/** 扫描尚未闭合的围栏及已识别的分栏标记。 */
type OpenFence = { end: string; markers: Range[] };

/** 这些围栏存放简历结构数据，普通代码围栏保持原生编辑。 */
const versionedLanguages = [parallelLayoutLanguage, skillProgressLanguage, resumeTableLanguage];

/** 识别完整的简历围栏，跳过普通代码示例和 HTML 注释。 */
function readFences(transaction: Transaction): Fence[] {
  const state = transaction.startState;
  const doc = state.doc;
  const tree = ensureSyntaxTree(state, doc.length, 35);
  if (!tree) return [];
  const ignored = new Map<number, number>();
  const fences: Fence[] = [];
  tree.iterate({ enter(node) {
    if (!["FencedCode", "CodeBlock", "HTMLBlock", "CommentBlock"].includes(node.name)) return;
    const first = doc.lineAt(node.from);
    const last = doc.lineAt(node.to);
    ignored.set(first.number, last.number);
    if (node.name === "FencedCode" && first.number < last.number
      && versionedLanguages.some((language) => first.text.trim() === "\`\`\`" + language)
      && last.text.trim() === "\`\`\`") {
      fences.push({ from: first.from, to: last.to, markers: [first, last] });
    }
    return false;
  } });
  const open: OpenFence[] = [];
  for (let number = 1; number <= doc.lines; number++) {
    const skip = ignored.get(number);
    if (skip !== undefined) {
      number = skip;
      continue;
    }
    const line = doc.line(number);
    const marker = /^:::[ \t]*([\w-]*)[ \t]*$/.exec(line.text)?.[1];
    const current = open.at(-1);
    if (current && (marker === current.end || (current.end === "endalign" && markdownAlignmentClosing.test(line.text)))) {
      open.pop();
      const start = current.markers[0];
      // 对齐围栏需要在正文前后留空行，换行也属于结构。
      let opening = start;
      let closing: Range = line;
      if (current.end === "endalign") {
        const startLine = doc.lineAt(start.from).number;
        if (number <= startLine + 3) continue;
        const leadingBlank = doc.line(startLine + 1);
        const trailingBlank = doc.line(number - 1);
        if (leadingBlank.length || trailingBlank.length) continue;
        opening = { from: start.from, to: leadingBlank.to };
        closing = { from: trailingBlank.from, to: line.to };
      }
      fences.push({ from: start.from, to: line.to, markers: [opening, ...current.markers.slice(1), closing] });
    } else if (marker === "column-left" || marker === "column-right") {
      if (current?.end === "end-columns") current.markers.push(line);
    } else if (marker === "" && current?.end === "end-columns" && current.markers.length === 1) {
      // 兼容只有左栏的早期双栏围栏。
      open.pop();
      fences.push({ from: current.markers[0].from, to: line.to, markers: [...current.markers, line] });
    } else {
      const end = marker === "left" || marker === "right" ? ""
        : marker === "columns" ? "end-columns"
        : marker === "columns-flow" ? "end-columns-flow"
        : markdownAlignmentOpening.test(line.text) ? "endalign" : undefined;
      if (end !== undefined) open.push({ end, markers: [line] });
    }
  }
  return fences;
}

/** 删除碰到部分围栏时先选中整块；正文字符、完整选区及撤销保留 CodeMirror 原生语义。 */
function protectMarkdownDelete(transaction: Transaction): Transaction | TransactionSpec {
  if (!transaction.docChanged || !transaction.isUserEvent("delete")) return transaction;
  const doc = transaction.startState.doc;
  // 普通文档及块内逐字删除不需要重新扫描围栏。
  let nearFence = false;
  transaction.changes.iterChangedRanges((from, to) => {
    const start = doc.lineAt(from).from;
    const end = doc.lineAt(to).to;
    nearFence ||= /^:::|^ {0,3}`{3,}/m.test(doc.sliceString(start, end));
    // 对齐围栏的空行也参与分隔；临近空行时检查前后两行。
    if (nearFence) return;
    const first = doc.lineAt(from).number;
    const last = doc.lineAt(to).number;
    nearFence ||= /^::: (?:align=|endalign)/m.test(doc.sliceString(doc.line(Math.max(1, first - 1)).from, doc.line(Math.min(doc.lines, last + 1)).to));
  });
  if (!nearFence) return transaction;
  const fences = readFences(transaction);
  let protectedRange: Range | undefined;
  transaction.changes.iterChangedRanges((from, to) => {
    for (const fence of fences) {
      if (from <= fence.from && to >= fence.to) continue;
      if (!fence.markers.some((marker) => from <= marker.to && to >= marker.from)) continue;
      protectedRange = {
        from: Math.min(protectedRange?.from ?? fence.from, fence.from),
        to: Math.max(protectedRange?.to ?? fence.to, fence.to),
      };
    }
  });
  // 只选中受影响的结构，避免把原本试图删掉的正文字符带入下一次删除。
  if (!protectedRange) return transaction;
  return {
    annotations: protectedSelection.of(true),
    selection: {
      anchor: protectedRange.from,
      head: protectedRange.to,
    },
    scrollIntoView: true,
  };
}

/** 自动框选是独立的选区事务，长按键盘时不能立即把框选的结构清空。 */
const protectedSelection = Annotation.define<boolean>();
const selectedFence = StateField.define<boolean>({
  create: () => false,
  update: (selected, transaction) => transaction.annotation(protectedSelection)
    ?? (selected && !transaction.selection && !transaction.docChanged),
});

/** 挂载源码删除保护，用户松开键后再次按下即可删除已选中的围栏。 */
export const markdownStructuredDelete = [
  selectedFence,
  EditorState.transactionFilter.of(protectMarkdownDelete),
  Prec.highest(EditorView.domEventHandlers({
    keydown: (event, view) => event.repeat && (event.key === "Delete" || event.key === "Backspace")
      && view.state.field(selectedFence),
  })),
];
