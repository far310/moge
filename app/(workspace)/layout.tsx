import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/business/workspace/workspace-shell";
// 工作台布局与加载样式随路由组加载。
import "@/components/business/workspace/styles/shell.scss";
import "@/components/business/workspace/styles/surfaces.scss";
import "@/components/business/workspace/loading/nav-spinner.scss";
import "@/components/business/workspace/loading/workspace-loading.scss";
import "@/components/business/templates/community/loading/skeleton.scss";

/** 为工作台路由组提供共享导航与账号入口。 */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
