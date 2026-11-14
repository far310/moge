import { PublicPreview } from "@/components/platform/public-preview";
export const metadata = {
  title: "简历预览",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicPreview token={token} />;
}
