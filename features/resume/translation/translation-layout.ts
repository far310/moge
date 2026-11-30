import { ySyncPluginKey, yUndoPluginKey } from "@tiptap/y-tiptap";
import type { Editor } from "@tiptap/core";
import type { Doc } from "yjs";
import { findColumnBlocks } from "@/features/resume/markdown/columns";
import { splitLayout } from "@/features/resume/markdown/markdown";
import { getColumnWidthKey } from "@/features/resume/markdown/section-column";
import { getResumeSections } from "@/features/resume/model/resume-sections";
import { getSectionPlacementKeys } from "@/features/resume/rendering/section-position";
import type { Appearance } from "@/types/business/resume/model";
import type { DocumentTranslation } from "./translate-document";

/** 按源码顺序收集不同布局实例，涵盖独立双栏、栏内左右布局及旧版章节栏。 */
function columnKeys(markdown: string) {
  /** 获取独立正文中的成对左右布局的真实起点。 */
  function rowStarts(source: string, start: number) {
    const parts = splitLayout(source);
    return parts.flatMap((part, index) =>
      part.kind === "left" && parts[index + 1]?.kind === "right"
        ? [start + part.contentStart]
        : [],
    );
  }
  const columns = findColumnBlocks(markdown);
  const rows = rowStarts(markdown, 0);
  for (const column of columns) {
    if (column.kind === "two") {
      rows.push(...rowStarts(column.left.text, column.left.start));
      rows.push(...rowStarts(column.right.text, column.right.start));
    } else {
      rows.push(...rowStarts(column.content.text, column.content.start));
    }
  }
  const sections = new Set(
    getResumeSections(markdown)
      .filter(({ level }) => level === 2)
      .map(({ group }) => group),
  );
  return [
    columns.map(({ start }) => getColumnWidthKey("columns", start)),
    rows.sort((a, b) => a - b).map((start) => getColumnWidthKey("row", start)),
    [...sections].map((group) => getColumnWidthKey("section", group)),
  ];
}

/** 对已通过结构校验的原稿与译稿，按同类对象的顺序迁移保存的外观键。 */
function remap<T>(saved: Record<string, T>, from: string[], to: string[]) {
  if (!from.some((key) => Object.hasOwn(saved, key))) return saved;
  if (from.length !== to.length)
    throw new Error("无法对应译文中的自定义排版，已保留原稿。");
  if (from.every((key, index) => key === to[index])) return saved;
  const next = { ...saved };
  for (const key of [...from, ...to]) delete next[key];
  from.forEach((key, index) => {
    if (Object.hasOwn(saved, key)) next[to[index]] = saved[key];
  });
  return next;
}

/** 将原稿栏宽与章节定位迁移到译稿的源码位置，其他外观继续使用当前值。 */
export function remapTranslationAppearance(
  before: string,
  after: string,
  appearance: Appearance,
) {
  const patch: Pick<Appearance, "columnWidths" | "sectionPositions"> = {};
  if (before === after) return patch;
  if (appearance.columnWidths && Object.keys(appearance.columnWidths).length) {
    const from = columnKeys(before);
    const to = columnKeys(after);
    const widths = from.reduce(
      (current, keys, index) => remap(current, keys, to[index]),
      appearance.columnWidths,
    );
    if (widths !== appearance.columnWidths) patch.columnWidths = widths;
  }
  if (
    appearance.sectionPositions &&
    Object.keys(appearance.sectionPositions).length
  ) {
    const positions = remap(
      appearance.sectionPositions,
      [...getSectionPlacementKeys(before).values()],
      [...getSectionPlacementKeys(after).values()],
    );
    if (positions !== appearance.sectionPositions)
      patch.sectionPositions = positions;
  }
  return patch;
}
/** 文本与外观索引组成同一次云端更新和撤销，只同步本次迁移的外观字段。 */
export function applyCollaborativeTranslation(
  editor: Editor | null,
  doc: Doc,
  translation: DocumentTranslation,
  patch: ReturnType<typeof remapTranslationAppearance>,
) {
  if (!editor || !translation.matches(editor)) return false;
  const undo = yUndoPluginKey.getState(editor.state)?.undoManager;
  if (!undo) return false;
  const appearance = doc.getMap("appearance");
  const fields = Object.entries(patch);
  if (fields.length) undo.addToScope(appearance);
  undo.stopCapturing();
  let applied = false;
  try {
    doc.transact(() => {
      applied = translation.applyToEditor(editor);
      if (applied)
        for (const [key, value] of fields) appearance.set(key, value);
    }, ySyncPluginKey);
  } finally {
    undo.stopCapturing();
  }
  return applied;
}
