import { Suspense } from "react";
import { TemplateLibrary } from "@/components/template-library";
import { BrandLoading } from "@/components/brand/folded-paper-loader";
export const metadata = { title: "简历模板" };
export default function Page() {
  return (
    <Suspense fallback={<BrandLoading label="正在打开模板中心…" />}>
      <TemplateLibrary />
    </Suspense>
  );
}
