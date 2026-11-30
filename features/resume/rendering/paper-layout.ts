import { getPaperSize } from "./paper";
import { paginate, type PaperPage } from "./pagination";
import { positionFreeSections } from "./section-position";

/** 去掉输出副本上的编辑控件与临时包裹，恢复对应的原稿块结构。 */
export function stripFreeLayoutEditing(paper: HTMLElement) {
  paper.removeAttribute("data-free-section-editing");
  paper.querySelectorAll("[data-export-ignore]").forEach((node) => node.remove());
  paper.querySelectorAll("[data-free-section-editor-wrapper]").forEach((node) => node.replaceWith(...node.childNodes));
}

/** 挂载可测量的离屏纸面；可见原稿优先沿用当前缩放上下文。 */
export function mountOffscreenPaper(element: HTMLElement, output = false) {
  const frame = document.createElement("div");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;pointer-events:none";
  frame.inert = true;
  const clone = element.cloneNode(true) as HTMLElement;
  clone.removeAttribute("id");
  clone.removeAttribute("data-testid");
  if (output && clone.hasAttribute("data-free-section-editing")) stripFreeLayoutEditing(clone);
  frame.append(clone);
  const host = element.offsetWidth ? element.parentElement ?? document.body : document.body;
  host.append(frame);
  return { clone, remove: () => frame.remove() };
}

/** 按原稿尺寸测量，避免编辑内边距影响打印换页与智能一页。 */
export function getOutputPaperPages(element: HTMLElement) {
  if (!element.hasAttribute("data-free-section-editing")) return getPaperPages(element);
  const { clone, remove } = mountOffscreenPaper(element, true);
  try {
    return getPaperPages(clone);
  } finally {
    remove();
  }
}

/** 在实际纸面上测量分页，返回预览和 PDF 共用的未缩放坐标。 */
export function getPaperPages(element: HTMLElement): PaperPage[] {
  const width = element.offsetWidth;
  if (!width) {
    // 手机上编辑时预览栏收起，仍按真实纸型计算导出页数。
    const { clone, remove } = mountOffscreenPaper(element);
    try {
      return clone.offsetWidth ? getPaperPages(clone) : [];
    } finally {
      remove();
    }
  }
  // 离屏或刚切换纸型的纸面也要先应用保存的坐标，再测量分页。
  positionFreeSections(element);
  const paper = getPaperSize(element.dataset.paperSize);
  const origin = element.getBoundingClientRect();
  const scale = origin.width / width;
  const styles = getComputedStyle(element);
  const lines: number[][] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  // 浮动装饰图可盖住正文，不构成独立的分页内容。
  const ignored = "style, [data-export-ignore], [data-paper-decorations]";
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!node.textContent?.trim() || node.parentElement?.closest(ignored)) continue;
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      lines.push([
        (rect.top - origin.top) / scale,
        (rect.bottom - origin.top) / scale,
      ]);
    }
  }
  const top = parseFloat(styles.paddingTop) || 0;
  const bottom = parseFloat(styles.paddingBottom) || 0;
  const height = (width * paper.heightMm) / paper.widthMm;
  // 可装进续页的图片、表格行和标题本身作为整体换页。
  for (const block of element.querySelectorAll("img, tr, h1, h2, h3, h4, h5, h6")) {
    if (block.closest(ignored)) continue;
    const rect = block.getBoundingClientRect();
    const start = (rect.top - origin.top) / scale;
    const end = (rect.bottom - origin.top) / scale;
    if (end > start && end - start + 1 <= height - top - bottom) {
      lines.push([start, end]);
    }
  }
  return paginate(
    element.scrollHeight,
    height,
    lines,
    top,
    bottom,
  );
}
