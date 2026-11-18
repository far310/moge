import { Account } from "@/components/business/account/account";
export const metadata = { title: "账号与会员" };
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
