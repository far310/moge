import { Transform } from "@tiptap/pm/transform";
import { planExpansion } from "./expansion-write";
import { ensureSyntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { documentSchema, markdownManager } from "@/features/editor/collaboration/collaboration-schema";
import { listItemRewrite } from "./suggestion";
import { readResumeContext } from "./selection-context";
import { selectionPart, selectionPayload, type SelectionPart } from "./selection-parts";

/** 源码选区中的正文范围，保留原行及其列表信息以供预览。 */
type SourcePart = SelectionPart & {
  inList: boolean;
  blockStart: number;
  blockEnd: number;
  listItem?: { markerFrom: number; markerTo: number; end: number };
};

/** 遍历语法树，保留标记、链接目标、图标、换行和布局围栏，只取选区内的可编辑文字。 */
export function readMarkdownSelection(
  state: EditorState,
  { from, to }: { from: number; to: number } = state.selection.main,
) {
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
    let listItem: SourcePart["listItem"];
    for (let parent = block.node.parent; parent; parent = parent.parent) {
      if (parent.name !== "ListItem") continue;
      const marker = parent.getChild("ListMark");
      if (marker) listItem = { markerFrom: marker.from, markerTo: marker.to, end: parent.to };
      break;
    }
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
        if (part) group.push({ ...part, inList: !!listItem, blockStart: block.from, blockEnd: block.to, listItem });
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

/** 将完整 Markdown 快照按编辑器的语法解析，读取包括表格和分栏在内的正文。 */
export function readMarkdownResumeContext(source: string) {
  return readResumeContext(documentSchema().nodeFromJSON(markdownManager().parse(source)));
}

/** 生成原位 CodeMirror 变更，新增正文对 Markdown 元字符转义。 */
export function markdownSelectionChanges(request: NonNullable<ReturnType<typeof readMarkdownSelection>>, values: readonly (string | undefined)[]) {
  return request.parts.flatMap(({ from, to, inList, text }, id) => {
    const value = values[id];
    if (!value || value === text) return [];
    const rewrite = inList && !request.blocks ? listItemRewrite(value) : value;
    if (!rewrite.trim()) return [];
    return [{ from, to, insert: escapeMarkdownText(rewrite) }];
  });
}

/** 转义写入的纯文本，使建议中的标点不能引入 Markdown 结构。 */
function escapeMarkdownText(text: string) {
  return text.replace(/[!-/:-@\[-`{-~]/g, "\\$&");
}

/** 将源码选区定位到文档节点，再生成局部插入。候选源码必须还原同一份预期文档。 */
export function markdownExpansionChange(
  request: NonNullable<ReturnType<typeof readMarkdownSelection>>,
  additions: readonly string[],
) {
  const last = request.parts.at(-1);
  if (!last || !additions.length) return null;
  const source = request.doc.toString();
  const schema = documentSchema();
  const manager = markdownManager();
  /** 使用同一份编辑器 schema 解析原稿和候选源码。 */
  function parse(markdown: string) {
    return schema.nodeFromJSON(manager.parse(markdown));
  }
  /** 保住原有源码，只在指定位置写入与可视化编辑结果等价的内容。 */
  function insertAt(from: number, insert: string, expected: ReturnType<typeof parse>) {
    return parse(source.slice(0, from) + insert + source.slice(from)).eq(expected)
      ? { from, insert } : null;
  }

  try {
    const before = parse(source);
    // 在最后一段选中文字内加临时文本，用解析结果找到对应的真实节点。
    // 去掉临时文本后必须与原稿相同，防止探测改变链接、标记或容器解释。
    let anchor = "MogeExpansionAnchor";
    while (source.includes(anchor)) anchor += "X";
    const offset = last.from + Math.floor((last.to - last.from) / 2);
    const marked = parse(source.slice(0, offset) + anchor + source.slice(offset));
    let pos: number | undefined;
    marked.descendants((node, start) => {
      const index = node.text?.indexOf(anchor) ?? -1;
      if (index >= 0) pos = start + index;
    });
    if (pos === undefined || !new Transform(marked).delete(pos, pos + anchor.length).doc.eq(before)) return null;
    const target = before.resolve(pos);
    const insertion = planExpansion(target, additions);
    if (!insertion) return null;
    const expected = new Transform(before).insert(insertion.pos, insertion.content).doc;

    if (insertion.kind === "listItems") {
      const listItem = last.listItem;
      if (!listItem) return null;
      const { markerFrom, markerTo, end } = listItem;
      const marker = source.slice(markerFrom, markerTo);
      const numbered = /^(\d+)([.)])$/.exec(marker);
      // 引用符和缩进沿用原项。同一行嵌套的父级项目符号换成等宽缩进。
      const prefix = source.slice(request.doc.lineAt(markerFrom).from, markerFrom)
        .replace(/\d+[.)]|[-+*]/g, (parentMarker) => " ".repeat(parentMarker.length));
      const rows: string[] = [];
      insertion.content.forEach((item, _offset, index) => {
        const bullet = numbered ? String(Number(numbered[1]) + index + 1) + numbered[2] : marker;
        const box = item.type.name === "taskItem" ? "[ ] " : "";
        const paragraph = item.firstChild!;
        const body = manager.serialize(paragraph.toJSON());
        const indentation = prefix + " ".repeat(bullet.length + 1 + box.length);
        rows.push(prefix + bullet + " " + box + body.replace(/\n/g, "\n" + indentation));
      });
      return insertAt(request.doc.lineAt(end).to, "\n" + rows.join("\n"), expected);
    }

    if (insertion.kind === "paragraph") {
      const from = request.doc.lineAt(last.blockEnd).to;
      const prefix = source.slice(request.doc.lineAt(last.blockStart).from, last.blockStart)
        .replace(/\d+[.)]|[-+*]/g, (marker) => " ".repeat(marker.length));
      // 标题对齐围栏会应用到其中的新增正文，引用段落继续带原来的引用前缀。
      const body = escapeMarkdownText(insertion.content.firstChild!.textContent);
      const trailing = source[from] === "\n" && source[from + 1] !== "\n" ? "\n" + prefix.trimEnd() : "";
      return insertAt(from, "\n" + prefix.trimEnd() + "\n" + prefix + body + trailing, expected);
    }

    // 通过序列化比较得出文字应在样式标记的哪一侧，不重写原稿的标记。
    const original = target.parent;
    const plainParagraph = schema.nodes.paragraph.create(null, original.content);
    const extended = plainParagraph.copy(original.content.append(insertion.content));
    const oldMarkdown = manager.serialize(plainParagraph.toJSON());
    const newMarkdown = manager.serialize(extended.toJSON());
    let start = 0;
    while (start < oldMarkdown.length && oldMarkdown[start] === newMarkdown[start]) start++;
    const length = newMarkdown.length - oldMarkdown.length;
    const suffix = newMarkdown.slice(start, start + length);
    if (length <= 0 || newMarkdown.slice(start + length) !== oldMarkdown.slice(start)) return null;
    const line = request.doc.lineAt(last.to);
    // 通用 Markdown 语法会把无空行的布局围栏归到同一段，段末不能放在围栏结束行。
    let from = last.blockEnd;
    const endLine = request.doc.lineAt(from);
    if (endLine.from > line.from && /^\s*:::/.test(endLine.text)) from = request.doc.line(endLine.number - 1).to;
    from -= source.slice(last.to, from).match(/[ \t]*$/)![0].length;
    const closers = /(?:<\/(?:span|mark|u|sub|sup)>|\*{1,3}|_{1,3}|~~|==|\+\+)+$/.exec(source.slice(last.to, from))?.[0] ?? "";
    const ends = [...closers.matchAll(/<\/[^>]+>|\*+|_+|~~|==|\+\+/g)].map((match) => match.index);
    for (const point of [from, ...ends.reverse().map((index) => from - closers.length + index)]) {
      const change = insertAt(point, suffix, expected);
      if (change) return change;
    }
    return null;
  } catch {
    return null;
  }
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
