import { CloudEditor } from "@/components/platform/cloud-editor";
export const metadata = { title: "云端协作编辑" };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CloudEditor id={id} />;
}
