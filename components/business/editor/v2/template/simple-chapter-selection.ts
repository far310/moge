import { isResumeOutlineNode } from "@/features/editor/content/tiptap-extensions";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Editor } from "@tiptap/react";

/** 章节覆盖二级标题到下一个目录边界之间的顶层块，页眉划分排序组。 */
export type ChapterRange = {
  from: number;
  to: number;
  last: number;
  group: number;
};

/** 把手可固定在章内任意块，文档位置用于重排和装饰。 */
type ChapterSelection = { range: ChapterRange; handle: number };

/** 只记录当前编辑器的临时选择，无需写入原稿或协作状态。 */
export const chapterSelectionKey = new PluginKey<ChapterSelection | null>("mogeChapterSelection");

/** 按目录的页眉、一级标题和二级标题边界扫描正文，保留章内子标题与局部布局。 */
export function readChapterRanges(doc: ProseMirrorNode) {
  const ranges: ChapterRange[] = [];
  let group = -1;
  let current: ChapterRange | undefined;
  doc.forEach((node, from, index) => {
    if (isResumeOutlineNode(node)) {
      if (node.type.name === "heading" && node.attrs.level === 2) {
        current = { from, to: from + node.nodeSize, last: from, group };
        ranges.push(current);
      } else {
        group = from;
        current = undefined;
      }
      return;
    }
    // 编辑器保留的末尾空段落供继续输入，不随最后一章搬走。
    if (current && !(index === doc.childCount - 1 && node.type.name === "paragraph" && !node.content.size)) {
      current.to = from + node.nodeSize;
      current.last = from;
    }
  });
  return ranges;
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
        return transaction.docChanged || transaction.selectionSet ? null : previous;
      },
    },
    props: {
      decorations(state) {
        const selected = chapterSelectionKey.getState(state);
        if (!selected) return null;
        const { from, to } = selected.range;
        const highlights: Decoration[] = [];
        state.doc.nodesBetween(from, to, (node, position) => {
          highlights.push(Decoration.node(position, position + node.nodeSize, { class: "simple-chapter-selected" }));
          return false;
        });
        return DecorationSet.create(state.doc, highlights);
      },
    },
  });
}

/** 在一次可撤销事务内移动原有节点，放下后把章节高亮和把手一起移动。 */
export function moveChapter(editor: Editor, originalDoc: ProseMirrorNode, range: ChapterRange, insert: number) {
  const { doc, tr } = editor.state;
  // 协作更新可能改变源范围与落点，旧手势不再提交。
  if (doc !== originalDoc || insert >= range.from && insert <= range.to) return;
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
