import { closeHistory } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { inlineImprovements, inlineTones, type InlineImprovement, type InlineTone } from "@/features/editor/ai/inline-actions";
import type { TranslationLanguage } from "@/features/resume/translation/translation";

/** AI 改写仅接受同一文本块内的连续文本，并保留整个选区共有的标记。 */
export function readTextSelection(editor: Editor) {
  const { doc, selection } = editor.state;
  if (!(selection instanceof TextSelection) || selection.empty || !selection.$from.sameParent(selection.$to)
    || !["paragraph", "heading"].includes(selection.$from.parent.type.name)) return null;
  const { from, to } = selection;
  const content = doc.slice(from, to).content;
  const text = doc.textBetween(from, to);
  if (!text.trim() || content.content.some((node) => !node.isText)) return null;
  const marks = content.firstChild?.marks.filter((mark) => content.content.every((node) => mark.isInSet(node.marks))) ?? [];
  return { doc, from, to, text, marks };
}

/** 选区菜单选定的任务；翻译和语气从各自子菜单选定。 */
export type SelectionAction = { improvement: Exclude<InlineImprovement, "tone"> }
  | { improvement: "tone"; tone: InlineTone }
  | { language: TranslationLanguage };

/** 保存打开面板时的原稿身份和目标位置，不在协作后的新原稿上猜测旧位置。 */
export type InlineAIRequest = ({ mode: "selection"; action: SelectionAction } & NonNullable<ReturnType<typeof readTextSelection>>)
  | NonNullable<ReturnType<typeof prepareWritingRequest>>;

/** 斜杠片段移除后捕获段落末尾，并限制续写上文范围。 */
export function prepareWritingRequest(editor: Editor, mode: "continue" | "ask") {
  const { doc, selection } = editor.state;
  const { $from } = selection;
  if (!(selection instanceof TextSelection) || !selection.empty || $from.depth !== 1
    || $from.parent.type.name !== "paragraph" || $from.parentOffset !== $from.parent.content.size) return null;
  const text = mode === "continue" ? doc.textBetween(Math.max(0, selection.from - 1200), selection.from, "\n", "").trim() : "";
  return { doc, mode, from: selection.from, to: selection.to, text };
}

/** 面板始终显示用户选定的命令，而不是泛化为同一个润色任务。 */
export function inlineRequestLabel(request: InlineAIRequest) {
  if (request.mode !== "selection") return request.mode === "ask" ? "问 AI" : "继续写作";
  if ("language" in request.action) return `翻译成${request.action.language}`;
  return "tone" in request.action ? `调整语气 · ${inlineTones[request.action.tone]}` : inlineImprovements[request.action.improvement].label;
}

/** 仅在原稿未变时用一个独立可撤销事务应用纯文本，返回是否写入成功。 */
export function applyInlineSuggestion(editor: Editor, request: InlineAIRequest, result: string, replace: boolean) {
  if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== request.doc) return false;
  const { state, schema, view } = editor;
  const tr = state.tr;
  if (request.mode === "selection" && replace) {
    const suggestion = result.replace(/\s*[\r\n]+\s*/g, " ").trim();
    if (!suggestion) return false;
    tr.replaceWith(request.from, request.to, schema.text(suggestion, request.marks));
    tr.setSelection(TextSelection.create(tr.doc, request.from + suggestion.length));
  } else {
    const $end = state.doc.resolve(request.to);
    const paragraphs = result.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean)
      .map((line) => schema.nodes.paragraph.create(null, schema.text(line)));
    if (!paragraphs.length) return false;
    // 空行直接被结果占用；已有内容时在对应段落后插入，不覆盖前文或剩余选区。
    const empty = request.mode !== "selection" && !$end.parent.content.size;
    const start = empty ? $end.before() : $end.after();
    const $start = state.doc.resolve(start);
    if (!$start.parent.canReplaceWith($start.index(), $start.index() + Number(empty), schema.nodes.paragraph)) return false;
    tr.replaceWith(start, empty ? $end.after() : start, paragraphs);
    tr.setSelection(TextSelection.create(tr.doc, start + paragraphs.reduce((size, node) => size + node.nodeSize, 0) - 1));
  }
  view.dispatch(closeHistory(tr).scrollIntoView());
  return true;
}
