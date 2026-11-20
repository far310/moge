/** 编辑器和简历渲染共用的文字颜色与柔和高亮色板。 */
export const resumeTextColors = [
  { key: "gray", label: "灰色", text: "#676662", background: "#f8f8f7" },
  { key: "brown", label: "棕色", text: "#8b5844", background: "#f4eeee" },
  { key: "orange", label: "橙色", text: "#a94b10", background: "#fbecdd" },
  { key: "yellow", label: "黄色", text: "#90600e", background: "#fef9c3" },
  { key: "green", label: "绿色", text: "#28714e", background: "#dcfce7" },
  { key: "blue", label: "蓝色", text: "#256b98", background: "#e0f2fe" },
  { key: "purple", label: "紫色", text: "#7953a3", background: "#f3e8ff" },
  { key: "pink", label: "粉色", text: "#a73c73", background: "#fcf1f6" },
  { key: "red", label: "红色", text: "#b23841", background: "#ffe4e6" },
] as const;

/** 文字颜色与高亮背景分别存储，可独立清除或叠加。 */
export type ResumeTextColorKind = "text" | "background";

/** 校验可写入样式的六位色值，兼容旧工具栏写入的主题变量。 */
export function normalizeResumeTextColor(value: unknown) {
  if (typeof value !== "string") return null;
  if (/^#[\da-f]{6}$/i.test(value)) return value.toLowerCase();
  if (value === "var(--tt-bg-color)") return "#ffffff";
  return resumeTextColors.find(({ key }) => value === `var(--tt-color-highlight-${key})`)?.background ?? null;
}

/** Markdown 中仅识别由编辑器写出的行内色值标签。 */
export const resumeColorTags = {
  text: { tag: "span", attribute: "data-resume-color", property: "color" },
  background: { tag: "mark", attribute: "data-resume-background", property: "background-color" },
} as const;

/** 读取完整的起始标签，供 Markdown 预览识别，其他 HTML 继续按原规则处理。 */
export function readResumeColorTag(value: string) {
  const match = /^(?:<span data-resume-color="(#[\da-f]{6})"|<mark data-resume-background="(#[\da-f]{6})")>$/i.exec(value);
  if (!match) return null;
  return { ...resumeColorTags[match[1] ? "text" : "background"], color: (match[1] ?? match[2]).toLowerCase() };
}
