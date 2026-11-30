import type { Appearance } from "@/types/business/resume/model";
import {
  isResumeImageDataUrl,
  resumeEmbeddedImageLimit,
} from "../markdown/image";

/** 一份简历允许保存的装饰图数量。 */
export const paperDecorationLimit = 8;

/** 纸张图片仅接受可安全写入 CSS 的内嵌位图。 */
export function isPaperImage(value: string) {
  return (
    value.length <= resumeEmbeddedImageLimit && isResumeImageDataUrl(value)
  );
}

/** 将合法位图转成 CSS 背景值，同时供纸面和图片缩略图使用。 */
export function paperImageUrl(src: string) {
  return isPaperImage(src) ? `url("${src}")` : undefined;
}

/** 装饰图可选高度按纸宽换算，位置以图片可移动的范围为基准。 */
export type PaperDecoration = NonNullable<
  Appearance["paperDecorations"]
>[number];

/** 装饰图相对于正文的绘制位置，分页与导出沿用此值。 */
export type PaperDecorationLayer = NonNullable<PaperDecoration["layer"]>;

/** 纸张背景图的显示配置，旧稿沿用居中铺满。 */
export type PaperBackgroundStyle = NonNullable<
  Appearance["paperBackgroundStyle"]
>;

/** 新增背景图默认铺满整页，透明度和缩放以百分比表示。 */
export const defaultPaperBackgroundStyle: PaperBackgroundStyle = {
  fit: "cover",
  x: 50,
  y: 50,
  zoom: 100,
  opacity: 100,
};

/** 为显示、设置缩略图和打印提供同一组背景图样式。 */
export function getPaperBackgroundStyle(
  src: string,
  config = defaultPaperBackgroundStyle,
) {
  const anchor = `${config.x}% ${config.y}%`;
  return {
    backgroundImage: paperImageUrl(src),
    backgroundPosition: anchor,
    backgroundSize: config.fit,
    backgroundRepeat: "no-repeat",
    transformOrigin: anchor,
    scale: config.zoom / 100,
    opacity: config.opacity / 100,
  };
}
