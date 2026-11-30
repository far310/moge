import { SubmissionEditor } from "@/components/business/templates/community/submission-editor";
export const metadata = { title: "模板稿件" };
/** 通过稿件标识重新打开对应修订的模板设计工作台。 */
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SubmissionEditor id={id} />;
}
