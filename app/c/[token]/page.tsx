import "@/components/business/editor/styles/editor.scss";
// 协作链接与普通编辑入口共用目录样式，避免等待编辑器异步加载。
import "@/components/business/editor/v2/template/simple-toc.scss";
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
