import type { Metadata } from "next";
import { platformOrigin } from "@/server/config/origin";

/** 站点地图只列出可匿名发现的页面。 */
export const indexablePaths = ["/", "/help", "/templates"] as const;

/** 网站的标准来源，优先使用部署构建时传入的公开站点地址。 */
export const metadataBase = new URL(
  process.env.NEXT_PUBLIC_APP_ORIGIN || platformOrigin(),
);

/** 私有页面与持链接访问的页面均退出搜索收录。 */
export const noIndex = { index: false, follow: false };

/** 首页标题与站点品牌文案。 */
export const siteName = "墨格 MOGE";
/** 首页标题突出在线制作和 AI 修改两个用途。 */
export const homeTitle = "墨格 MOGE · AI 简历修改与在线 Markdown 简历制作";
/** 首页搜索摘要和社交分享共用的功能说明。 */
export const homeDescription =
  "用墨格在线制作和修改简历。AI 支持整份简历诊断、选区润色、扩写、缩写、纠错和整篇翻译，改写建议可先预览再应用。支持 Markdown 简历模板、实时预览、自定义排版、PDF 导出、链接分享与云端协作。";

/** 为公开页面和简历快照生成页面描述及社交卡片。仅可索引页面传入标准路径。 */
export function pageMetadata(
  title: string,
  description: string,
  path?: (typeof indexablePaths)[number],
): Metadata {
  const socialTitle = path === "/" ? title : title + " · " + siteName;
  const images = [
    {
      url: "/brand/moge-resume-card.png",
      width: 1200,
      height: 630,
      alt: "墨格 MOGE · 在线 Markdown 简历制作",
    },
  ];
  return {
    title: path === "/" ? { absolute: title } : title,
    description,
    ...(path
      ? {
          alternates: { canonical: path },
          robots: { index: true, follow: true },
        }
      : { robots: noIndex }),
    openGraph: {
      type: "website",
      locale: "zh_CN",
      siteName,
      title: socialTitle,
      description,
      url: path,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images,
    },
  };
}
