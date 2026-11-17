import { redirect } from "next/navigation";
export const metadata = { title: "简历编辑器" };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect("/editor/" + id);
}
