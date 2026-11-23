/** 硬换行用显式标签保存，连续或段尾的换行不会被 Markdown 当成空白折叠。 */
export const markdownHardBreak = "<br/>";

/** 匹配不带属性的换行标签，匹配结果的位置用于区分行内起点。 */
export const markdownHardBreakTag = /<br[ \t]*\/?>/i;

/** 仅当整个 HTML 片段由无属性换行标签和空白组成时返回换行次数。 */
export function countMarkdownHardBreaks(source: string): number {
  const parts = source.split(markdownHardBreakTag);
  return parts.every((part) => !part.trim()) ? parts.length - 1 : 0;
}
