import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ParallelLayoutNode, parallelGridAttributes } from "@/features/editor/content/parallel-layout-node";
import { readParallelWidths } from "@/features/resume/markdown/parallel-layout";
import { attachParallelResizers } from "@/components/business/resume/parallel-column-resizers";

/** 空格提示和列宽手柄仅存在于编辑视图，单元格正文继续由 ProseMirror 管理。 */
export const EditableParallelLayoutNode = ParallelLayoutNode.extend({
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin({
      props: {
        decorations(state) {
          if (!editor.isEditable) return null;
          const decorations: Decoration[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== "parallelBlock") return;
            node.forEach((item, offset) => {
              if (item.type.name !== "paragraph" || item.content.size) return;
              const from = pos + offset + 1;
              const active = state.selection.empty && state.selection.from === from + 1;
              decorations.push(Decoration.node(from, from + item.nodeSize, {
                "data-parallel-empty": active ? "active" : "",
                "aria-description": "输入文字或拖入内容",
              }));
            });
            return false;
          });
          return DecorationSet.create(state.doc, decorations);
        },
      },
    })];
  },
  addNodeView() {
    return ({ node: initial, view, getPos }) => {
      let node = initial;
      const document = view.dom.ownerDocument;
      const win = document.defaultView!;
      const dom = document.createElement("div");
      dom.className = "resume-parallel-container";
      dom.setAttribute("data-parallel-container", "");
      const grid = document.createElement("div");
      const toolbar = document.createElement("div");
      toolbar.contentEditable = "false";
      dom.append(grid, toolbar);

      /** 节点属性变化时还原保存值；拖动草稿只存在于当前 CSS 变量。 */
      function syncGrid() {
        for (const [key, value] of Object.entries(parallelGridAttributes(node.attrs))) {
          if (value == null) grid.removeAttribute(key);
          else grid.setAttribute(key, String(value));
        }
      }

      syncGrid();
      const resizers = attachParallelResizers(grid, toolbar,
        () => ({ itemCount: node.childCount, widths: readParallelWidths(node.attrs.widths), editable: view.editable }),
        ({ count, sizes }) => {
          const pos = getPos();
          const current = pos === undefined ? null : view.state.doc.nodeAt(pos);
          if (typeof pos !== "number" || current?.type !== node.type) return;
          const widths = readParallelWidths(current.attrs.widths);
          view.dispatch(view.state.tr.setNodeAttribute(pos, "widths", { ...widths, [count]: sizes }));
        });

      return {
        dom,
        contentDOM: grid,
        // 调整手柄是视图控件，避免将其交给正文拖拽和光标映射。
        stopEvent: (event) => event.target instanceof win.Node && toolbar.contains(event.target),
        ignoreMutation: (mutation) => toolbar.contains(mutation.target)
          || (mutation.type === "attributes" && mutation.target === grid),
        update(next: ProseMirrorNode) {
          if (next.type !== node.type) return false;
          const previousAttrs = node.attrs;
          node = next;
          // 拖动中若只更新正文，保留网格上的临时列宽。
          if (previousAttrs !== node.attrs) syncGrid();
          resizers.refresh();
          return true;
        },
        destroy: resizers.destroy,
      };
    };
  },
});
