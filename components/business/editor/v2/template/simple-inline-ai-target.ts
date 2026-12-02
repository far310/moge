import { planExpansion } from "@/features/editor/ai/expansion-write";
import { closeHistory } from "@tiptap/pm/history";
import { Fragment, type Mark, type Node } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { Transform } from "@tiptap/pm/transform";
import type { Editor } from "@tiptap/react";
import { inlineImprovements, inlineTones, type InlineImprovement, type InlineTone } from "@/features/editor/ai/inline-actions";
import type { TranslationLanguage } from "@/features/resume/translation/translation";
import { selectionPart, selectionPayload, type SelectionPart } from "@/features/editor/ai/selection-parts";
import type { TranslationBlocks } from "@/features/resume/translation/document-protocol";
import { listItemRewrite, type readInlineSuggestion } from "@/features/editor/ai/suggestion";

/** 捕获任意选区内可改写的文字和样式。结构节点、图片、图标及代码由原稿保管。 */
export function readTextSelection(editor: Pick<Editor, "state">) {
  const { doc, selection } = editor.state;
  if (selection.empty) return null;
  const ranges = selection.ranges.map(({ $from, $to }) => ({ from: $from.pos, to: $to.pos })).sort((left, right) => left.from - right.from);
  return readTextRanges(doc, ranges);
}

/** 读取可改写的正文，保留原稿上的区间和样式。 */
function readTextRanges(doc: Node, ranges: { from: number; to: number }[]) {
  // 单元格框选提供多个独立区间，中间未选中的单元格不参与改写。
  const from = ranges[0].from;
  const to = ranges.at(-1)!.to;
  const groups: (SelectionPart & { marks: readonly Mark[] })[][] = [];
  let rangeIndex = 0;
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return;
    if (node.type.spec.code) return false;
    const group: (typeof groups)[number] = [];
    node.forEach((child, offset) => {
      if (!child.text || /data:image\//i.test(child.text) || child.marks.some((mark) => mark.type.name === "code")) return;
      const start = pos + 1 + offset;
      while (ranges[rangeIndex]?.to <= start) rangeIndex++;
      for (let i = rangeIndex; i < ranges.length && ranges[i].from < start + child.nodeSize; i++) {
        const range = ranges[i];
        const first = Math.max(start, range.from);
        const last = Math.min(start + child.nodeSize, range.to);
        if (first >= last) continue;
        // 个别旧稿将软换行存为文本字符，仍要保留原换行位置。
        for (const line of child.text.slice(first - start, last - start).matchAll(/[^\r\n]+/g)) {
          const part = selectionPart(first + line.index, line[0]);
          if (part) group.push({ ...part, marks: child.marks });
        }
      }
    });
    if (group.length) groups.push(group);
    return false;
  });
  const parts = groups.flat();
  const { text, blocks } = selectionPayload(groups);
  return parts.length ? { doc, from, to, text, blocks, parts } : null;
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

/** 源码和可视化面板共用的任务数据；原稿与位置由各自的编辑器持有。 */
export type InlineAIInput = { mode: "selection"; action: SelectionAction; text: string; blocks?: TranslationBlocks; context?: string }
  | { mode: "ask" | "continue"; text: string };

/** 面板始终显示用户选定的命令。 */
export function inlineRequestLabel(request: InlineAIInput) {
  if (request.mode !== "selection") return request.mode === "ask" ? "问 AI" : "继续写作";
  if ("language" in request.action) return `翻译成${request.action.language}`;
  return "tone" in request.action ? `调整语气 · ${inlineTones[request.action.tone]}` : inlineImprovements[request.action.improvement].label;
}

/** 按倒序写入文字片段，使任何长度变化都不会移动尚未写入的原稿坐标。 */
export function replaceInlineParts<T extends Transform>(
  transaction: T,
  request: Extract<InlineAIRequest, { mode: "selection" }>,
  values: readonly (string | undefined)[],
) {
  const { parts, blocks, doc } = request;
  const $start = doc.resolve(parts[0].from);
  const inList = !blocks && Array.from({ length: $start.depth }, (_, i) => $start.node(i + 1))
    .some((node) => node.type.name === "listItem" || node.type.name === "taskItem");
  for (let id = parts.length - 1; id >= 0; id--) {
    const part = parts[id];
    const value = values[id];
    // 裸文本响应兼容模型误加的列表符号；结构化响应按编号读取。
    const text = inList && value ? listItemRewrite(value) : value;
    if (text && text !== part.text) {
      transaction.replaceWith(part.from, part.to, doc.type.schema.text(text, part.marks));
    }
  }
  return transaction;
}

