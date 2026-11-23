import { Suspense } from "react";
import { AdminRoot } from "@/components/business/admin/shell";
// 后台内容预览复用产品的纸张样式。
import "@/components/business/resume/styles/paper/index.scss";
import "@/components/business/admin/styles/admin.css";

/** 后台路由独立加载控制台样式，等待客户端会话和搜索参数就绪。 */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="adm-loading">正在载入管理后台…</div>}>
      <AdminRoot>{children}</AdminRoot>
    </Suspense>
  );
}
