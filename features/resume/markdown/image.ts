/** 简历原稿的字符上限，插入内嵌图片前按序列化后的长度检查。 */
export const resumeMarkdownLimit = 150_000;

/** 判断地址是否为可直接渲染的 Base64 位图。SVG 等其他数据 URL 仍由默认规则处理。 */
export function isResumeImageDataUrl(url: string) {
  return /^data:image\/(?:png|jpeg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/]+={0,2}$/i.test(url);
}

/** 将 HTTP(S) 地址转成可安全写入 Markdown 图片目标的形式。 */
export function normalizeResumeImageUrl(value: string) {
  const url = new URL(value.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("图片地址必须使用 HTTP 或 HTTPS");
  return url.href.replace(/\(/g, "%28").replace(/\)/g, "%29");
}
