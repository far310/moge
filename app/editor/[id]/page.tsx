import { Editor } from "@/components/editor";
export const metadata = { title: "简历编辑器" };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Editor id={id} />;
}
