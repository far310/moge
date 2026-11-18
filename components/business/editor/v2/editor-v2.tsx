"use client";

import { Editor } from "@/components/business/editor/shared/editor";
import { CloudEditor } from "@/components/business/editor/cloud/cloud-editor";
import { useLibrary } from "@/features/resume/library/store";

/** 按简历来源打开本地或云端文档，使用 V2 的官方模板界面。 */
export function EditorV2Route({ id }: { id: string }) {
  const { library, ready } = useLibrary();
  if (!ready) return <div className="empty-state">正在载入简历…</div>;
  if (library.resumes.some((resume) => resume.id === id))
    return <Editor id={id} variant="simple" />;
  return <CloudEditor id={id} variant="simple" />;
}
