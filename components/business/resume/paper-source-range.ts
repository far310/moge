import type { ExtraProps } from "react-markdown";

/** 纸面内容块在原始 Markdown 中的起止偏移，仅供编辑器预览定位。 */
export type PaperSourceAttributes = {
  "data-paper-source-start": number;
  "data-paper-source-end": number;
};

/** 将 Markdown 片段内的节点位置换算为整个原稿的位置。 */
export function paperSourceAttributes(node: ExtraProps["node"], start: number): PaperSourceAttributes | undefined {
  const from = node?.position?.start.offset;
  const to = node?.position?.end.offset;
  if (from === undefined || to === undefined) return undefined;
  return { "data-paper-source-start": start + from, "data-paper-source-end": start + to };
}
