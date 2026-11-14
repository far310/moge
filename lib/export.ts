import { fileName } from "./model";
import { downloadFile } from "./store";
import { paginate } from "./pagination";
export async function exportResume(
  element: HTMLElement,
  title: string,
  format: "png" | "pdf",
  beforeDownload?: () => Promise<void>,
) {
  await document.fonts.ready;
  const { toCanvas } = await import("html-to-image");
  const scale = 2;
  const width = element.offsetWidth;
  const lines: number[][] = [];
  const origin = element.getBoundingClientRect();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!node.textContent?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects()))
      lines.push([
        (rect.top - origin.top) / (origin.width / width),
        (rect.bottom - origin.top) / (origin.width / width),
      ]);
  }
  const canvas = await toCanvas(element, {
    pixelRatio: scale,
    backgroundColor: "#ffffff",
    cacheBust: true,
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
    format: "a4",
    compress: true,
  });
  const pageHeight = (width * 297) / 210;
  const pages = paginate(canvas.height / scale, pageHeight, lines);
  for (const [index, { start, end, top }] of pages.entries()) {
    const crop = document.createElement("canvas");
    crop.width = canvas.width;
    crop.height = Math.ceil(pageHeight * scale);
    const context = crop.getContext("2d");
    if (!context) throw Error("无法创建画布");
    context.fillStyle = "#ffffff";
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
    pdf.addImage(crop.toDataURL("image/png"), "PNG", 0, 0, 210, 297);
  }
  await beforeDownload?.();
  pdf.save(`${fileName(title)}.pdf`);
}
