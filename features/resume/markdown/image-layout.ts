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

/** 从标准 Markdown 图片标题读取布局元数据，普通标题保持兼容。 */
export function readImageLayout(title: string | null | undefined) {
  const match = /^moge:image:v(1|2):(left|center|right|-):(\d{1,4})(?::([01]):([^|]*))?\|([^]*)$/.exec(title ?? "");
  if (match && (match[1] === "2") === (match[4] !== undefined)) {
    try {
      return { alignment: readImageAlignment(match[2]), width: readImageWidth(match[3]),
        captionVisible: match[4] === "1", caption: decodeURIComponent(match[5] ?? ""), title: match[6] || null };
    } catch { /* 手改产生的无效编码按普通图片标题展示。 */ }
  }
  return { alignment: null, width: null, captionVisible: false, caption: "", title: title || null };
}

/** 带图注的图片用 v2 分别保存说明、开关与原始标题；普通布局沿用 v1。 */
export function writeImageLayout(title: string | null, alignment: unknown, width: unknown, caption = "", captionVisible = false) {
  const align = readImageAlignment(alignment);
  const pixels = readImageWidth(width);
  const layout = `${align ?? "-"}:${pixels ?? 0}`;
  if (caption || captionVisible) {
    const encoded = new URLSearchParams({ c: caption }).toString().slice(2).replace(/\+/g, "%20");
    return `moge:image:v2:${layout}:${captionVisible ? 1 : 0}:${encoded}|${title ?? ""}`;
  }
  return align || pixels ? `moge:image:v1:${layout}|${title ?? ""}` : title;
}
