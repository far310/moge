import { Suspense } from "react";
import { AdminRoot } from "@/components/business/admin/shell";
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="adm-loading">正在载入管理后台…</div>}>
      <AdminRoot>{children}</AdminRoot>
    </Suspense>
  );
}
