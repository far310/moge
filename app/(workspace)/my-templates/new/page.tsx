import { NewSubmission } from '@/components/business/templates/community/author';
export const metadata={title:'发布原创模板'};
export default async function Page({searchParams}:{searchParams:Promise<{source?:string}>}){const p=await searchParams;return <NewSubmission sourceId={p.source}/>;}
