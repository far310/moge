import { defaultImageTransform, readImageFrameAngle, readImageRotation, type ImageTransform } from "../rendering/image-transform";

/** 正文图片支持的对齐方式，不影响证件照。 */
export type ResumeImageAlignment = "left" | "center" | "right";

/** 校验原稿和协作节点中的对齐值，未设置时沿用模板默认布局。 */
export function readImageAlignment(value: unknown): ResumeImageAlignment | null {
  return value === "left" || value === "center" || value === "right" ? value : null;
}

/** 限制持久化宽度；渲染时仍受当前容器实际宽度限制。 */
export function readImageWidth(value: unknown): number | null {
  const width = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value))
    ? Math.round(Number(value)) : 0;
  return width > 0 && width <= 4096 ? width : null;
}

/** 正文图片的变换和浮层选项，可连同旧版布局一并存入图片标题。 */
export type ResumeImageOptions = ImageTransform & { aboveText: boolean; offsetX: number; offsetY: number };

/** 普通图片仍然随文字排版，并初始化为原始方向。 */
export const defaultResumeImageOptions: ResumeImageOptions = { aboveText: false, offsetX: 0, offsetY: 0, ...defaultImageTransform };

/** 读取相对锚点的纸面像素，限制手改原稿中的异常坐标。 */
export function readImageOffset(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(-16000, Math.min(16000, Math.round(value))) || 0;
}

/** 从标准 Markdown 图片标题读取 v1 到 v4 的布局元数据，普通标题保持兼容。 */
export function readImageLayout(title: string | null | undefined) {
  const match = /^moge:image:v([1234]):(left|center|right|-):(\d{1,4})(?::([01]):([^|]*))?\|([^]*)$/.exec(title ?? "");
  if (match && (match[1] !== "1") === (match[4] !== undefined)) {
    try {
      const modern = match[1] === "4";
      const parts = modern
        ? /^([01]):(\d{1,3}(?:\.\d)?):([01])([01]):(-|0|90|270):(-?\d{1,5}):(-?\d{1,5}):(.*)$/.exec(match[5])
        : match[1] === "3" ? /^([01]):(0|90|180|270):([01])([01]):(.*)$/.exec(match[5]) : null;
      if ((modern || match[1] === "3") && !parts) throw new Error("Invalid image layout");
      const options: ResumeImageOptions = { ...defaultResumeImageOptions };
      if (parts) {
        options.aboveText = parts[1] === "1";
        options.rotation = readImageRotation(Number(parts[2]));
        options.flipX = parts[3] === "1";
        options.flipY = parts[4] === "1";
        if (modern) {
          options.frameAngle = readImageFrameAngle(Number(parts[5]));
          options.offsetX = readImageOffset(Number(parts[6]));
          options.offsetY = readImageOffset(Number(parts[7]));
        }
      }
      return { alignment: readImageAlignment(match[2]), width: readImageWidth(match[3]),
        captionVisible: match[4] === "1", caption: decodeURIComponent(parts?.[modern ? 8 : 5] ?? match[5] ?? ""),
        title: match[6] || null, ...options };
    } catch { /* 手改产生的无效编码按普通图片标题展示。 */ }
  }
  return { alignment: null, width: null, captionVisible: false, caption: "", title: title || null,
    ...defaultResumeImageOptions };
}

/** 仅在保存浮动坐标或自由旋转时使用 v4，其余继续使用旧格式。 */
export function writeImageLayout(
  title: string | null, alignment: unknown, width: unknown, caption = "", captionVisible = false,
  options: Partial<ResumeImageOptions> = {},
) {
  const align = readImageAlignment(alignment);
  const pixels = readImageWidth(width);
  const layout = `${align ?? "-"}:${pixels ?? 0}`;
  const rotation = readImageRotation(options.rotation);
  const offsetX = readImageOffset(options.offsetX);
  const offsetY = readImageOffset(options.offsetY);
  const frameAngle = readImageFrameAngle(options.frameAngle);
  const modern = offsetX !== 0 || offsetY !== 0 || frameAngle != null || rotation % 90 !== 0;
  if (modern || options.aboveText || rotation || options.flipX || options.flipY || caption || captionVisible) {
    const encoded = new URLSearchParams({ c: caption }).toString().slice(2).replace(/\+/g, "%20");
    if (modern) {
      return `moge:image:v4:${layout}:${captionVisible ? 1 : 0}:${options.aboveText ? 1 : 0}:${rotation}:${options.flipX ? 1 : 0}${options.flipY ? 1 : 0}:${frameAngle ?? "-"}:${offsetX}:${offsetY}:${encoded}|${title ?? ""}`;
    }
    if (options.aboveText || rotation || options.flipX || options.flipY) {
      return `moge:image:v3:${layout}:${captionVisible ? 1 : 0}:${options.aboveText ? 1 : 0}:${rotation}:${options.flipX ? 1 : 0}${options.flipY ? 1 : 0}:${encoded}|${title ?? ""}`;
    }
    return `moge:image:v2:${layout}:${captionVisible ? 1 : 0}:${encoded}|${title ?? ""}`;
  }
  return align || pixels ? `moge:image:v1:${layout}|${title ?? ""}` : title;
}
