import "@/components/business/resume/styles/paper/index.scss";
import "@/components/business/templates/styles/library.scss";
import { Suspense } from "react";
import { TemplateLibrary } from "@/components/business/templates/template-library";
import { WorkspaceLoading } from "@/components/business/workspace/loading/workspace-loading";
import { pageMetadata } from "@/app/_seo/metadata";

/** 模板目录的搜索摘要与分享卡片。 */
export const metadata = pageMetadata(
  "简历模板",
  "浏览墨格的 Markdown 简历模板和社区作品，预览纸张排版并选用适合求职场景的模板。",
  "/templates",
);
/** 模板库和编辑器使用相同的纸张样式及数据源。 */
export default function Page() {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <TemplateLibrary />
    </Suspense>
  );
}