/** 展示选区覆盖的原始块和父容器；列表截去前几项时补偿真实起始编号。 */
function previewBlocks(node: Node, from: number, to: number, start: number): Fragment {
  const children: Node[] = [];
  node.forEach((child, offset) => {
    const pos = start + offset;
    if (pos >= to || pos + child.nodeSize <= from) return;
    if (child.isTextblock || child.type.name === "table" || child.type.name === "skillProgress") {
      children.push(child);
      return;
    }
    const content = previewBlocks(child, from, to, pos + 1);
    if (!content.size) return;
    // 保留祖先属性，只有预览截取的有序列表需要调整编号。
    if (child.type.name === "orderedList") {
      let skipped = 0;
      child.forEach((item, itemOffset) => {
        if (pos + 1 + itemOffset + item.nodeSize <= from) skipped++;
      });
      children.push(child.type.create({ ...child.attrs, start: Number(child.attrs.start ?? 1) + skipped }, content));
    } else {
      children.push(child.copy(content));
    }
  });
  return Fragment.fromArray(children);
}

/** 用原稿结构预览选区和扩写插入后的范围，包含新增的同级列表项。 */
export function inlineSelectionPreview(
  request: Extract<InlineAIRequest, { mode: "selection" }>,
  values?: readonly (string | undefined)[],
  additions?: readonly string[],
) {
  const tr = new Transform(request.doc);
  const first = request.parts[0].from;
  const last = request.parts.at(-1)!.to;
  if (additions) {
    const insertion = planExpansion(request.doc.resolve(last), additions);
    if (!insertion) return null;
    tr.insert(insertion.pos, insertion.content);
    return previewBlocks(tr.doc, first, insertion.pos + insertion.content.size, 0);
  }
  if (values) replaceInlineParts(tr, request, values);
  return previewBlocks(tr.doc, tr.mapping.map(first, -1), tr.mapping.map(last), 0);
}

/** 仅在原稿未变时应用已审核建议，写入使用编辑器原生节点和一个可撤销事务。 */
export function applyInlineSuggestion(
  editor: Editor, request: InlineAIRequest, result: ReturnType<typeof readInlineSuggestion> | null,
  values?: readonly (string | undefined)[],
  additions?: readonly string[],
) {
  if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== request.doc) return false;
  const { state, schema, view } = editor;
  const tr = state.tr;
  if (request.mode === "selection") {
    const end = request.parts.at(-1)!.to;
    if ("improvement" in request.action && request.action.improvement === "expand") {
      const insertion = additions && planExpansion(state.doc.resolve(end), additions);
      if (!insertion) return false;
      tr.insert(insertion.pos, insertion.content);
      tr.setSelection(TextSelection.near(tr.doc.resolve(insertion.pos + insertion.content.size), -1));
    } else {
      if (!values || values.length !== request.parts.length || values.some((text) => !text)) return false;
      replaceInlineParts(tr, request, values);
      tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(end))));
    }
  } else {
    if (!result) return false;
    const $end = state.doc.resolve(request.to);
    const blocks = Fragment.fromArray(result.blocks.map((block) => schema.nodeFromJSON(block)));
    if (!blocks.size) return false;
    // 空行直接被结果占用；已有内容时在对应段落后插入，不覆盖前文或剩余选区。
    const empty = !$end.parent.content.size;
    const start = empty ? $end.before() : $end.after();
    const $start = state.doc.resolve(start);
    if (!$start.parent.canReplace($start.index(), $start.index() + Number(empty), blocks)) return false;
    tr.replaceWith(start, empty ? $end.after() : start, blocks);
    tr.setSelection(TextSelection.near(tr.doc.resolve(start + blocks.size), -1));
  }
  view.dispatch(closeHistory(tr).scrollIntoView());
  return true;
}
