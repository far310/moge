/** 简历原稿的字符上限，插入内嵌图片前按序列化后的长度检查。 */
export const resumeMarkdownLimit = 150_000;

/** 内嵌图片压缩后的字符上限，正文和纸张图片共用。 */
export const resumeEmbeddedImageLimit = 90_000;

/** 正文与纸面图片共用这份可保存的位图 MIME 类型。 */
export const resumeImageMimeTypes: readonly string[] = [
  "image/png", "image/jpeg", "image/webp", "image/gif", "image/avif",
  "image/bmp", "image/x-icon", "image/vnd.microsoft.icon",
];

/** 判断地址是否为可直接渲染的 Base64 位图。SVG 等其他数据 URL 仍由默认规则处理。 */
export function isResumeImageDataUrl(url: string) {
  const match = /^data:(image\/[a-z0-9.-]+);base64,[a-z0-9+/]+={0,2}$/i.exec(url);
  return !!match && resumeImageMimeTypes.includes(match[1].toLowerCase());
}

/** 将 HTTP(S) 地址转成可安全写入 Markdown 图片目标的形式。 */
export function normalizeResumeImageUrl(value: string) {
  const url = new URL(value.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("图片地址必须使用 HTTP 或 HTTPS");
  return url.href.replace(/\(/g, "%28").replace(/\)/g, "%29");
}
