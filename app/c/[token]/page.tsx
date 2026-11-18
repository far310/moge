import "@/components/business/editor/styles/editor.scss";
import { CollaborativeLink } from "@/components/business/editor/cloud/cloud-editor";
export const metadata = {
  title: "共同编辑简历",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  // 路由标记没有布局盒，让挂在 body 上的弹窗也能使用本页样式。
  return (
    <>
      <template data-moge-style="editor" />
      <CollaborativeLink token={token} />
    </>
  );
}
