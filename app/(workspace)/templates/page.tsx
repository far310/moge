import { Suspense } from "react";
import { TemplateLibrary } from "@/components/template-library";
import { WorkspaceLoading } from "@/components/workspace-loading";
export const metadata = { title: "简历模板" };
export default function Page() {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <TemplateLibrary />
    </Suspense>
  );
}
