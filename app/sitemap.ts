import type { MetadataRoute } from "next";
import { indexablePaths, metadataBase } from "./_seo/metadata";

/** 输出可索引页面的标准地址，排除工作台和带访问令牌的链接。 */
export default function sitemap(): MetadataRoute.Sitemap {
  return indexablePaths.map((path) => ({
    url: new URL(path, metadataBase).href,
  }));
}
