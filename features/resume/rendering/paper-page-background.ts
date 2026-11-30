import type { PaperDecorationLayer } from "./paper-images";

/** 拆开 CSS 背景图层，颜色函数和渐变内部的逗号仍属于当前图层。 */
function backgroundLayers(value: string) {
  const layers: string[] = [];
  let nesting = 0;
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (character === "(") nesting++;
    if (character === ")") nesting--;
    if (character === "," && !nesting) {
      layers.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  layers.push(value.slice(start).trim());
  return layers;
}

/** 复制一张纸的装饰图，可只提取指定层级；空层无需栅格化。 */
export function clonePaperDecorations(paper: HTMLElement, side?: PaperDecorationLayer) {
  const source = paper.querySelector<HTMLElement>(":scope > [data-paper-decorations]");
  if (!source) return null;
  const layer = source.cloneNode(true) as HTMLElement;
  layer.setAttribute("aria-hidden", "true");
  layer.querySelectorAll("[data-export-ignore]").forEach((node) => node.remove());
  if (side) {
    for (const image of layer.querySelectorAll<HTMLElement>("[data-decoration-layer]")) {
      if (image.dataset.decorationLayer !== side) image.remove();
    }
  }
  return layer.childElementCount ? layer : null;
}

/** 提取整页背景。纸面有背景图片时，每页重绘完整的 CSS 背景与配套图层。 */
export function createPaperPageBackground(paper: HTMLElement) {
  const styles = getComputedStyle(paper);
  const images = paper.querySelector<HTMLElement>(":scope > [data-paper-images]");
  // 装饰图需要在正文切片下绘制，纸张底色也要移到独立背景。
  const repeatBackground = Boolean(images || paper.querySelector(":scope > [data-paper-decorations]"))
    || /\burl\(/i.test(styles.backgroundImage);
  const columns = paper.querySelector(".resume-two-column, .resume-section-columns");
  if (!repeatBackground && !columns) return null;

  const background = document.createElement("div");
  background.style.backgroundColor = styles.backgroundColor;
  if (repeatBackground) {
    // 保留图层顺序和定位盒。百分比、cover 等尺寸按单张纸计算。
    Object.assign(background.style, {
      backgroundImage: styles.backgroundImage,
      backgroundSize: styles.backgroundSize,
      backgroundPosition: styles.backgroundPosition,
      backgroundRepeat: styles.backgroundRepeat,
      backgroundOrigin: styles.backgroundOrigin,
      backgroundClip: styles.backgroundClip,
      backgroundBlendMode: styles.backgroundBlendMode,
      boxSizing: "border-box",
      padding: styles.padding,
      borderStyle: styles.borderStyle,
      borderWidth: styles.borderWidth,
      borderColor: "transparent",
    });
  } else {
    // 纯 CSS 的通高横向渐变沿纵向延伸，局部装饰随正文切片保留。
    const sizes = backgroundLayers(styles.backgroundSize);
    const positions = backgroundLayers(styles.backgroundPositionX);
    const gradients: string[] = [];
    const widths: string[] = [];
    const offsets: string[] = [];
    backgroundLayers(styles.backgroundImage).forEach((image, index) => {
      const size = sizes[index % sizes.length].split(/\s+/);
      if (!/^linear-gradient\((?:to (?:right|left)|90deg|270deg),/.test(image)
        || ![undefined, "auto", "100%"].includes(size[1])) return;
      gradients.push(image);
      widths.push(size[0] + " 100%");
      offsets.push(positions[index % positions.length] + " top");
    });
    if (gradients.length) {
      background.style.backgroundImage = gradients.join(", ");
      background.style.backgroundSize = widths.join(", ");
      background.style.backgroundPosition = offsets.join(", ");
      background.style.backgroundRepeat = "no-repeat";
    }
  }

  if (images) {
    // 用户图片按整张纸复用，分页和 PDF 使用一致的大小与位置。
    const layer = images.cloneNode(true) as HTMLElement;
    layer.style.zIndex = "auto";
    background.append(layer);
  }

  const box = paper.getBoundingClientRect();
  const scale = box.width / paper.offsetWidth;
  // 参考模板的底色与原有分隔线可能画在网格栏位上，按实际拖拽后的边界延伸。
  for (const lane of columns?.querySelectorAll(":scope > [data-column], :scope > [data-resume-column]") ?? []) {
    const computed = getComputedStyle(lane);
    if (computed.backgroundColor === "rgba(0, 0, 0, 0)"
      && computed.borderLeftWidth === "0px" && computed.borderRightWidth === "0px") continue;
    const bounds = lane.getBoundingClientRect();
    const strip = document.createElement("div");
    Object.assign(strip.style, {
      position: "absolute",
      insetBlock: "0",
      left: String((bounds.left - box.left) / scale) + "px",
      width: String(bounds.width / scale) + "px",
      boxSizing: "border-box",
      backgroundColor: computed.backgroundColor,
      backgroundClip: computed.backgroundClip,
      borderLeft: computed.borderLeft,
      borderRight: computed.borderRight,
    });
    background.append(strip);
  }
  return repeatBackground || background.style.backgroundImage || background.childElementCount
    ? { layer: background, repeatBackground }
    : null;
}
