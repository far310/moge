import { fileName } from "../model/model";
import { downloadFile } from "@/lib/browser/download-file";
import { getPaperSize } from "./paper";
import { getPaperPages, mountOffscreenPaper } from "./paper-layout";
import { clonePaperDecorations, createPaperPageBackground } from "./paper-page-background";
import { positionFreeSections } from "./section-position";
/** 按平台纸面实际布局导出 PNG 或 PDF。 */
export async function exportResume(
  element: HTMLElement,
  title: string,
  format: "png" | "pdf",
  beforeDownload?: () => Promise<void>,
) {
  // 手机隐藏预览时用离屏纸面测量；自由布局编辑中也用副本去掉内边距和工具。
  if (!element.offsetWidth || element.hasAttribute("data-free-section-editing")) {
    const { clone, remove } = mountOffscreenPaper(element, true);
    try {
      await exportResume(clone, title, format, beforeDownload);
    } finally {
      remove();
    }
    return;
  }
  await document.fonts.ready;
  const { toCanvas } = await import("html-to-image");
  const scale = 2;
  const width = element.offsetWidth;
  // PNG 也支持自由布局。首次进入手机编辑页时，离屏副本需要单独定位。
  if (format === "png") positionFreeSections(element);
  const paper = getPaperSize(element.dataset.paperSize);
  const styles = getComputedStyle(element);
  const background = styles.backgroundColor;
  const pages = format === "pdf" ? getPaperPages(element) : [];
  const height = element.scrollHeight;
  // 即使只有一页，用户图片也按完整纸型绘制，避免贴在切片边缘时被裁掉。
  const pageBackground = pages.length > 1 || (format === "pdf" && element.hasAttribute("data-paper-has-images"))
    ? createPaperPageBackground(element)
    : null;
  const behind = format === "pdf" ? clonePaperDecorations(element, "behind") : null;
  const front = format === "pdf" ? clonePaperDecorations(element, "front") : null;
  const canvas = await toCanvas(element, {
    pixelRatio: scale,
    backgroundColor: pageBackground?.repeatBackground ? undefined : background,
    cacheBust: true,
    filter: (node) =>
      !(node instanceof Element && (node.hasAttribute("data-export-ignore") ||
        (pageBackground?.repeatBackground && node.hasAttribute("data-paper-images")) ||
        ((behind || front) && node.hasAttribute("data-paper-decorations")))),
    style: {
      transform: "none", margin: "0", boxShadow: "none",
      // 纸面图片单独按纸型栅格化，留出透明正文，供每页合成。
      ...(pageBackground?.repeatBackground && { background: "none" }),
    },
    width,
    height,
  });
  if (format === "png") {
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("图片生成失败"))),
        "image/png",
      ),
    );
    await beforeDownload?.();
    downloadFile(blob, `${fileName(title)}.png`);
    return;
  }
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [paper.widthMm, paper.heightMm],
    compress: true,
  });
  const pageHeight = (width * paper.heightMm) / paper.widthMm;
  // 超长纸面可能被 html-to-image 缩小。按实际画布坐标裁切，避免后续页丢失。
  const pixelScale = canvas.height / height;
  /** 将已去掉编辑手柄的纸面图层栅格化一次，保留图层内的绘制顺序。 */
  async function rasterizePageLayer(layer: HTMLElement, layerHeight: number) {
    // 将定位放在外层，避免截图克隆从计算样式带走离屏的逻辑坐标。
    const frame = document.createElement("div");
    frame.style.cssText = "position:fixed;left:-10000px;top:0;pointer-events:none";
    Object.assign(layer.style, {
      position: "relative",
      isolation: "isolate",
      width: `${width}px`,
      height: `${layerHeight}px`,
    });
    frame.append(layer);
    document.body.append(frame);
    try {
      return await toCanvas(layer, {
        width,
        height: layerHeight,
        pixelRatio: pixelScale,
        skipFonts: true,
      });
    } finally {
      frame.remove();
    }
  }
  // 通高栏色只需渲染横截面；背景图和装饰图必须以整张纸计算。
  const backgroundCanvas = pageBackground && await rasterizePageLayer(pageBackground.layer,
    pageBackground.repeatBackground ? Math.ceil(pageHeight) : 4);
  // 两组装饰图分别栅格化一次，各页按相同顺序和位置合成。
  const behindCanvas = behind && await rasterizePageLayer(behind, Math.ceil(pageHeight));
  const frontCanvas = front && await rasterizePageLayer(front, Math.ceil(pageHeight));
  for (const [index, { start, end, top }] of pages.entries()) {
    const crop = document.createElement("canvas");
    crop.width = canvas.width;
    crop.height = Math.ceil(pageHeight * pixelScale);
    const context = crop.getContext("2d");
    if (!context) throw Error("无法创建画布");
    context.fillStyle = background;
    context.fillRect(0, 0, crop.width, crop.height);
    if (backgroundCanvas) {
      context.drawImage(backgroundCanvas, 0, 0, crop.width, crop.height);
    }
    if (behindCanvas) context.drawImage(behindCanvas, 0, 0, crop.width, crop.height);
    const sourceTop = Math.round(start * pixelScale);
    const sourceHeight = Math.round(end * pixelScale) - sourceTop;
    context.drawImage(
      canvas,
      0,
      sourceTop,
      canvas.width,
      sourceHeight,
      0,
      Math.round(top * pixelScale),
      canvas.width,
      sourceHeight,
    );
    if (frontCanvas) context.drawImage(frontCanvas, 0, 0, crop.width, crop.height);
    if (index) pdf.addPage();
    pdf.addImage(
      crop.toDataURL("image/png"),
      "PNG",
      0,
      0,
      paper.widthMm,
      paper.heightMm,
    );
  }
  await beforeDownload?.();
  pdf.save(`${fileName(title)}.pdf`);
}
