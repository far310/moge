// 仅在简历库加载其界面样式和真实纸面预览。
import "@/components/business/workspace/styles/dashboard.scss";
import "@/components/business/resume/styles/paper/index.scss";
import { Dashboard } from "@/components/business/workspace/dashboard";
export const metadata = { title: "我的简历" };
/** 通过简历工作台进入云端简历库。 */
export default function Page() {
  return <Dashboard />;
}
