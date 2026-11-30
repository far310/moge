import "@/components/business/resume/styles/paper/index.scss";
import "@/components/business/templates/styles/library.scss";
import { Suspense } from "react";
import { TemplateLibrary } from "@/components/business/templates/template-library";
import { WorkspaceLoading } from "@/components/business/workspace/loading/workspace-loading";
export const metadata = { title: "简历模板" };
/** 模板库和编辑器使用相同的纸张样式及数据源。 */
export default function Page() {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <TemplateLibrary />
    </Suspense>
  );
}
