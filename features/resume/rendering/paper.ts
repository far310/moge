export const paperSizeIds = ["a4", "a5", "letter"] as const;

export const paperSizes = [
  { id: "a4", label: "A4", widthMm: 210, heightMm: 297 },
  { id: "a5", label: "A5", widthMm: 148, heightMm: 210 },
  { id: "letter", label: "Letter", widthMm: 215.9, heightMm: 279.4 },
] as const;

export function getPaperSize(id?: string) {
  const paper = paperSizes.find((size) => size.id === id) || paperSizes[0];
  return {
    ...paper,
    width: Math.round((paper.widthMm * 96) / 25.4),
    height: Math.round((paper.heightMm * 96) / 25.4),
  };
}

export const paperColors = [
  { label: "纯白", value: "#ffffff" },
  { label: "米白", value: "#fffcf5" },
  { label: "浅灰", value: "#f3f4f6" },
  { label: "淡蓝", value: "#f0f6fc" },
] as const;
