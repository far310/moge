import { columnContentDepth, forEachEditorContent } from "@/features/editor/content/column-content";
import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Editor } from "@tiptap/react";
import { isMarkdownAlignment, type MarkdownAlignment } from "@/features/resume/markdown/alignment";

/** 同一正文容器内的视觉行；相邻的左右布局共用一行。 */
export type LayoutRow = { from: number; to: number; parentStart: number; right?: number };

/** 当前选中的分栏文档范围，不包括栏外的正文。 */
export type LayoutSelection = { from: number; to: number };

/** 分栏选中态只存在于本地编辑视图，不写入 Markdown 或协作原稿。 */
export const layoutSelectionKey = new PluginKey<LayoutSelection | null>("mogeLayoutSelection");

/** 遍历高亮栏中的段落和标题，不读选区外的旧光标，也不修改栏框自身。 */
function visitLayoutTextBlocks(doc: ProseMirrorNode, range: LayoutSelection, visit: (node: ProseMirrorNode, pos: number) => void) {
  doc.nodesBetween(range.from, range.to, (node, pos) => {
    if (node.type.name === "paragraph" || node.type.name === "heading") {
      visit(node, pos);
      return false;
    }
  });
}

/** 读取选中栏的对齐状态；格式不一致时不高亮特定菜单项。 */
export function getLayoutTextAlignment(editor: Editor, range: LayoutSelection) {
  const values = new Set<MarkdownAlignment>();
  editor.state.doc.nodesBetween(range.from, range.to, (node, pos) => {
    // 整个选区可能由双栏包住，只在实际选中的左右布局节点上读对齐。
    if (pos < range.from) return;
    if (node.type.name !== "layoutBlock") return false;
    const fallback = node.attrs.side === "right" ? "right" : "left";
    visitLayoutTextBlocks(editor.state.doc, { from: pos + 1, to: pos + node.nodeSize - 1 }, (block) => {
      const value = block.attrs.textAlign;
      values.add(isMarkdownAlignment(value) ? value : fallback);
    });
    return false;
  });
  return { canAlign: editor.isEditable && values.size > 0, current: values.size === 1 ? values.values().next().value : undefined };
}

/** 用现有 textAlign 属性一次更新选中范围，保留高亮与可撤销历史。 */
export function setLayoutTextAlignment(editor: Editor, range: LayoutSelection, alignment: MarkdownAlignment) {
  if (editor.isDestroyed || !editor.isEditable) return;
  const { doc, tr } = editor.state;
  visitLayoutTextBlocks(doc, range, (node, pos) => {
    if (node.attrs.textAlign !== alignment) tr.setNodeAttribute(pos, "textAlign", alignment);
  });
  // 只改属性，节点的位置不变；菜单关闭后仍可直接拖动已选的栏。
  if (tr.docChanged) editor.view.dispatch(tr.setMeta(layoutSelectionKey, range));
}

/** 在顶层和双栏内配对相邻围栏，不跨容器配对。 */
export function readLayoutRows(doc: ProseMirrorNode): LayoutRow[] {
  const rows: LayoutRow[] = [];
  forEachEditorContent(doc, (parent, parentStart) => {
    parent.forEach((node, offset, index) => {
      const from = parentStart + offset;
      const previous = rows.at(-1);
      if (index > 0 && previous && node.type.name === "layoutBlock" && node.attrs.side === "right") {
        const left = parent.child(index - 1);
        if (left.type === node.type && left.attrs.side === "left") {
          previous.right = from;
          previous.to = from + node.nodeSize;
          return;
        }
      }
      rows.push({ from, to: from + node.nodeSize, parentStart });
    });
  });
  return rows;
}

/** 保留左右栏顶部的固定手柄；外侧整组入口由普通块菜单统一渲染。 */
function decorateLane(doc: ProseMirrorNode, position: number, paired: boolean, selected: LayoutSelection | null) {
  const node = doc.nodeAt(position);
  if (node?.type.name !== "layoutBlock") return [];
  const side = node.attrs.side === "right" ? "right" : "left";
  const active = !!selected && position >= selected.from && position < selected.to;
  const label = side === "left" ? "左栏" : "右栏";
  const classes = [paired && `simple-layout-${side}`, active && "simple-layout-selected"].filter(Boolean).join(" ");
  return [
    ...(classes ? [Decoration.node(position, position + node.nodeSize, { class: classes })] : []),
    Decoration.widget(position + 1, (view) => {
      const grip = view.dom.ownerDocument.createElement("button");
      grip.type = "button";
      grip.className = "simple-layout-grip";
      grip.setAttribute("aria-label", `拖动${label}`);
      grip.setAttribute("aria-pressed", "false");
      grip.title = paired ? `单击选中${label}，双击选中整行` : `单击选中${label}`;
      return grip;
    }, { side: -1, key: `layout-${side}-${paired}`, ignoreSelection: true, stopEvent: () => true }),
  ];
}

