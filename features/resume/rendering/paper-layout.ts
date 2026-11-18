import { getPaperSize } from "./paper";
import { paginate } from "./pagination";

export function getPaperPages(element: HTMLElement) {
  const width = element.offsetWidth;
  if (!width) return [];
  const paper = getPaperSize(element.dataset.paperSize);
  const origin = element.getBoundingClientRect();
  const scale = origin.width / width;
  const lines: number[][] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!node.textContent?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      lines.push([
        (rect.top - origin.top) / scale,
        (rect.bottom - origin.top) / scale,
      ]);
    }
  }
  return paginate(
    element.scrollHeight,
    (width * paper.heightMm) / paper.widthMm,
    lines,
    parseFloat(getComputedStyle(element).paddingTop) || 0,
  );
}
