import "@/components/business/editor/styles/editor.scss";
// 目录短线的尺寸和定位随页面加载，避免依赖可视化组件的异步样式。
import "@/components/business/editor/v2/template/simple-toc.scss";
import { EditorV2Route } from "@/components/business/editor/v2/editor-v2";

export const metadata = { title: "简历编辑器 V2" };

/** 从路由参数读取简历 ID，并挂载对应的编辑器工作区。 */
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
