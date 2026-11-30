import { NewSubmission } from "@/components/business/templates/community/author";
import { SubmissionEditor } from "@/components/business/templates/community/submission-editor";
export const metadata = { title: "发布原创模板" };
/** 默认直接进入设计工作台；导入入口保留指定云端简历的能力。 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ source?: string; from?: string }>;
}) {
  const p = await searchParams;
  return p.source || p.from === "resume"
    ? <NewSubmission sourceId={p.source} />
    : <SubmissionEditor />;
}
