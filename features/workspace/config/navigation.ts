import { FileText, LayoutGrid, LayoutTemplate, UserRound } from "lucide-react";
/** 工作台左侧栏的路由、图标与标签。 */
export const workspaceLinks = [
  [FileText, "我的简历", "/resumes"],
  [LayoutGrid, "模板中心", "/templates"],
  [LayoutTemplate, "我的模板", "/my-templates"],
  [UserRound, "账号与会员", "/account"],
] as const;
