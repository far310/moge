import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";
import "./product-design.css";
import "./brand-home.css";
import "lenis/dist/lenis.css";
import "./brand-motion.css";
import "./studio.css";
export const metadata: Metadata = {
  title: {
    default: "墨格 MOGE · 把经历，写成一张能投的纸。",
    template: "%s · 墨格 MOGE",
  },
  description:
    "专注内容，自由排版。墨格是一款无需登录的 Markdown 简历制作工具，支持实时预览、主题定制、本地保存与导出。",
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
