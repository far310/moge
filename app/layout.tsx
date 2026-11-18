import type { Metadata } from "next";
import { Providers } from "@/app/providers";
import "@/styles/core/globals.css";
import "@/components/common/navigation/styles/navigation.scss";
export const metadata: Metadata = {
  title: {
    default: "墨格 MOGE · 把经历，写成一张能投的纸。",
    template: "%s · 墨格 MOGE",
  },
  description:
    "专注内容，自由排版。墨格是一个云端 Markdown 简历工作台，支持实时预览、主题定制、协作与导出。",
};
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
