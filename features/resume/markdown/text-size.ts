/** 正文字号菜单的常用像素值，可用原稿保存 8–48 之间的整数。 */
export const resumeTextSizes = [8, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48] as const;

/** 校验字号，避免将任意字符串写进 CSS 声明。 */
export function readResumeTextSize(value: unknown) {
  const size = typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : value;
  return typeof size === "number" && Number.isInteger(size) && size >= 8 && size <= 48 ? size : undefined;
}

/** 解析编辑器约定的单属性标签，给纸面、目录和 Markdown 投影复用。 */
export function readResumeTextSizeTag(tag: string) {
  return readResumeTextSize(/^<span data-resume-size="(\d{1,2})">$/.exec(tag)?.[1]);
}
