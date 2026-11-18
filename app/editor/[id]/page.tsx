import "@/components/business/editor/styles/editor.scss";
import { EditorRoute } from "@/components/business/editor/v1/editor-route";
export const metadata = { title: "简历编辑器" };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // 路由标记没有布局盒，让挂在 body 上的弹窗也能使用本页样式。
  return (
    <>
      <template data-moge-style="editor" />
      <EditorRoute id={id} />
    </>
  );
}
