import {
  homeDescription,
  homeTitle,
  metadataBase,
  noIndex,
  siteName,
} from "./_seo/metadata";
import type { Metadata } from "next";
import { Providers } from "@/app/providers";
import "@/styles/core/globals.css";
import "@/components/common/navigation/styles/navigation.scss";
/** 设置站点品牌、标准域名及默认索引策略。 */
export const metadata: Metadata = {
  metadataBase,
  title: { default: homeTitle, template: "%s · " + siteName },
  description: homeDescription,
  robots: noIndex,
};

/** 渲染中文文档及全站共用服务。 */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
