// 原创模板页面共用作者工作区样式。
import "@/components/business/templates/styles/author.scss";
import { MyTemplates } from "@/components/business/templates/community/author";
export const metadata = { title: "我的模板" };
/** 通过工作台查看自己的原创模板。 */
export default function Page() {
  return <MyTemplates />;
}
