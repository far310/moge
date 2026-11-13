import { Suspense } from "react";
import { TemplateLibrary } from "@/components/template-library";
export const metadata = { title: "简历模板" };
export default function Page() {
  return (
    <Suspense fallback={<p>正在打开模板中心…</p>}>
      <TemplateLibrary />
    </Suspense>
  );
}
