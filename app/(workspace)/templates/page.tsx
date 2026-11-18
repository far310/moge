import { Suspense } from "react";
import { TemplateLibrary } from "@/components/business/templates/template-library";
import { WorkspaceLoading } from "@/components/business/workspace/loading/workspace-loading";
export const metadata = { title: "简历模板" };
export default function Page() {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <TemplateLibrary />
    </Suspense>
  );
}
