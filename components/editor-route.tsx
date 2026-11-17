"use client";

import { Editor } from "@/components/editor";
import { CloudEditor } from "@/components/platform/cloud-editor";
import { useLibrary } from "@/lib/store";

export function EditorRoute({ id }: { id: string }) {
  const { library, ready } = useLibrary();
  if (!ready) return <div className="empty-state">正在载入简历…</div>;
  if (library.resumes.some((resume) => resume.id === id))
    return <Editor id={id} />;
  return <CloudEditor id={id} />;
}
