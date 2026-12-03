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
  const groups: number[][] = [];
  // 按实际阅读栏分别记录块，跨越装饰或编辑器包装层时也能找回同栏正文。
  const lanes = new Map<Element | null, Element[]>();
  for (const block of element.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,tr,img,blockquote,pre")) {
    if (block.closest(ignored) || block.parentElement?.closest("li,tr,blockquote,pre")) continue;
    const lane = block.closest("[data-section-position],[data-column],[data-resume-column]");
    if (!lanes.has(lane)) lanes.set(lane, []);
    lanes.get(lane)!.push(block);
  }
  /** 将屏幕上的块坐标还原为原稿坐标，保护可同行阅读的标题与短正文。 */
  function keepTogether(first: Element, last: Element, tail = last.getBoundingClientRect().bottom) {
    const start = (first.getBoundingClientRect().top - origin.top) / scale;
    const end = (tail - origin.top) / scale;
    if (end > start) groups.push([start, end]);
  }
  for (const blocks of lanes.values()) {
    blocks.forEach((block, index) => {
      const next = blocks[index + 1];
      if (block.matches("li")) {
        keepTogether(block, block);
        // 条目可自然拆页，但尽量让最后两个要点同页，避免孤立的收尾要点。
        if (next?.matches("li:last-child") && next.parentElement === block.parentElement) keepTogether(block, next);
      }
      if (!next || !block.matches("h1,h2,h3,h4,h5,h6")) return;
      let body = next;
      const detail = blocks[index + 2];
      if (next.matches("p") && detail?.matches("li") && (next.textContent ?? "").length <= 100) body = detail;
      // 相邻章标题与条目标题逐段衔接；长段落只携带开头两行。
      range.selectNodeContents(body);
      const rects = Array.from(range.getClientRects()).filter(rect => rect.height && rect.width);
      const firstLine = rects.find(rect => rect.height <= 2 * parseFloat(getComputedStyle(body).fontSize) * scale);
      const lineHeight = parseFloat(getComputedStyle(body).lineHeight) || parseFloat(styles.fontSize) * 1.7;
      const limit = firstLine ? firstLine.bottom + lineHeight * scale : body.getBoundingClientRect().bottom;
      keepTogether(block, body, Math.min(body.getBoundingClientRect().bottom, limit));
    });
  }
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
  // 查找真实双栏之后的首个通栏章，编辑器包装层和缩放不会影响换页锚点。
  const opening = element.hasAttribute("data-break-after-opening-columns") && element.querySelector(".resume-two-column");
  const continuation = opening && Array.from(element.querySelectorAll("h2")).find(heading =>
    !heading.closest(".resume-two-column") && (opening.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING));
  const sectionBreak = continuation ? (continuation.getBoundingClientRect().top - origin.top) / scale : undefined;
  return paginate(
    element.scrollHeight,
    height,
    lines,
    top,
    bottom,
    sectionBreak,
    groups,
  );
}

/** 智能一页按剩余高度缩小原字号，保留编辑器允许的最小比例。 */
export function nextPaperFitScale(scale: number, contentHeight: number, paperHeight: number) {
  return contentHeight > paperHeight + 1 && scale > 0.75
    ? Math.max(0.75, scale * ((paperHeight - 38) / contentHeight))
    : scale;
}

/** 为只读纸面应用智能一页并分页。输入字号是保存值，可在图片或字体加载后重复计算。 */
export function getFittedPaperPages(element: HTMLElement, fontSize: number, fit: boolean) {
  if (!fit) return getPaperPages(element);
  const { height } = getPaperSize(element.dataset.paperSize);
  let scale = 1;
  for (;;) {
    element.style.setProperty("--resume-size", fontSize * scale + "px");
    const pages = getPaperPages(element);
    const nextScale = nextPaperFitScale(scale, pages.at(-1)?.end ?? 0, height);
    if (nextScale === scale) return pages;
    scale = nextScale;
  }
}
