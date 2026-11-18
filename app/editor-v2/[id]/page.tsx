import "@/components/business/editor/styles/editor.scss";
import { EditorV2Route } from "@/components/business/editor/v2/editor-v2";

export const metadata = { title: "简历编辑器 V2" };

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
      <EditorV2Route id={id} />
    </>
  );
}