/** 同步按钮的无障碍选中态，不替换正处理连击、焦点或指针捕获的把手。 */
function syncPressedGrips(view: EditorView) {
  for (const grip of view.dom.querySelectorAll(".layout-block > .simple-layout-grip")) {
    grip.setAttribute("aria-pressed", String(grip.parentElement?.classList.contains("simple-layout-selected") ?? false));
  }
}

/** 在可视化正文中应用同排布局和把手，不影响服务器或预览的文档 schema。 */
export const SimpleLayoutRows = Extension.create({
  name: "simpleLayoutRows",
  addProseMirrorPlugins() {
    return [new Plugin({
      key: layoutSelectionKey,
      state: {
        init: () => null,
        apply(transaction, previous: LayoutSelection | null) {
          const next: LayoutSelection | null | undefined = transaction.getMeta(layoutSelectionKey);
          if (next !== undefined) return next;
          // 拖到文末时 TrailingNode 会补空段落；同一次移动的后续事务不应清除高亮。
          const root = transaction.getMeta("appendedTransaction") as Transaction | undefined;
          if (previous && root?.getMeta(layoutSelectionKey)) {
            const from = transaction.mapping.map(previous.from, 1);
            const to = transaction.mapping.map(previous.to, -1);
            return from < to ? { from, to } : null;
          }
          return transaction.docChanged || transaction.selectionSet ? null : previous;
        },
      },
      view(view) {
        syncPressedGrips(view);
        return {
          update(view, previous) {
            if (view.state.doc !== previous.doc || layoutSelectionKey.getState(view.state) !== layoutSelectionKey.getState(previous)) {
              syncPressedGrips(view);
            }
          },
        };
      },
      props: {
        decorations(state) {
          const selected = layoutSelectionKey.getState(state) ?? null;
          const decorations: Decoration[] = [];
          for (const { from, right } of readLayoutRows(state.doc)) {
            decorations.push(...decorateLane(state.doc, from, right !== undefined, selected));
            if (right !== undefined) decorations.push(...decorateLane(state.doc, right, true, selected));
          }
          return DecorationSet.create(state.doc, decorations);
        },
      },
    })];
  },
});

/** 在正文与双栏的直接子块之间移动选中的布局，保留格式、空栏和高亮。 */
export function moveLayoutSelection(editor: Editor, originalDoc: ProseMirrorNode, selection: LayoutSelection, insert: number) {
  const { doc, tr } = editor.state;
  const { from, to } = selection;
  // 协作期间文档一旦更新，就不再使用旧手势的坐标。
  if (doc !== originalDoc || (insert >= from && insert <= to)) return;
  const target = doc.resolve(insert);
  if (target.depth !== columnContentDepth(target)) return;
  const content = doc.slice(from, to).content;
  const source = doc.resolve(from);
  // 跨栏时复用唯一的空段落；整栏移空后补一个段落，仍可点击填写。
  const first = target.parent.firstChild;
  const replacePlaceholder = target.depth > 0 && target.parent !== source.parent
    && target.parent.childCount === 1 && first?.type.name === "paragraph" && !first.content.size;
  const index = replacePlaceholder ? 0 : target.index();
  if (!target.parent.canReplace(index, replacePlaceholder ? 1 : index, content)) return;
  if (source.depth > 0 && from === source.start() && to === source.end()) {
    tr.replaceWith(from, to, editor.schema.nodes.paragraph.create());
  } else tr.delete(from, to);
  const destination = tr.mapping.map(replacePlaceholder ? target.start() : insert);
  if (replacePlaceholder) tr.replaceWith(destination, destination + first.nodeSize, content);
  else tr.insert(destination, content);
  tr.setSelection(Selection.near(tr.doc.resolve(destination + 1)));
  tr.setMeta(layoutSelectionKey, { from: destination, to: destination + content.size } satisfies LayoutSelection);
  editor.view.dispatch(tr);
}
