import { ensureSyntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { documentSchema, markdownManager } from "@/features/editor/collaboration/collaboration-schema";
import { listItemRewrite } from "./suggestion";
import { selectionPart, selectionPayload, type SelectionPart } from "./selection-parts";

/** 源码选区中的正文范围，保留原行及其列表信息以供预览。 */
type SourcePart = SelectionPart & { inList: boolean };

/** 遍历语法树，保留标记、链接目标、图标、换行和布局围栏，只取选区内的可编辑文字。 */
export function readMarkdownSelection(state: EditorState) {
  const { from, to } = state.selection.main;
  if (from === to) return null;
  const doc = state.doc;
  const tree = ensureSyntaxTree(state, Math.min(doc.length, doc.lineAt(to).to + 1), 40);
  const groups: SourcePart[][] = [];
  tree?.iterate({ from, to, enter(block) {
    if (!/^(Paragraph|ATXHeading[1-6]|SetextHeading[12]|TableCell|Task)$/.test(block.name)) return;
    const start = Math.max(from, block.from);
    const end = Math.min(to, block.to);
    if (start >= end) return false;
    const excluded: { from: number; to: number }[] = [];
    let inList = false;
    for (let parent = block.node.parent; parent; parent = parent.parent) if (parent.name === "ListItem") inList = true;
    block.node.cursor().iterate((node) => {
      if (/^(InlineCode|Image|Autolink|URL|LinkTitle|HTMLTag|Comment|ProcessingInstruction|Escape|Entity|HardBreak|TaskMarker)$/.test(node.name) || node.name.endsWith("Mark")) {
        excluded.push({ from: node.from, to: node.to });
        return false;
      }
    });
    // 历史下划线和高亮标记仍可读取；CodeMirror 的通用 Markdown 树未注册这些语法。
    const source = doc.sliceString(block.from, block.to);
    for (const match of source.matchAll(/\+\+[^+\n]+\+\+|==[^=\n]+==/g)) {
      const open = block.from + match.index;
      const close = open + match[0].length - 2;
      excluded.push({ from: open, to: open + 2 }, { from: close, to: close + 2 });
    }
    excluded.sort((a, b) => a.from - b.from);
    let markerIndex = 0;
    for (let number = doc.lineAt(start).number; number <= doc.lineAt(end).number; number++) {
      const line = doc.line(number);
      if (/^\s*:::/.test(line.text)) continue;
      const limit = Math.min(end, line.to);
      let cursor = Math.max(start, line.from);
      const group: SourcePart[] = [];
      /** 裁掉空白后记录文字区间；语法标记前后分别保留各自样式。 */
      function collect(until: number) {
        if (cursor >= until) return;
        const part = selectionPart(cursor, doc.sliceString(cursor, until));
        if (part) group.push({ ...part, inList });
      }
      // 同一块跨多行时沿用标记游标，避免每行重新扫描之前的标记。
      while (excluded[markerIndex] && excluded[markerIndex].from < limit) {
        const marker = excluded[markerIndex];
        if (marker.to > cursor) {
          collect(marker.from);
          cursor = marker.to;
        }
        if (marker.to > limit) break;
        markerIndex++;
      }
      collect(limit);
      if (group.length) groups.push(group);
    }
    return false;
  } });
  return { doc, from, to, parts: groups.flat(), ...selectionPayload(groups) };
}

/** 生成原位 CodeMirror 变更，新增正文对 Markdown 元字符转义。 */
export function markdownSelectionChanges(request: NonNullable<ReturnType<typeof readMarkdownSelection>>, values: readonly (string | undefined)[]) {
  return request.parts.flatMap(({ from, to, inList, text }, id) => {
    const value = values[id];
    if (!value || value === text) return [];
    const rewrite = inList && !request.blocks ? listItemRewrite(value) : value;
    if (!rewrite.trim()) return [];
    return [{ from, to, insert: rewrite.replace(/[!-/:-@\[-`{-~]/g, "\\$&") }];
  });
}

/** 写回前核对 Markdown 解析的节点、属性和样式，避免源码有额外的布局或表格语法。 */
export function preservesMarkdownSelectionStructure(original: string, candidate: string) {
  const schema = documentSchema();
  const manager = markdownManager();
  try {
    const before = schema.nodeFromJSON(manager.parse(original));
    const after = schema.nodeFromJSON(manager.parse(candidate));
    /** 文本内容可变，其余节点信息与子节点顺序必须一致。 */
    function matches(left: typeof before, right: typeof after): boolean {
      if (!left.sameMarkup(right) || left.childCount !== right.childCount) return false;
      for (let i = 0; i < left.childCount; i++) if (!matches(left.child(i), right.child(i))) return false;
      return !left.type.spec.code || left.textContent === right.textContent;
    }
    return matches(before, after);
  } catch {
    return false;
  }
}
