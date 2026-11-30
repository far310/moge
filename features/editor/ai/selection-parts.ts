import { validateTranslation, type TranslationBlocks } from "@/features/resume/translation/document-protocol";

/** 可写回的原稿文字区间。两端空白留在原稿内，模型只接收文字。 */
export type SelectionPart = { from: number; to: number; text: string };

/** 截除空白后返回实际替换位置，空选区不产生片段。 */
export function selectionPart(from: number, raw: string): SelectionPart | null {
  const text = raw.trim();
  if (!text) return null;
  const start = from + raw.length - raw.trimStart().length;
  return { from: start, to: start + text.length, text };
}

/** 给同一选区的文字按正文块分组并连续编号，保留模型改写所需的上下文。 */
export function selectionPayload(groups: SelectionPart[][]) {
  let id = 0;
  const blocks: TranslationBlocks = groups.map((group) => group.map(({ text }) => ({ id: id++, text })));
  return {
    text: groups.map((group) => group.map(({ text }) => text).join(" ")).join("\n"),
    blocks: id > 1 ? blocks : undefined,
  };
}

/** 完成时校验每个编号恰好出现一次。未完成的响应只把已闭合的片段用于预览。 */
export function readSelectionParts(blocks: TranslationBlocks, raw: string, partial = false) {
  if (!partial) {
    try { return validateTranslation(blocks, JSON.parse(raw)); }
    catch { return null; }
  }
  if (!raw.trimStart().startsWith("[")) return null;
  const count = blocks.reduce((sum, block) => sum + block.length, 0);
  const texts: (string | undefined)[] = new Array(count);
  for (const [object] of raw.matchAll(/\{(?:[^"{}]|"(?:[^"\\]|\\[\s\S])*")*\}/g)) {
    try {
      const { id, text } = JSON.parse(object);
      if (Number.isInteger(id) && id >= 0 && id < count && typeof text === "string" && text.trim() && !/[\r\n]/.test(text)) texts[id] = text.trim();
    } catch { /* 未闭合或格式错误的内容留到完整响应校验。 */ }
  }
  return texts.some((text) => text !== undefined) ? texts : null;
}
