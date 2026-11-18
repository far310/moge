import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/business/workspace/workspace-shell";
// 工作台只加载等待状态，不再加载旧页面布局与卡片样式。
import "@/components/business/workspace/loading/nav-spinner.scss";
import "@/components/business/workspace/loading/workspace-loading.scss";
import "@/components/business/templates/community/loading/skeleton.scss";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
