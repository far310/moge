import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";

/** 这些节点的边界分别保存栏位、网格项、媒体或其他独立数据。 */
const structuredBlocks = new Set([
  "layoutBlock", "twoColumnBlock", "twoColumnLane", "flowColumnBlock",
  "parallelBlock", "table", "skillProgress", "codeBlock",
]);

/** 这些父节点的直接子项各自占一格或存放不同字段。 */
const separateChildren = new Set(["parallelBlock", "twoColumnBlock", "skillProgress"]);

/** 记住已处理的按键，避免长按后继续删除相邻块中的正文。 */
const protectedKey = new WeakMap<EditorView, string>();

/** 独立结构和块级原子可以整块选中；行内原子仍随正文逐字删除。 */
function isStructuredBlock(node: ProseMirrorNode) {
  return structuredBlocks.has(node.type.name) || (node.isBlock && node.isAtom);
}

/** 在结构边界处理 Delete / Backspace，返回是否已消费按键。 */
export function handleStructuredDelete(view: EditorView, event: KeyboardEvent) {
  if (!view.editable || view.composing || event.isComposing || event.shiftKey) return false;
  if (event.key !== "Delete" && event.key !== "Backspace") return false;
  if (event.repeat && protectedKey.get(view) === event.key) return true;
  if (!event.repeat) protectedKey.delete(view);
  const direction = event.key === "Delete" ? 1 : -1;
  const { selection, doc, tr } = view.state;
  const cursor = selection instanceof TextSelection ? selection.$cursor : null;
  if (!cursor || cursor.parentOffset !== (direction > 0 ? cursor.parent.content.size : 0)) return false;

  let crossedStructure = structuredBlocks.has(cursor.parent.type.name) || !!cursor.parent.type.spec.isolating;
  for (let depth = cursor.depth - 1; depth >= 0; depth--) {
    const parent = cursor.node(depth);
    const index = cursor.index(depth) + (direction < 0 ? -1 : 1);
    const neighbor = parent.maybeChild(index);
    if (!neighbor) {
      crossedStructure ||= structuredBlocks.has(parent.type.name) || !!parent.type.spec.isolating;
      continue;
    }

    const internalBoundary = separateChildren.has(parent.type.name);
    if (!crossedStructure && !internalBoundary && !isStructuredBlock(neighbor)) return false;
    if (event.repeat) return true;
    const edge = direction > 0 ? cursor.after(depth + 1) : cursor.before(depth + 1);
    const next = !crossedStructure && !internalBoundary && NodeSelection.isSelectable(neighbor)
      ? NodeSelection.create(doc, direction > 0 ? edge : edge - neighbor.nodeSize)
      : Selection.findFrom(doc.resolve(edge), direction, true);
    if (next) {
      protectedKey.set(view, event.key);
      view.dispatch(tr.setSelection(next).scrollIntoView());
    }
    return true;
  }
  return crossedStructure;
}
