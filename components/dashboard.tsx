"use client";
import { useState, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Dropdown, Label, TextField, Input } from '@heroui/react';
import { Plus, LayoutGrid, List, Upload, Download, MoreHorizontal, Copy, Trash2, Pencil, FileText, Cloud } from 'lucide-react';
import dayjs from 'dayjs';
import { CreateDialog } from './create-dialog';
import { Dialog } from './dialog';
import { ResumePaper } from './resume-paper';
import { LibrarySearch } from './ui/library-search';
import { StudioSelect, StudioSegments } from './ui/studio-controls';
import { DataGrid } from './ui/data-grid';
import { api, useSession } from '@/lib/platform-client';
import { createResume, librarySchema, type Resume, type Snapshot, fileName } from '@/lib/model';
import { downloadFile } from '@/lib/store';
import { WalletControl } from './platform/wallet';
import { useNotice } from './providers';
export type CloudRow={id:string;resume:Resume;revision:number;updatedAt:string;sourceKind?:string};
type ImportItem={resume:Resume;history:Snapshot[];status:string;error?:string;cloud?:Resume;cloudId?:string};
export function Dashboard() {
  const session=useSession(),u=session.data?.user,client=useQueryClient(),router=useRouter(),notice=useNotice();
  const docs=useQuery({queryKey:['private-cloud',u?.id],queryFn:()=>api<CloudRow[]>('resumes'),enabled:!!u,staleTime:0,retry:false});
  const [create,setCreate]=useState(false),[view,setView]=useState('grid'),[search,setSearch]=useState(''),[sort,setSort]=useState('updated'),
    [rename,setRename]=useState<CloudRow|null>(null),[name,setName]=useState(''),[deleting,setDeleting]=useState<CloudRow|null>(null),[busy,setBusy]=useState(false),
    [imports,setImports]=useState<ImportItem[]>([]),[importOpen,setImportOpen]=useState(false);
  const input=useRef<HTMLInputElement>(null),actionIds=useRef(new Map<string,string>()),importsRef=useRef<ImportItem[]>([]);
  const rows=useMemo(()=>[...(docs.data||[])].filter(d=>d.resume.title.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>sort==='name'?a.resume.title.localeCompare(b.resume.title):+new Date(b.updatedAt)-+new Date(a.updatedAt)),[docs.data,search,sort]);
  const refresh=()=>Promise.all([docs.refetch(),client.invalidateQueries({queryKey:['private-account',u?.id]})]);
  function requestId(key:string){if(!actionIds.current.has(key))actionIds.current.set(key,crypto.randomUUID());return actionIds.current.get(key)!;}
  async function act(d:CloudRow,key:string) {
    if(busy)return;
    if(key==='rename'){setRename(d);setName(d.resume.title);return;}
    if(key==='delete'){setDeleting(d);return;}
    if(key==='publish'){router.push('/my-templates/new?source='+d.id);return;}
    setBusy(true);
    try {
      if(key==='copy') {const r=await api<{id:string}>('resumes/'+d.id+'/duplicate','POST',{requestId:requestId('copy:'+d.id)});actionIds.current.delete('copy:'+d.id);router.push('/editor/'+r.id);}
      if(key==='download') {const r=await api<{resume:Resume}>('resumes/'+d.id);downloadFile(r.resume.markdown,fileName(r.resume.title)+'.md','text/markdown');}
      if(key==='save') {await api('resumes/'+d.id+'/history','POST');notice('已保存云端历史版本');}
    } catch(e){notice((e as Error).message);}finally{setBusy(false);}
  }
  function actions(d:CloudRow){return <Dropdown><Button variant="ghost" size="sm" isIconOnly aria-label={'操作 '+d.resume.title} isDisabled={busy}><MoreHorizontal size={18}/></Button><Dropdown.Popover className="studio-popover"><Dropdown.Menu aria-label="简历操作" onAction={key=>void act(d,String(key))}>
    <Dropdown.Item id="rename" textValue="重命名"><Pencil size={15}/><Label>重命名</Label></Dropdown.Item>
    <Dropdown.Item id="copy" textValue="复制简历"><Copy size={15}/><Label>复制简历</Label></Dropdown.Item>
    <Dropdown.Item id="download" textValue="下载 Markdown"><Download size={15}/><Label>下载 Markdown</Label></Dropdown.Item>
    <Dropdown.Item id="save" textValue="保存版本"><Cloud size={15}/><Label>保存云端版本</Label></Dropdown.Item>
    <Dropdown.Item id="publish" textValue="转为原创模板"><LayoutGrid size={15}/><Label>转为原创模板</Label></Dropdown.Item>
    <Dropdown.Item id="delete" textValue="删除简历" variant="danger"><Trash2 size={15}/><Label>删除简历</Label></Dropdown.Item>
  </Dropdown.Menu></Dropdown.Popover></Dropdown>;}
  async function loadFile(file:File) {
    try {
      if(file.size>25*1024*1024)throw Error('导入文件最多25MB');
      const raw=await file.text();
      let items:ImportItem[];
      if(file.name.toLowerCase().endsWith('.json')){
        const l=librarySchema.parse(JSON.parse(raw));items=l.resumes.map(resume=>({resume,history:(l.history[resume.id]||[]).slice(0,30),status:'待导入'}));
      }else{if(raw.length>150000)throw Error('Markdown最多150,000字符');items=[{resume:createResume(undefined,raw),history:[],status:'待导入'}];}
      importsRef.current=items;setImports(items);setImportOpen(true);
    }catch(e){notice((e as Error).message);}
  }
  async function importOne(index:number,choice:'inspect'|'copy'|'replace'|'skip') {
    const item=importsRef.current[index];
    try {
      const r=await api<{status:string;id?:string;cloud?:Resume}>('claims','POST',{resume:item.resume,history:item.history,choice});
      if(r.status==='ready')return importOne(index,'copy');
      const updated={...item,status:r.status==='conflict'?'需处理冲突':r.status==='skipped'?'已跳过':'已完成',error:undefined,cloud:r.cloud,cloudId:r.id};
      importsRef.current=importsRef.current.map((x,i)=>i===index?updated:x);setImports([...importsRef.current]);
    }catch(e){importsRef.current=importsRef.current.map((x,i)=>i===index?{...x,status:'失败',error:(e as Error).message}:x);setImports([...importsRef.current]);}
  }
  async function runImport(){if(busy)return;setBusy(true);try{for(let i=0;i<importsRef.current.length;i++)if(['待导入','失败'].includes(importsRef.current[i].status))await importOne(i,'inspect');await refresh();}finally{setBusy(false);}}
  return <><div className="dashboard page-content">
    <div className="page-heading"><div><h1>我的简历 <span className="count-tag">{docs.data?.length||0}</span></h1><p>云端实时编辑，改动会持续同步并保留历史版本。</p></div><div className="mg-dashboard-actions">
      {u && <Button variant="outline" onPress={()=>input.current?.click()}><Upload size={15}/>导入</Button>}
      <Button onPress={()=>setCreate(true)}><Plus size={17}/>新建简历</Button>
    </div></div>
    <input ref={input} type="file" accept=".md,.markdown,.json" hidden onChange={e=>{const f=e.currentTarget.files?.[0];if(f)void loadFile(f);e.currentTarget.value='';}}/>
    {session.isPending?<div className="empty-state">正在读取账号…</div>:!u?<>
      <section className="mg-start-panel"><div className="mg-start-copy"><span>你的创作空间</span><h2>让每一份经历，都有妥善的归处。</h2><p>连接钱包后，创建和编辑都会直接进入云端实时工作区。</p><WalletControl/></div><Cloud size={60}/></section>
    </>:<>
      <div className="library-toolbar"><div className="mg-library-label">云端原稿 <span>{docs.data?.length||0}</span></div><div className="library-tools"><LibrarySearch label="搜索简历" placeholder="搜索简历…" value={search} onChange={setSearch}/><StudioSelect label="简历排序" value={sort} onChange={setSort} options={[{id:'updated',label:'最近更新'},{id:'name',label:'名称排序'}]}/><StudioSegments label="简历视图" value={view} onChange={setView} options={[{id:'grid',label:'卡片视图',icon:<LayoutGrid size={16}/>,iconOnly:true},{id:'list',label:'列表视图',icon:<List size={16}/>,iconOnly:true}]}/></div></div>
      {docs.error?<div className="platform-panel" role="alert"><p>{docs.error.message}</p><Button variant="outline" onPress={()=>void docs.refetch()}>重新加载</Button></div>:docs.isPending?<div className="resume-grid">{[1,2,3].map(n=><div key={n} className="community-skeleton"/>)}</div>:!rows.length?<section className="empty-state"><FileText size={32}/><h2>{search?'没有找到匹配的简历':'开始你的下一份简历'}</h2><p>新建一份，或到模板中心找一点灵感。</p><Button variant="outline" onPress={()=>search?setSearch(''):setCreate(true)}>{search?'清除搜索':'新建简历'}</Button></section>:view==='list'?<DataGrid label="我的云端简历" rows={rows} columns={[{id:'title',title:'简历名称',rowHeader:true,render:r=><Link className="table-title" href={'/editor/'+r.id}>{r.resume.title}</Link>},{id:'updated',title:'最近更新',render:r=>dayjs(r.updatedAt).format('YYYY.MM.DD HH:mm')},{id:'revision',title:'版本',render:r=>'第 '+r.revision+' 版'},{id:'actions',title:'操作',render:actions}]}/>:<div className="resume-grid">{rows.map(d=><article className="resume-card" key={d.id}><Link href={'/editor/'+d.id} className="resume-card-preview" aria-label={'编辑 '+d.resume.title}><div className="resume-card-scale"><ResumePaper markdown={d.resume.markdown} appearance={d.resume.appearance} compact/></div><div className="edit-overlay"><Pencil size={15}/>继续编辑</div></Link><div className="resume-card-info"><Link href={'/editor/'+d.id}><h3>{d.resume.title}</h3><p>{dayjs(d.updatedAt).format('MM月DD日 HH:mm')} 更新 · 云端</p></Link>{actions(d)}</div></article>)}</div>}
    </>}
  </div><CreateDialog open={create} onClose={()=>setCreate(false)}/>
    <Dialog open={!!rename} onClose={()=>!busy&&setRename(null)} title="重命名简历"><form className="form-stack" onSubmit={async e=>{e.preventDefault();if(!rename||busy)return;setBusy(true);try{await api('resumes/'+rename.id+'/rename','PATCH',{title:name});setRename(null);await refresh();}catch(e){notice((e as Error).message);}finally{setBusy(false);}}}><TextField value={name} onChange={setName}><Label>简历名称</Label><Input autoFocus maxLength={80}/></TextField><Button type="submit" isPending={busy} isDisabled={!name.trim()}>保存名称</Button></form></Dialog>
    <Dialog open={!!deleting} onClose={()=>!busy&&setDeleting(null)} title="删除云端简历？" description="删除后分享停止访问，历史版本不再可用，请先导出需要保留的内容。"><p>{deleting?.resume.title}</p><div className="dialog-actions"><Button variant="outline" onPress={()=>setDeleting(null)}>取消</Button><Button variant="danger" isPending={busy} onPress={async()=>{if(!deleting||busy)return;setBusy(true);try{await api('resumes/'+deleting.id,'DELETE');setDeleting(null);await refresh();}catch(e){notice((e as Error).message);}finally{setBusy(false);}}}>确认删除</Button></div></Dialog>
    <Dialog open={importOpen} onClose={()=>!busy&&setImportOpen(false)} title="导入到云端" description="按条目导入；失败可以重试，已完成的条目不会重复创建。"><div className="form-stack">{imports.map((item,i)=><div className="community-import-row" key={item.resume.id}><strong>{item.resume.title}</strong><span>{item.status}</span>{item.error&&<p role="alert">{item.error}</p>}{item.cloud&&item.status==='需处理冲突'&&<><div className="compare-grid"><pre>{item.resume.markdown}</pre><pre>{item.cloud.markdown}</pre></div><div className="dialog-actions">{(['copy','replace','skip'] as const).map((choice,j)=><Button key={choice} variant="outline" size="sm" isDisabled={busy} onPress={async()=>{setBusy(true);await importOne(i,choice);await refresh();setBusy(false);}}>{['保留两份','覆盖云端','跳过'][j]}</Button>)}</div></>}{item.cloudId&&item.status==='已完成'&&<Link href={'/editor/'+item.cloudId}>打开简历</Link>}</div>)}<Button isPending={busy} onPress={runImport} isDisabled={!imports.some(x=>['待导入','失败'].includes(x.status))}>确认导入 / 重试失败项</Button></div></Dialog>
  </>;
}
