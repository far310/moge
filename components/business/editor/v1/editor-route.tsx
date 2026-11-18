"use client";

import { Editor } from "@/components/business/editor/shared/editor";
import { CloudEditor } from "@/components/business/editor/cloud/cloud-editor";
import { useLibrary } from "@/features/resume/library/store";

export function EditorRoute({ id }: { id: string }) {
  const { library, ready } = useLibrary();
  if (!ready) return <div className="empty-state">正在载入简历…</div>;
  if (library.resumes.some((resume) => resume.id === id))
    return <Editor id={id} />;
  return <CloudEditor id={id} />;
}
