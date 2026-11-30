// 公开页仍支持下载简历，纸张版式与编辑器共用。
import "@/components/business/resume/styles/paper/index.scss";
import "@/components/business/resume/styles/icons.scss";
import { PublicPreview } from "@/components/business/sharing/public-preview";
import { pageMetadata } from "@/app/_seo/metadata";

/** 使用通用卡片，避免爬虫缓存简历的姓名、照片和正文。 */
export const metadata = pageMetadata(
  "简历预览",
  "打开链接查看通过墨格发布的简历快照。",
);

/** 使用链接令牌打开发布快照的阅读页。 */
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicPreview token={token} />;
}
