import type { MetadataRoute } from "next";
import { metadataBase } from "./_seo/metadata";

/** 允许读取页面的 noindex 与分享卡片，API 无需被爬取。 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: new URL("/sitemap.xml", metadataBase).href,
  };
}
