// 账号概览、会员权益和积分沿用同一套页面样式。
import "@/components/business/account/styles/account.scss";
import { Account } from "@/components/business/account/account";
export const metadata = { title: "账号与会员" };
/** 打开工作台内的账号视图。 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  return (
    <Account
      tab={tab === "membership" || tab === "orders" ? tab : "overview"}
    />
  );
}
