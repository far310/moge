// 公开页仍支持下载简历，纸张版式与编辑器共用。
import "@/components/business/resume/styles/paper/index.scss";
import "@/components/business/resume/styles/icons.scss";
import { PublicPreview } from "@/components/business/sharing/public-preview";
export const metadata = {
  title: "简历预览",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicPreview token={token} />;
}
