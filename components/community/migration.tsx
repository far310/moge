"use client";
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Checkbox, Label } from '@heroui/react';
import { Download, CloudUpload } from 'lucide-react';
import { WalletControl } from '../platform/wallet';
import { Dialog } from '../dialog';
import { api, useSession } from '@/lib/platform-client';
import { useLibrary, exportBackup, exportOriginalBackup } from '@/lib/store';
import type { Resume } from '@/lib/model';
import { useNotice } from '../providers';
export function Migration({legacyId}:{legacyId?:string}) {
  const {library,ready,recoveryRaw}=useLibrary(),session=useSession(),u=session.data?.user,notice=useNotice();
  const [selected,setSelected]=useState<string[]>(legacyId?[legacyId]:[]),[busy,setBusy]=useState(false),
    [results,setResults]=useState<Record<string,{message:string;id?:string}>>({}),[conflict,setConflict]=useState<{resume:Resume;cloud:Resume}|null>(null);
  const claims=useQuery({queryKey:['private-claims',u?.id],queryFn:()=>api<{localId:string;documentId:string}[]>('claims'),enabled:!!u,retry:false,staleTime:0});
  useEffect(()=>{const found=claims.data?.find(c=>c.localId===legacyId);if(found)window.location.replace('/editor/'+found.documentId);},[claims.data,legacyId]);
  async function transfer(resume:Resume,choice:'inspect'|'copy'|'replace'|'skip') {
    try {
      const r=await api<{status:string;id?:string;cloud?:Resume}>('claims','POST',{resume,history:(library.history[resume.id]||[]).slice(0,30),choice});
      if(r.status==='conflict'&&r.cloud){setConflict({resume,cloud:r.cloud});return;}
      if(r.status==='ready'){await transfer(resume,'copy');return;}
      setResults(s=>({...s,[resume.id]:{message:r.status==='skipped'?'已跳过 / 内容一致':'完整迁移成功',id:r.id}}));
    }catch(e){setResults(s=>({...s,[resume.id]:{message:(e as Error).message}}));}
  }
  return <><div className="page-content community-page"><div className="page-heading"><div><h1>迁移旧简历</h1><p>由你选择哪些内容进入云端。旧浏览器数据继续保留，可随时下载备份。</p></div><Button variant="outline" onPress={exportBackup}><Download size={16}/>下载完整旧备份</Button></div>
    <div className="community-notice"><CloudUpload size={18}/><span>正文、照片与最近 30 版历史一起迁移，数量或容量不足会逐项提示。请先保留完整备份。</span></div>
    {!ready?<p>正在还原旧数据与分离照片…</p>:<section className="platform-panel"><div className="community-migration-list">{library.resumes.map(r=><div key={r.id} className="community-migration-row"><Checkbox isSelected={selected.includes(r.id)} isDisabled={busy} onChange={checked=>setSelected(s=>checked?[...s,r.id]:s.filter(id=>id!==r.id))}><Checkbox.Content><Checkbox.Control><Checkbox.Indicator/></Checkbox.Control><Label>{r.title}</Label></Checkbox.Content></Checkbox><p>{new Date(r.updatedAt).toLocaleString('zh-CN')} · {library.history[r.id]?.length||0} 版历史 · {r.appearance.photo?'含照片':'无照片'}</p>{results[r.id]&&<p role="status">{results[r.id].message} {results[r.id].id&&<Link href={'/editor/'+results[r.id].id}>打开云端简历</Link>}</p>}</div>)}{!library.resumes.length&&<p>当前浏览器没有可迁移的旧简历。</p>}</div>{!u?<><p>签名登录后再选择迁入账号。</p><WalletControl/></>:<><p className="community-wallet">目标钱包：{u.wallet}</p><Button isPending={busy} isDisabled={!selected.length} onPress={async()=>{setBusy(true);try{for(const id of selected){const r=library.resumes.find(x=>x.id===id);if(r)await transfer(r,'inspect');}notice('迁移检查完成，请查看各条目结果');}finally{setBusy(false);}}}>迁移所选 {selected.length||''} 份简历</Button></>}</section>}
    {recoveryRaw&&<Button variant="outline" onPress={exportOriginalBackup}>下载受保护的原始数据</Button>}
    {claims.error&&<p role="alert">{claims.error.message}</p>}
    <Dialog open={!!conflict} dismissible={!busy} onClose={()=>setConflict(null)} title="处理迁移冲突" description="请选择保留两份、覆盖云端或跳过。覆盖前保存云端历史。">{conflict&&<><div className="compare-grid"><div><b>旧浏览器版本</b><pre>{conflict.resume.markdown}</pre></div><div><b>当前云端版本</b><pre>{conflict.cloud.markdown}</pre></div></div><div className="dialog-actions">{(['copy','replace','skip'] as const).map((choice,i)=><Button key={choice} variant={i===0?'primary':'outline'} isDisabled={busy} onPress={async()=>{setBusy(true);try{await transfer(conflict.resume,choice);setConflict(null);}finally{setBusy(false);}}}>{['保留两份','覆盖云端','跳过'][i]}</Button>)}</div></>}</Dialog>
  </div></>;
}
