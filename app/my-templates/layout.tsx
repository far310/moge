import type { ReactNode } from "react";
import "@/components/business/workspace/styles/surfaces.scss";
import "@/components/business/templates/styles/author.scss";
import "@/components/business/templates/styles/submission-editor.scss";

/** 为新建、导入和编辑稿件提供独立页面；模板列表仍在个人工作台。 */
export default function TemplateWorkbenchLayout({ children }: { children: ReactNode }) {
  return <main className="template-workbench-page">{children}</main>;
}
