import { forEachEditorContent } from "@/features/editor/content/column-content";
import { isResumeOutlineNode } from "@/features/editor/content/tiptap-extensions";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Editor } from "@tiptap/react";

/** 章节覆盖当前容器的同级块；容器和页眉共同限制整章的落点。 */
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
      // 末尾的空段落供继续输入，不随最后一章搬走。
      if (current && !(index === parent.childCount - 1 && node.type.name === "paragraph" && !node.content.size)) {
        current.to = from + node.nodeSize;
        current.last = from;
      }
    });
  });
  return ranges;
}

/** 局部章优先于包住整块双栏的顶层章。 */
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

/** 在一次可撤销事务内移动原有节点，放下后把章节高亮和把手一起移动。 */
export function moveChapter(editor: Editor, originalDoc: ProseMirrorNode, range: ChapterRange, insert: number) {
  const { doc, tr } = editor.state;
  // 协作更新可能改变源范围与落点，旧手势不再提交。
  if (doc !== originalDoc || (insert >= range.from && insert <= range.to) || doc.resolve(insert).start() !== range.parentStart) return;
  const content = doc.slice(range.from, range.to).content;
  tr.delete(range.from, range.to);
  const from = tr.mapping.map(insert);
  tr.insert(from, content);
  const to = from + content.size;
  const last = from + (range.last - range.from);
  tr.setSelection(TextSelection.create(tr.doc, from + 1));
  tr.setMeta(chapterSelectionKey, { range: { ...range, from, to, last }, handle: from } satisfies ChapterSelection);
  editor.view.dispatch(tr);
  editor.view.focus();
}
