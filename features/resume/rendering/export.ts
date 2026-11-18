import { fileName } from "../model/model";
import { downloadFile } from "@/lib/browser/download-file";
import { getPaperSize } from "./paper";
import { getPaperPages } from "./paper-layout";
export async function exportResume(
  element: HTMLElement,
  title: string,
  format: "png" | "pdf",
  beforeDownload?: () => Promise<void>,
) {
  // The preview is hidden while writing on a phone or in focus mode.
  if (!element.offsetWidth) {
    const frame = document.createElement("div");
    frame.style.cssText =
      "position:fixed;left:-10000px;top:0;pointer-events:none";
    const clone = element.cloneNode(true) as HTMLElement;
    clone.removeAttribute("id");
    frame.append(clone);
    document.body.append(frame);
    try {
      await exportResume(clone, title, format, beforeDownload);
    } finally {
      frame.remove();
    }
    return;
  }
  await document.fonts.ready;
  const { toCanvas } = await import("html-to-image");
  const scale = 2;
  const width = element.offsetWidth;
  const paper = getPaperSize(element.dataset.paperSize);
  const styles = getComputedStyle(element);
  const background = styles.backgroundColor;
  const pages = getPaperPages(element);
  const canvas = await toCanvas(element, {
    pixelRatio: scale,
    backgroundColor: background,
    cacheBust: true,
    filter: (node) =>
      !(node instanceof HTMLElement && node.hasAttribute("data-export-ignore")),
    style: { transform: "none", margin: "0", boxShadow: "none" },
    width,
    height: element.scrollHeight,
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
  for (const [index, { start, end, top }] of pages.entries()) {
    const crop = document.createElement("canvas");
    crop.width = canvas.width;
    crop.height = Math.ceil(pageHeight * scale);
    const context = crop.getContext("2d");
    if (!context) throw Error("无法创建画布");
    context.fillStyle = background;
    context.fillRect(0, 0, crop.width, crop.height);
    context.drawImage(
      canvas,
      0,
      Math.round(start * scale),
      canvas.width,
      Math.round((end - start) * scale),
      0,
      top * scale,
      canvas.width,
      Math.round((end - start) * scale),
    );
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
