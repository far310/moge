import { NewSubmission } from "@/components/business/templates/community/author";
import { SubmissionEditor } from "@/components/business/templates/community/submission-editor";
export const metadata = { title: "发布原创模板" };
/** 打开设计工作台，按入口选择直接生成或导入云端简历。 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ source?: string; from?: string; generate?: string }>;
}) {
  const p = await searchParams;
  return p.source || p.from === "resume"
    ? <NewSubmission sourceId={p.source} />
    : <SubmissionEditor openGeneration={p.generate === "ai"} />;
}
