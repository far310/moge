import { SubmissionEditor } from '@/components/business/templates/community/author';
export const metadata={title:'模板稿件'};
export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;return <SubmissionEditor id={id}/>;}
