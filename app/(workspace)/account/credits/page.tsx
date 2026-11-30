// 账号概览、会员权益和积分沿用同一套页面样式。
import "@/components/business/account/styles/account.scss";
import { Credits } from "@/components/business/account/credits";
export const metadata = { title: "模板积分" };
/** 打开工作台内的账号视图。 */
export default function Page() {
  return <Credits />;
}
