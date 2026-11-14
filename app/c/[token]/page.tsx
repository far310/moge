import { CollaborativeLink } from "@/components/platform/cloud-editor";
export const metadata = {
  title: "共同编辑简历",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <CollaborativeLink token={token} />;
}
