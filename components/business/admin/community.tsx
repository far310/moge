"use client";
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@heroui/react';
import { api } from '@/lib/http/platform-client';
import { DataGrid, type GridColumn } from '@/components/ui/table/data-grid';
import { LibrarySearch } from '@/components/ui/forms/library-search';
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import { Heading, AdminDialog, useAdminAction, Badge } from './shared';
import { AdminField, AdminTextArea } from './controls';
import { ResumePaper } from '../resume/resume-paper';
import type { CommunityDraft } from "@/types/business/templates/community";
type Row=Record<string,unknown>&{id:string};
export function CommunityAdmin(){
  const [tab,setTab]=useState('queue'),[page,setPage]=useState(1),[filter,setFilter]=useState('pending'),[search,setSearch]=useState(''),[reason,setReason]=useState(''),[selected,setSelected]=useState<Row|null>(null),[reviewId,setReviewId]=useState<string|null>(null);
  const action=useAdminAction();
  const path='admin/community'+(tab==='queue'?'':tab==='usage'?'/usage':'/reports');
  const params=new URLSearchParams({page:String(page),filter,q:search});
  if(tab==='usage'&&search)params.set('userId',search);
  const list=useQuery({queryKey:['private-admin-community',tab,params.toString()],queryFn:()=>api<{rows:Row[];total:number}>(path+'?'+params),retry:false,staleTime:0});
  const detail=useQuery({queryKey:['private-admin-review',reviewId],queryFn:()=>api<{id:string;draft:CommunityDraft;published?:CommunityDraft;revision:number;status:string;active:boolean}>('admin/community/'+reviewId),enabled:!!reviewId,retry:false,staleTime:0});
  async function perform(fn:()=>Promise<unknown>){const ok=await action.run(fn,'处理已保存');if(ok){setSelected(null);setReviewId(null);setReason('');await list.refetch();}}
  const columns:GridColumn<Row>[]=tab==='queue'?[
    {id:'name',title:'模板稿件',rowHeader:true,render:r=><><strong>{(r.draft as CommunityDraft).name}</strong><small>{(r.draft as CommunityDraft).category} · {(r.draft as CommunityDraft).price} 积分</small></>},
    {id:'author',title:'作者',render:r=><><span>{String(r.nickname||'创作者')}</span><small className="adm-mono">{String(r.author)}</small></>},
    {id:'status',title:'审核 / 发布',render:r=><>{String(r.status)==='pending'?'待审核':String(r.status)==='returned'?'退回修改':'草稿'}<small>{r.active?'旧发布版本在架':'未在架'} · 第 {String(r.draftRevision)} 稿</small></>},
    {id:'action',title:'操作',render:r=><div className="adm-inline-actions"><Button size="sm" variant="outline" onPress={()=>{setReviewId(r.id);setReason('');}}>查看稿件</Button>{!!r.publishedVersion&&<Button size="sm" variant="ghost" onPress={()=>{setSelected(r);setReason('');}}>{r.active?'下架':'重新上架'}</Button>}</div>},
  ]:tab==='usage'?[
    {id:'wallet',title:'使用账号',rowHeader:true,render:r=><Link href={'/admin/users?q='+r.wallet}>{String(r.wallet)}</Link>},
    {id:'template',title:'模板 / 结算',render:r=><><code>{String(r.templateId)}</code><small>{String(r.settlement)} · 标价 {String(r.price)}</small></>},
    {id:'time',title:'首次使用时间',render:r=>new Date(String(r.createdAt)).toLocaleString('zh-CN')},
    {id:'valid',title:'人气状态',render:r=><>{r.valid?'有效使用':'已排除 / 自用'}<small>{String(r.exclusionReason||'')}</small></>},
    {id:'action',title:'核查',render:r=><Button variant="outline" size="sm" isDisabled={r.settlement==='self'} onPress={()=>{setSelected(r);setReason('');}}>{r.valid?'标记异常':'恢复有效'}</Button>},
  ]:[
    {id:'template',title:'模板',rowHeader:true,render:r=><code>{String(r.templateId)}</code>},
    {id:'reason',title:'反馈内容',render:r=>String(r.reason)},
    {id:'time',title:'时间',render:r=>new Date(String(r.createdAt)).toLocaleString('zh-CN')},
    {id:'action',title:'处理',render:r=><Button variant="outline" size="sm" onPress={()=>{setSelected(r);setReason('');}}>填写处理结果</Button>},
  ];
  return <><Heading title="社区模板管理" description="审核投稿材料，核查使用异常和反馈；私人来源简历不在审核范围内。" action={<Link className="adm-text-link" href="/admin/templates">平台精选模板</Link>}/>
    <StudioSegments label="社区管理模块" value={tab} onChange={v=>{setTab(v);setFilter(v==='queue'?'pending':'all');setPage(1);setSearch('');}} options={[{id:'queue',label:'投稿审核'},{id:'usage',label:'使用与防刷核查'},{id:'reports',label:'模板反馈'}]}/>
    <DataGrid label="社区管理列表" rows={list.data?.rows||[]} columns={columns} total={list.data?.total} page={page} pageSize={15} pending={list.isPending} error={list.error} onRefresh={()=>list.refetch()} onQueryChange={v=>setPage(Number(v.page)||1)} toolbar={<><LibrarySearch label="搜索社区记录" value={search} onChange={v=>{setSearch(v);setPage(1);}} placeholder={tab==='usage'?'按账号 ID 筛选…':'搜索模板名称…'}/>{tab==='queue'&&<StudioSelect label="审核状态" value={filter} onChange={v=>{setFilter(v);setPage(1);}} options={[{id:'all',label:'全部稿件'},{id:'pending',label:'待审核'},{id:'returned',label:'退回修改'},{id:'draft',label:'草稿'},{id:'active',label:'已上架'}]}/>}</>}/>
    <p className="adm-help">多人钱包或相同 IP 只作为核查线索，不能直接判作弊。排除异常使用仅影响人气，不追缴历史积分。暂停获取 / 投稿请在用户管理操作。</p>
    <AdminDialog open={!!reviewId} onClose={()=>!action.busy&&setReviewId(null)} title="投稿材料审核" description="决议绑定当前提交版本；通过后冻结正文、外观与素材。" wide>{detail.error?<p role="alert">{detail.error.message}</p>:!detail.data?<p>正在载入材料…</p>:<div className="form-stack"><div className="adm-callout">{detail.data.draft.name} · {detail.data.draft.price} 积分 · 第 {detail.data.revision} 稿</div><div className="compare-grid"><div><h3>待审稿件</h3><pre>{detail.data.draft.markdown}</pre></div><div><h3>当前发布版本</h3><pre>{detail.data.published?.markdown||'尚未发布'}</pre></div></div><div className="community-author-preview"><ResumePaper markdown={detail.data.draft.markdown} appearance={detail.data.draft.appearance}/></div><details><summary>检查完整外观与素材</summary><pre>{JSON.stringify(detail.data.draft.appearance,null,2)}</pre></details><AdminTextArea label="审核意见（退回必填）" value={reason} onChange={e=>setReason(e.target.value)} rows={3}/><div className="dialog-actions"><Button variant="outline" isDisabled={detail.data.status!=='pending'||reason.trim().length<3||action.busy} onPress={()=>void perform(()=>api('admin/community/'+reviewId+'/review','POST',{revision:detail.data!.revision,approve:false,reason}))}>退回修改</Button><Button isDisabled={detail.data.status!=='pending'||action.busy} isPending={action.busy} onPress={()=>void perform(()=>api('admin/community/'+reviewId+'/review','POST',{revision:detail.data!.revision,approve:true,reason}))}>审核通过并上架</Button></div></div>}</AdminDialog>
    <AdminDialog open={!!selected} onClose={()=>!action.busy&&setSelected(null)} title={tab==='queue'?'调整上架状态':tab==='usage'?'核查有效使用':'处理模板反馈'} description="必须填写依据或处理原因，操作将写入审计。"><div className="form-stack"><AdminTextArea label="证据 / 原因" value={reason} onChange={e=>setReason(e.target.value)} rows={4}/><Button isPending={action.busy} isDisabled={reason.trim().length<3} onPress={()=>void perform(()=>tab==='queue'?api('admin/community/'+selected!.id+'/listing','PATCH',{active:!selected!.active,reason}):tab==='usage'?api('admin/community/usage/'+selected!.id,'PATCH',{valid:!selected!.valid,reason}):api('admin/community/reports/'+selected!.id,'PATCH',{reason}))}>确认保存</Button></div></AdminDialog>
  </>;
}
export function UserCredits({user,onClose}:{user:Row|null;onClose:()=>void}){
  const [page,setPage]=useState(1),[amount,setAmount]=useState(''),[reason,setReason]=useState(''),[acquire,setAcquire]=useState(Boolean(user?.acquisitionPaused)),[submit,setSubmit]=useState(Boolean(user?.submissionPaused));
  const action=useAdminAction();
  const requestId=useState(()=>crypto.randomUUID())[0];
  const list=useQuery({queryKey:['private-admin-user-credits',user?.id,page],queryFn:()=>api<{rows:Row[];total:number;balance:number}>('admin/users/'+user!.id+'/credits?page='+page),enabled:!!user,retry:false,staleTime:0});
  return <AdminDialog open={!!user} onClose={()=>!action.busy&&onClose()} title="积分与社区权限" description={String(user?.wallet||'')} wide><div className="form-stack"><strong>当前余额 {list.data?.balance??String(user?.credits||0)} 积分</strong><div className="adm-form-grid"><AdminField label="调整积分（正数增加、负数扣减）" value={amount} onChange={e=>setAmount(e.target.value)} type="number"/><AdminField label="处理依据（至少3字）" value={reason} onChange={e=>setReason(e.target.value)}/></div><Button variant="outline" isDisabled={!Number.isInteger(Number(amount))||!Number(amount)||reason.trim().length<3} isPending={action.busy} onPress={async()=>{const ok=await action.run(()=>api('admin/users/'+user!.id+'/credits','POST',{amount:Number(amount),reason,requestId}),'积分调整已记账');if(ok)onClose();}}>调整并记入流水</Button><div className="adm-form-grid"><StudioSelect label="模板获取权限" value={acquire?'paused':'enabled'} onChange={v=>setAcquire(v==='paused')} options={[{id:'enabled',label:'允许获取模板'},{id:'paused',label:'暂停获取模板'}]}/><StudioSelect label="模板投稿权限" value={submit?'paused':'enabled'} onChange={v=>setSubmit(v==='paused')} options={[{id:'enabled',label:'允许投稿'},{id:'paused',label:'暂停投稿'}]}/></div><Button variant="outline" isDisabled={reason.trim().length<3} isPending={action.busy} onPress={async()=>{const ok=await action.run(()=>api('admin/users/'+user!.id+'/restrictions','PATCH',{acquisitionPaused:acquire,submissionPaused:submit,reason}),'社区权限已更新');if(ok)onClose();}}>保存社区权限与原因</Button><p>暂停仅限制后续模板获取与投稿，既有简历仍可编辑导出。不产生自动追缴或负余额。</p><DataGrid label="用户积分流水" rows={list.data?.rows||[]} total={list.data?.total} page={page} pageSize={15} pending={list.isPending} error={list.error} onQueryChange={v=>setPage(Number(v.page)||1)} columns={[{id:'createdAt',title:'时间',rowHeader:true,render:r=>new Date(String(r.createdAt)).toLocaleString('zh-CN')},{id:'kind',title:'类型',render:r=>String(r.kind)},{id:'amount',title:'积分变动',render:r=>String(r.amount)},{id:'reason',title:'说明',render:r=>String(r.reason)}]}/></div></AdminDialog>;
}
