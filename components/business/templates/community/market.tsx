"use client";
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Button } from '@heroui/react';
import { Eye, Coins, TrendingUp, ArrowUpRight, Download, Flag } from 'lucide-react';
import Link from 'next/link';
import { Dialog } from '@/components/ui/overlay/dialog';
import { LibrarySearch } from '@/components/ui/forms/library-search';
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { WalletControl } from '@/components/business/account/wallet/wallet';
import { WalletAvatar } from '@/components/common/identity/wallet-avatar';
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import type { CommunityCard, CommunityDraft } from "@/types/business/templates/community";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { downloadFile } from "@/lib/browser/download-file";
export function CommunityPreview({id,version,large=false}:{id:string;version?:string;large?:boolean}) {
  const preview=useQuery({queryKey:['community-preview',id,version],queryFn:()=>api<{html:string}>('community/'+id+'/preview'+(version?'?version='+version:'')),retry:false});
  const ref=useRef<HTMLDivElement>(null),[scale,setScale]=useState(.3);
  useEffect(()=>{const el=ref.current;if(!el)return;const update=()=>setScale(Math.min(1,el.clientWidth/794));const observer=new ResizeObserver(update);observer.observe(el);update();return()=>observer.disconnect();},[]);
  return <div ref={ref} className={'community-preview '+(large?'is-large':'')} aria-label="模板渲染预览">{preview.error?<p>预览暂不可用</p>:!preview.data?<div className="community-skeleton"/>:<div className="community-preview-content" style={{transform:'scale('+scale+')',height:large?undefined:1123}} dangerouslySetInnerHTML={{__html:preview.data.html}}/>}</div>;
}
export function CommunityMarket(){
  const session=useSession(),u=session.data?.user,client=useQueryClient(),notice=useNotice(),router=useRouter();
  const [sort,setSort]=useState('week'),[filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[category,setCategory]=useState(''),[page,setPage]=useState(1),
    [selected,setSelected]=useState<CommunityCard|null>(null),[busy,setBusy]=useState(false),[version,setVersion]=useState(''),[report,setReport]=useState(false),[reportReason,setReportReason]=useState('');
  const key=useRef(crypto.randomUUID()),requestActive=useRef(false);
  const params=new URLSearchParams({sort,filter,q:search,category,page:String(page)});
  const list=useQuery({queryKey:['private-community-market',u?.id,params.toString()],queryFn:()=>api<{rows:CommunityCard[];total:number;size:number}>('community?'+params),retry:false,staleTime:0});
  useEffect(()=>setPage(1),[sort,filter,search,category]);
  const canRead=selected&&(selected.unlocked||selected.own);
  const versions=useQuery({queryKey:['private-community-versions',u?.id,selected?.id],queryFn:()=>api<{id:string;revision:number}[]>('community/'+selected!.id+'/versions'),enabled:!!u&&!!canRead,retry:false});
  const source=useQuery({queryKey:['private-community-source',u?.id,selected?.id,version],queryFn:()=>api<CommunityDraft>('community/'+selected!.id+'/source?version='+version),enabled:!!u&&!!canRead&&!!version,retry:false});
  async function acquire(){
    if(!selected||!u||requestActive.current)return;requestActive.current=true;setBusy(true);
    try{
      const price=version===selected.versionId?selected.price:source.data?.price;
      if(price===undefined)throw Error('请等待所选版本载入后再获取');
      const r=await api<{id:string}>('community/'+selected.id+'/acquire','POST',{versionId:version||selected.versionId,price,requestId:key.current});
      await session.refetch();await client.invalidateQueries({queryKey:['private-cloud']});router.push('/editor-v2/'+r.id);
    }catch(e){notice((e as Error).message);await list.refetch();}finally{requestActive.current=false;setBusy(false);}
  }
  const effectivePrice=version===selected?.versionId?selected.price:source.data?.price;
  const cost=selected?.unlocked||selected?.own||u?.vip?0:effectivePrice??0;
  return <div className="community-market"><div className="community-market-tools"><StudioSegments label="获取条件" value={filter} onChange={setFilter} options={[{id:'all',label:'全部'},{id:'free',label:'免费'},{id:'paid',label:'积分作品'},{id:'unlocked',label:'已解锁'}]}/><div className="library-tools"><LibrarySearch label="搜索社区模板" placeholder="搜索模板名称…" value={search} onChange={setSearch}/><StudioSelect label="社区模板排序" value={sort} onChange={setSort} options={[{id:'week',label:'近7天热门'},{id:'total',label:'累计使用'},{id:'latest',label:'最新上架'}]}/></div></div>
    <div className="community-intro"><span><TrendingUp size={15}/>人气按首次成功创建的账号数统计</span><Link href="/my-templates/new">发布你的原创模板 <ArrowUpRight size={14}/></Link></div>
    {list.error?<section className="platform-panel" role="alert"><p>{list.error.message}</p><Button variant="outline" onPress={()=>void list.refetch()}>重试</Button></section>:list.isPending?<div className="community-grid">{[1,2,3].map(n=><div key={n} className="community-skeleton"/>)}</div>:!list.data?.rows.length?<section className="empty-state"><h2>{filter==='unlocked'?'还没有已解锁的社区作品':'这里正在等待好的原创作品'}</h2><p>浏览公开预览，或者分享你的版式，让更多人的经历被看见。</p><Link href="/my-templates">进入我的模板 <ArrowUpRight size={14}/></Link></section>:<div className="community-grid">{list.data.rows.map(t=><article className="community-card" key={t.id}><Button className="community-cover" variant="ghost" onPress={()=>{setSelected(t);setVersion(t.active?t.versionId:t.acquiredVersion||t.versionId);key.current=crypto.randomUUID();}} aria-label={'预览 '+t.name}><CommunityPreview id={t.id}/><span className="community-cover-action"><Eye size={15}/>预览作品</span></Button><div className="community-card-info"><div><h3>{t.name}</h3><span className="community-price">{t.unlocked?'已解锁':t.price===0?'免费':t.price+' 积分'}</span></div><p>{t.description||t.category}</p><div className="community-card-meta"><span><WalletAvatar seed={t.author.avatar} size={22}/>{t.author.nickname}</span><span>{sort==='week'?t.weekUses:t.uses} 次{sort==='week'?'近7天使用':'使用'}</span></div></div></article>)}</div>}
    {(list.data?.total||0)>15&&<div className="community-pagination"><Button variant="outline" isDisabled={page<=1} onPress={()=>setPage(page-1)}>上一页</Button><span>第 {page} 页 · 共 {list.data?.total} 个作品</span><Button variant="outline" isDisabled={page*15>=(list.data?.total||0)} onPress={()=>setPage(page+1)}>下一页</Button></div>}
    <Dialog open={!!selected} dismissible={!busy} onClose={()=>!busy&&setSelected(null)} title={selected?.name||'模板预览'} description={selected?.description} wide>{selected&&<div className="community-detail"><CommunityPreview id={selected.id} version={version||undefined} large/><aside><div className="community-identity"><WalletAvatar seed={selected.author.avatar}/><span>{selected.author.nickname}</span></div><h3>{selected.price?selected.price+' 积分':'免费模板'}</h3><p>{selected.uses} 个账号首次有效使用</p>{canRead&&!!versions.data?.length&&<StudioSelect label="模板版本" value={version} onChange={v=>{setVersion(v);key.current=crypto.randomUUID();}} options={versions.data.map(v=>({id:v.id,label:'第 '+v.revision+' 版'+(v.id===selected.acquiredVersion?' · 已取得':' · 最新')}))}/>}
      {!u?<><p>签名登录后成功创建简历，即可获取这个模板。</p><WalletControl/></>:<><div className="community-cost"><span>{selected.unlocked?'已解锁，可重复使用':u.vip?'永久 VIP · 平台补贴作者':selected.own?'作者自用':'本次获取'}<strong>{cost} 积分</strong></span><p>当前余额 {u.credits} · 创建失败不扣分</p></div><Button isPending={busy} isDisabled={u.acquisitionPaused||cost>u.credits||!!(version!==selected.versionId&&!source.data)} onPress={acquire}>确认并创建云端简历 <ArrowUpRight size={16}/></Button>{u.acquisitionPaused&&<p role="alert">账号获取模板已暂停，已有简历仍可编辑。</p>}{cost>u.credits&&<p>积分不足，可以发布作品获取收益或开通 VIP。</p>}</>}
      {canRead&&<Button variant="outline" isDisabled={!source.data} onPress={()=>source.data&&downloadFile(source.data.markdown,source.data.name+'.md','text/markdown')}><Download size={15}/>下载 Markdown 源码</Button>}
      {canRead&&<Button variant="ghost" isDisabled={!source.data} onPress={()=>source.data&&downloadFile(JSON.stringify(source.data,null,2),source.data.name+'.template.json','application/json')}>下载完整模板源文件</Button>}
      {u&&<Button variant="ghost" size="sm" onPress={()=>{setReport(true);setReportReason('');}}><Flag size={14}/>反馈此模板</Button>}
      <small>积分永久有效，仅用于站内模板，不可提现。一次获取，重复使用不扣分。</small>
    </aside></div>}</Dialog>
    <Dialog open={report} onClose={()=>setReport(false)} title="反馈模板"><form className="form-stack" onSubmit={async e=>{e.preventDefault();if(!selected)return;setBusy(true);try{await api('community/'+selected.id+'/report','POST',{reason:reportReason});setReport(false);notice('已提交平台核查');}catch(e){notice((e as Error).message);}finally{setBusy(false);}}}><ReportField value={reportReason} onChange={setReportReason}/><Button type="submit" isPending={busy} isDisabled={reportReason.trim().length<3}>提交反馈</Button></form></Dialog>
  </div>;
}
import { TextField, TextArea, Label } from '@heroui/react';
function ReportField({value,onChange}:{value:string;onChange:(v:string)=>void}){return <TextField value={value} onChange={onChange}><Label>说明问题</Label><TextArea rows={4} maxLength={2000}/></TextField>;}
