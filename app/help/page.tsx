import "@/components/business/help/styles/help.scss";
import { HelpPage } from "@/components/business/help/help-page";
import { pageMetadata } from "@/app/_seo/metadata";

/** 使用指南的搜索摘要与分享卡片。 */
export const metadata = pageMetadata(
  "使用指南",
  "查看墨格 Markdown 简历制作指南，了解如何编辑简历、调整排版、导出 PDF 及发布分享。",
  "/help",
);

/** 使用指南路由入口。 */
export default function Page() {
  return <HelpPage />;
}
