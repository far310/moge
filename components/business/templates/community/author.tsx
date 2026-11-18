"use client";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, TextField, Label, Input, TextArea, Checkbox } from '@heroui/react';
import { Plus, ArrowUpRight, Eye, ShieldCheck, Save, Send, ArrowLeft } from 'lucide-react';
import { communityDraftSchema } from "@/features/templates/community/community";
import type { CommunityDraft, AuthorTemplate } from "@/types/business/templates/community";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { WalletControl } from '@/components/business/account/wallet/wallet';
import { DataGrid } from '@/components/ui/table/data-grid';
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { Dialog } from '@/components/ui/overlay/dialog';
import { ResumePaper } from '@/components/business/resume/resume-paper';
import { useNotice } from "@/components/common/feedback/notice-provider";
import { themes } from "@/features/resume/config/themes";
import type { CloudRow } from '@/components/business/workspace/dashboard';
const statusLabel={draft:'草稿',pending:'审核中',returned:'退回修改'};
export function MyTemplates(){
  const session=useSession(),u=session.data?.user;
  const list=useQuery({queryKey:['private-author-templates',u?.id],queryFn:()=>api<AuthorTemplate[]>('community/mine'),enabled:!!u,retry:false,staleTime:0});
  return <><div className="page-content community-page"><div className="page-heading"><div><h1>我的模板</h1><p>把好的版式分享出去，让作品为你积累人气与积分。</p></div><Link className="primary-btn" href="/my-templates/new"><Plus size={16}/>发布模板</Link></div>
    {session.isPending?<p>正在读取账号…</p>:!u?<section className="platform-panel"><h2>让创作，连接更多人。</h2><p>签名登录后管理你的原创投稿与收益。</p><WalletControl/></section>:<>
      {u.submissionPaused&&<div className="community-notice" role="alert">投稿权限已暂停。{u.restrictionReason}</div>}
      <DataGrid label="我的原创模板" rows={list.data||[]} pending={list.isPending} error={list.error} onRefresh={()=>list.refetch()} emptyTitle="你的第一份作品，还在等你" emptyDescription="选择本人简历整理为模板，或从公共基础主题开始创作。" columns={[
        {id:'name',title:'作品',rowHeader:true,render:r=><Link href={'/my-templates/'+r.id}><strong>{r.draft.name}</strong><small>{r.draft.category} · {r.draft.price?r.draft.price+'积分':'免费'}</small></Link>},
        {id:'status',title:'状态',render:r=><><span className={'community-state is-'+r.status}>{statusLabel[r.status]}</span>{r.publishedVersion&&<small>{r.active?'已发布版本在架':'已发布版本下架'}</small>}{r.reviewReason&&<small>{r.reviewReason}</small>}</>},
        {id:'uses',title:'有效使用',render:r=>r.uses+' 个账号'},
        {id:'earned',title:'累计收益',render:r=><>{r.earned} 积分<small>其中平台补贴 {r.subsidies}</small></>},
        {id:'action',title:'管理',render:r=><Link href={'/my-templates/'+r.id}>编辑 / 查看 <ArrowUpRight size={14}/></Link>},
      ]}/><p className="community-footnote">首次有效使用按账号＋模板去重。普通用户支付全额归作者；VIP 免费使用，由平台按标价补贴作者，首版不设补贴日额度。</p>
    </>}
  </div></>;
}
export function NewSubmission({sourceId}:{sourceId?:string}){
  const session=useSession(),u=session.data?.user,router=useRouter(),notice=useNotice();
  const [source,setSource]=useState(sourceId||'blank'),[busy,setBusy]=useState(false);
  const docs=useQuery({queryKey:['private-cloud',u?.id],queryFn:()=>api<CloudRow[]>('resumes'),enabled:!!u,retry:false,staleTime:0});
  const active=useRef(false);
  return <><div className="page-content community-page"><Link href="/my-templates" className="community-back"><ArrowLeft size={15}/>我的模板</Link><div className="page-heading"><div><h1>发布原创模板</h1><p>从你的版式出发，为别人的表达开一个好头。</p></div></div><section className="platform-panel form-stack"><h2>选择创作起点</h2>{!u?<WalletControl/>:<>
    <StudioSelect label="模板来源" value={source} onChange={setSource} options={[{id:'blank',label:'从公共基础主题开始'},...(docs.data||[]).filter(d=>d.sourceKind!=='community').map(d=>({id:d.id,label:d.resume.title}))]}/>
    {docs.error&&<p role="alert">{docs.error.message}</p>}
    <div className="community-privacy"><ShieldCheck size={22}/><div><strong>先整理，再公开</strong><p>转换会保留原文字与图片。请在独立稿件中手动清理姓名、照片、联系方式、公司项目、链接和附件。原简历不会被修改。</p><p>仅接受原创；可以使用平台基础主题，不能重新发布他人的完整社区模板。</p></div></div>
    <Button isPending={busy} isDisabled={u.submissionPaused} onPress={async()=>{if(active.current)return;active.current=true;setBusy(true);try{const r=await api<{id:string}>('community/submissions','POST',source==='blank'?{}:{sourceId:source});router.push('/my-templates/'+r.id);}catch(e){notice((e as Error).message);}finally{active.current=false;setBusy(false);}}}>创建独立投稿草稿 <ArrowUpRight size={16}/></Button>
  </>}</section></div></>;
}
export function SubmissionEditor({id}:{id:string}){
  const session=useSession(),u=session.data?.user,status=useStatus(),notice=useNotice(),client=useQueryClient();
  const query=useQuery({queryKey:['private-author-submission',u?.id,id],queryFn:()=>api<AuthorTemplate>('community/submissions/'+id),enabled:!!u,retry:false,staleTime:0});
  const [busy,setBusy]=useState(false),[preview,setPreview]=useState(false),[confirmed,setConfirmed]=useState(false),[didPreview,setDidPreview]=useState(false);
  const form=useForm<z.input<typeof communityDraftSchema>,unknown,CommunityDraft>({resolver:zodResolver(communityDraftSchema)}),data=form.watch(),dirty=form.formState.isDirty;
  const initialized=useRef('');
  useEffect(()=>{const row=query.data;if(row && initialized.current!==id+':'+row.draftRevision){form.reset(row.draft);initialized.current=id+':'+row.draftRevision;setConfirmed(false);setDidPreview(false);}},[query.data,id,form]);
  useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
  useEffect(()=>{if(!dirty)return;const guard=(event:MouseEvent)=>{const link=(event.target as Element)?.closest('a[href]');if(link && !window.confirm('稿件有未保存的修改，确定离开？')){event.preventDefault();event.stopPropagation();}};document.addEventListener('click',guard,true);return()=>document.removeEventListener('click',guard,true);},[dirty]);
  useEffect(()=>{if(dirty){setDidPreview(false);setConfirmed(false);}},[dirty,JSON.stringify(data)]);
  const pending=query.data?.status==='pending',readOnly=pending||u?.submissionPaused||busy;
  async function save(values:CommunityDraft){
    if(busy||!query.data)return;
    setBusy(true);try{const saved=await api<AuthorTemplate>('community/submissions/'+id,'PATCH',{draft:values,revision:query.data.draftRevision});form.reset(saved.draft);initialized.current=id+':'+saved.draftRevision;client.setQueryData(['private-author-submission',u?.id,id],saved);setConfirmed(false);setDidPreview(false);notice('独立草稿已保存');}catch(e){notice((e as Error).message);}finally{setBusy(false);}
  }
  const set=(key:'name'|'description'|'category'|'markdown'|'price',v:string|number)=>form.setValue(key,v as never,{shouldDirty:true,shouldValidate:true});
  return <><div className="page-content community-page community-editor-page"><Link href="/my-templates" className="community-back"><ArrowLeft size={15}/>我的模板</Link><div className="page-heading"><div><h1>{query.data?.draft.name||'模板稿件'}</h1><p>{query.data?statusLabel[query.data.status]:'独立稿件'} · 审核通过后才会公开，旧发布版本继续可用。</p></div></div>
    {!u?<WalletControl/>:query.error?<section className="platform-panel" role="alert">{query.error.message}<Button onPress={()=>void query.refetch()}>重新加载</Button></section>:!query.data||!data.appearance?<p>正在加载稿件…</p>:<>
      {query.data.reviewReason&&<div className="community-notice">审核反馈：{query.data.reviewReason}</div>}
      {pending&&<div className="community-notice"><span>当前提交版本已锁定，修改前请先撤回。</span><Button variant="outline" size="sm" isPending={busy} onPress={async()=>{setBusy(true);try{await api('community/submissions/'+id+'/withdraw','POST');await query.refetch();}catch(e){notice((e as Error).message);}finally{setBusy(false);}}}>撤回修改</Button></div>}
      <form className="community-editor-grid" onSubmit={form.handleSubmit(save)}><section className="platform-panel form-stack">
        <TextField value={data.name||''} onChange={v=>set('name',v)} isDisabled={readOnly} isInvalid={!!form.formState.errors.name}><Label>模板名称</Label><Input maxLength={80}/></TextField>
        <TextField value={data.description||''} onChange={v=>set('description',v)} isDisabled={readOnly}><Label>作品简介</Label><TextArea rows={2} maxLength={1000}/></TextField>
        <div className="community-two-fields"><TextField value={data.category||''} onChange={v=>set('category',v)} isDisabled={readOnly}><Label>分类</Label><Input maxLength={50}/></TextField><TextField value={String(data.price??0)} onChange={v=>set('price',Number(v))} isDisabled={readOnly} isInvalid={!!form.formState.errors.price}><Label>价格（0 为免费）</Label><Input type="number" min={0} max={status.data?.config.credits.maxTemplatePrice||100}/></TextField></div>
        <StudioSelect label="公共基础主题" value={data.appearance.theme||"moge"} onChange={value=>{const t=themes.find(x=>x.id===value);form.setValue('appearance',{...data.appearance,theme:value,layout:t?.style,css:''},{shouldDirty:true});}} options={themes.map(t=>({id:t.id,label:t.name}))} disabled={readOnly}/>
        <TextField value={data.appearance.color||"#4f5ee8"} onChange={v=>form.setValue('appearance.color',v,{shouldDirty:true})} isDisabled={readOnly}><Label>主题颜色</Label><Input type="color"/></TextField>
        <TextField value={data.markdown||''} onChange={v=>set('markdown',v)} isDisabled={readOnly} isInvalid={!!form.formState.errors.markdown}><Label>示例 Markdown</Label><TextArea rows={20} maxLength={150000} className="community-source"/></TextField>
        {data.appearance.photo&&<Button variant="outline" isDisabled={readOnly} onPress={()=>form.setValue('appearance.photo','',{shouldDirty:true})}>移除稿件照片</Button>}
        <p>正文中的图片与链接请自行检查、替换或移除。封面依据当前稿件重新渲染。</p>
        {Object.keys(form.formState.errors).length>0&&<p role="alert">请检查名称、正文、整数积分价格和外观字段。</p>}
        <div className="dialog-actions"><Button type="submit" isDisabled={readOnly||!dirty} isPending={busy}><Save size={16}/>保存草稿</Button><Button variant="outline" isDisabled={dirty||busy} onPress={()=>{setPreview(true);setDidPreview(true);}}><Eye size={16}/>预览已保存稿件</Button></div>
      </section><aside className="community-submission-aside"><section className="platform-panel form-stack"><ShieldCheck size={26}/><h2>发布前最后检查</h2><p>请清理姓名与联系方式、照片、公司与项目细节、私人链接和附件。系统不会自动脱敏。</p><p>确认你拥有正文、版式及素材的公开授权，本投稿为原创，未搬用他人社区模板。</p><Checkbox isSelected={confirmed} onChange={setConfirmed} isDisabled={readOnly||dirty||!didPreview}><Checkbox.Content><Checkbox.Control><Checkbox.Indicator/></Checkbox.Control><Label>我已预览，完成隐私清理并确认原创与公开授权</Label></Checkbox.Content></Checkbox><Button isDisabled={readOnly||dirty||!confirmed||!didPreview} isPending={busy} onPress={async()=>{setBusy(true);try{await api('community/submissions/'+id+'/submit','POST',{revision:query.data!.draftRevision,confirmed:true});await query.refetch();notice('已提交管理员审核');}catch(e){notice((e as Error).message);}finally{setBusy(false);}}}><Send size={16}/>提交审核</Button>{dirty&&<p>有未保存修改，请先保存。</p>}<small>审核更新不会改变已创建的简历或其他用户取得的版本。</small></section></aside></form>
      <Dialog open={preview} onClose={()=>setPreview(false)} title="公开材料预览" description="请像访客一样逐项检查正文与照片，当前内容会用于生成封面。" wide><div className="community-author-preview"><ResumePaper markdown={data.markdown} appearance={communityDraftSchema.parse(data).appearance}/></div></Dialog>
    </>}
  </div></>;
}
