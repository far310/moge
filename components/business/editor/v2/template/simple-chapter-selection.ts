import { forEachEditorContent } from "@/features/editor/content/column-content";
import { isResumeOutlineNode } from "@/features/editor/content/tiptap-extensions";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Editor } from "@tiptap/react";

/** 章节覆盖当前容器的同级块，页眉与外部独立双栏构成自然边界。 */
export type ChapterRange = {
  from: number;
  to: number;
  last: number;
  group: number;
  parentStart: number;
};

/** 把手可固定在章内任意块，文档位置用于重排和装饰。 */
type ChapterSelection = { range: ChapterRange; handle: number };

/** 只记录当前编辑器的临时选择，无需写入原稿或协作状态。 */
export const chapterSelectionKey = new PluginKey<ChapterSelection | null>("mogeChapterSelection");

/** 分别扫描正文和每个双栏正文容器；局部章不会跨过栏边界。 */
export function readChapterRanges(doc: ProseMirrorNode) {
  const ranges: ChapterRange[] = [];
  forEachEditorContent(doc, (parent, parentStart) => {
    let group = -1;
    let current: ChapterRange | undefined;
    parent.forEach((node, offset, index) => {
      const from = parentStart + offset;
      if (isResumeOutlineNode(node)) {
        if (node.type.name === "heading" && node.attrs.level === 2) {
          current = { from, to: from + node.nodeSize, last: from, group, parentStart };
          ranges.push(current);
        } else {
          group = from;
          current = undefined;
        }
        return;
      }
      // 外部双栏是可放置整章的容器，不随前一章移动到自身内部。
      if (!parentStart && (node.type.name === "twoColumnBlock" || node.type.name === "flowColumnBlock")) {
        current = undefined;
        return;
      }
      // 末尾的空段落供继续输入，不随最后一章搬走。
      if (current && !(index === parent.childCount - 1 && node.type.name === "paragraph" && !node.content.size)) {
        current.to = from + node.nodeSize;
        current.last = from;
      }
    });
  });
  return ranges;
}

/** 找到指定块所属的章节，优先使用对应的直接容器。 */
export function findChapterAt(ranges: ChapterRange[], position: number) {
  return ranges.findLast(({ from, to }) => position >= from && position < to);
}

/** 通过 ProseMirror 装饰高亮整章，正文或普通选区变更后清除临时选择。 */
export function createChapterSelectionPlugin() {
  return new Plugin({
    key: chapterSelectionKey,
    state: {
      init: () => null,
      apply(transaction, previous: ChapterSelection | null) {
        const next = transaction.getMeta(chapterSelectionKey) as ChapterSelection | null | undefined;
        if (next !== undefined) return next;
        // TrailingNode 补文末空段落不取消同一次整章移动留下的选择。
        const root = transaction.getMeta("appendedTransaction") as Transaction | undefined;
        if (previous && root?.getMeta(chapterSelectionKey)) {
          const changedFrom = transaction.before.content.findDiffStart(transaction.doc.content);
          if (changedFrom === null || changedFrom >= previous.range.to) return previous;
        }
        return transaction.docChanged || transaction.selectionSet ? null : previous;
      },
    },
    props: {
      decorations(state) {
        const selected = chapterSelectionKey.getState(state);
        if (!selected) return null;
        const { from, to } = selected.range;
        const highlights: Decoration[] = [];
        // 从章节标题所在父节点扫描，避免把外层双栏容器一并涂亮。
        const $from = state.doc.resolve(from);
        for (let index = $from.index(), position = from; position < to; index++) {
          const end = position + $from.parent.child(index).nodeSize;
          highlights.push(Decoration.node(position, end, { class: "simple-chapter-selected" }));
          position = end;
        }
        return DecorationSet.create(state.doc, highlights);
      },
    },
  });
}

/** 整章按块移动，跨栏后同步重算所属容器，并保留可继续编辑的空栏。 */
export function moveChapter(editor: Editor, originalDoc: ProseMirrorNode, range: ChapterRange, insert: number) {
  const { doc, tr } = editor.state;
  // 协作更新可能改变源范围与落点，旧手势不再提交。
  if (doc !== originalDoc || (insert >= range.from && insert <= range.to)) return;
  const source = doc.resolve(range.from);
  const target = doc.resolve(insert);
  const crossContainer = target.start() !== range.parentStart;
  if (crossContainer && target.depth !== 0 && target.parent.type.name !== "twoColumnLane") return;

  const content = doc.slice(range.from, range.to).content;
  const paragraph = editor.schema.nodes.paragraph;
  const empty = crossContainer && target.parent.type.name === "twoColumnLane" && target.parent.childCount === 1
    && target.parent.firstChild?.type === paragraph && !target.parent.firstChild.content.size
    ? target.parent.firstChild : null;
  const index = empty ? 0 : target.index();
  if (!target.parent.canReplace(index, index + Number(!!empty), content)) return;

  if (source.depth > 0 && range.from === source.start() && range.to === source.end()) {
    tr.replaceWith(range.from, range.to, paragraph.create());
  } else tr.delete(range.from, range.to);

  const from = tr.mapping.map(empty ? target.start() : insert);
  if (empty) tr.replaceWith(from, from + empty.nodeSize, content);
  else tr.insert(from, content);
  const moved = readChapterRanges(tr.doc).find((entry) => entry.from === from);
  if (!moved) return;
  tr.setSelection(TextSelection.create(tr.doc, from + 1));
  tr.setMeta(chapterSelectionKey, { range: moved, handle: from } satisfies ChapterSelection);
  editor.view.dispatch(tr);
  editor.view.focus();
}
