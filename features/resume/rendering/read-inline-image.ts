import {
  isResumeImageDataUrl,
  resumeEmbeddedImageLimit,
} from "../markdown/image";

/** 读取本地位图并返回可保存的数据 URL，大图压缩时保留透明通道并响应取消。 */
export async function readInlineImage(
  file: File,
  _progress?: unknown,
  signal?: AbortSignal,
) {
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("图片读取失败"));
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
  signal?.throwIfAborted();
  if (!isResumeImageDataUrl(source))
    throw new Error("请选择 PNG、JPEG、WebP 或其他位图格式");
  if (source.length <= resumeEmbeddedImageLimit) return source;

  const bitmap = await createImageBitmap(file);
  try {
    signal?.throwIfAborted();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前浏览器无法压缩图片，请使用图片地址");
    for (const maxSide of [960, 640, 400, 240]) {
      const scale = Math.min(
        1,
        maxSide / Math.max(bitmap.width, bitmap.height),
      );
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL("image/webp", 0.78);
      if (
        compressed.length <= resumeEmbeddedImageLimit &&
        isResumeImageDataUrl(compressed)
      )
        return compressed;
    }
    throw new Error("图片压缩后仍然过大，请使用图片地址");
  } finally {
    bitmap.close();
  }
}
