import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";

/** Incomplete source syntax can parse to an empty list item or blockquote. */
export function normalizeMarkdownDocument(node: Node): Node {
  if (node.isText) return node;
  const children: Node[] = [];
  node.forEach((child) => children.push(normalizeMarkdownDocument(child)));
  return node.type.createAndFill(node.attrs, children, node.marks)!;
}

/** Replace only the changed range so unchanged content keeps its CRDT identity. */
export function markdownTransaction(state: EditorState, next: Node) {
  next = normalizeMarkdownDocument(next);
  const start = state.doc.content.findDiffStart(next.content);
  if (start === null) return null;
  const end = state.doc.content.findDiffEnd(next.content)!;
  const overlap = start - Math.min(end.a, end.b);
  if (overlap > 0) {
    end.a += overlap;
    end.b += overlap;
  }
  const step = new ReplaceStep(start, end.a, next.slice(start, end.b));
  if (step.apply(state.doc).doc?.eq(next))
    return state.tr.step(step).setMeta("markdownSource", true);

  // Structural edits (for example, removing a table row) may cross incompatible
  // open node boundaries. Replace the affected blocks instead of fitting a slice
  // into a different structure, which could otherwise nest tables or lists.
  let prefix = 0;
  let from = 0;
  while (
    prefix < state.doc.childCount &&
    prefix < next.childCount &&
    state.doc.child(prefix).eq(next.child(prefix))
  ) {
    from += state.doc.child(prefix++).nodeSize;
  }
  let oldEnd = state.doc.childCount;
  let newEnd = next.childCount;
  let to = state.doc.content.size;
  let nextTo = next.content.size;
  while (
    oldEnd > prefix &&
    newEnd > prefix &&
    state.doc.child(oldEnd - 1).eq(next.child(newEnd - 1))
  ) {
    to -= state.doc.child(--oldEnd).nodeSize;
    nextTo -= next.child(--newEnd).nodeSize;
  }
  return state.tr
    .replaceWith(from, to, next.content.cut(from, nextTo))
    .setMeta("markdownSource", true);
}

export function syncMarkdown(
  editor: Editor,
  markdown: string,
  emitUpdate = true,
) {
  if (!editor.markdown || editor.isDestroyed) return;
  const next = editor.schema.nodeFromJSON(editor.markdown.parse(markdown));
  const transaction = markdownTransaction(editor.state, next);
  if (transaction)
    editor.view.dispatch(transaction.setMeta("preventUpdate", !emitUpdate));
}
