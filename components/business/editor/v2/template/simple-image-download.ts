import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { isResumeImageDataUrl } from "@/features/resume/markdown/image";

/** 仅为项目已支持的图片 URL 提供下载，不接受其他协议。 */
export function getDownloadSource(node: ProseMirrorNode) {
  if (node.type.name !== "image" || typeof node.attrs.src !== "string") return null;
  const source = node.attrs.src;
  if (isResumeImageDataUrl(source)) return source;
  try {
    const url = new URL(source);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** 下载已校验的图片地址，跨域或网络失败时通过编辑器通知反馈。 */
export async function downloadResumeImage(source: string, owner: Document, notice: (message: string) => void) {
  let objectUrl: string | undefined;
  try {
    let href = source;
    if (!isResumeImageDataUrl(source)) {
      const response = await fetch(source, { credentials: "omit", signal: AbortSignal.timeout(8000) });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) throw new Error("图片不可下载");
      objectUrl = URL.createObjectURL(await response.blob());
      href = objectUrl;
    }
    const link = owner.createElement("a");
    link.href = href;
    link.download = "简历图片";
    owner.body.append(link);
    link.click();
    link.remove();
  } catch {
    notice("无法下载图片，请检查原地址是否可访问或允许跨域读取");
  } finally {
    const url = objectUrl;
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
