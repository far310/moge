import { AdminOverview } from "@/components/admin/overview";
export const metadata = {
  title: "平台概览",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <AdminOverview />;
}
