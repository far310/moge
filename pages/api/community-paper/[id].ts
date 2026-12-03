import { randomUUID } from "node:crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { handlePlatformRequest } from "@/server/http/platform";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import { isPaperImage } from "@/features/resume/rendering/paper-images";
import { samplePortraitPath } from "@/features/templates/config/sample-portrait";
import type { CommunityDraft } from "@/types/business/templates/community";

/** 保留已审核的嵌入图片，去除 React 预加载标签和历史正文中的外链图片。 */
function filterImages(parent: DefaultTreeAdapterTypes.ParentNode) {
  parent.childNodes = parent.childNodes.filter((node) => {
    if (!("tagName" in node)) return true;
    if (node.tagName === "link") return false;
    if (node.tagName === "img") {
      const src = node.attrs.find(({ name }) => name === "src")?.value ?? "";
      return src === samplePortraitPath || isPaperImage(src);
    }
    filterImages(node);
    return true;
  });
}

/** 复用审核纸面并仅返回静态展示结果，原始 Markdown 留在服务端。 */
export function renderCommunityPreview(draft: CommunityDraft) {
  const fragment = parseFragment(renderToStaticMarkup(createElement(ResumePaper, {
    markdown: draft.markdown,
    appearance: draft.appearance,
    compact: true,
  }), {
    // 多张纸面共存时，自定义样式只能匹配当前响应。
    identifierPrefix: "community-" + randomUUID(),
  }));
  filterImages(fragment);
  return serialize(fragment);
}

/** 纸面静态渲染使用 Node 的 Pages API 环境，权限和错误沿用平台 API。 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).end();
    return;
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers.set(name, value);
  }
  const request = new Request(new URL(req.url ?? "/", "http://localhost"), { headers });
  const response = await handlePlatformRequest(request, {
    params: Promise.resolve({ path: ["community", String(req.query.id), "preview"] }),
  }, renderCommunityPreview);
  for (const [name, value] of response.headers) res.setHeader(name, value);
  res.status(response.status).send(await response.text());
}
