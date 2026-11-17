"use client";
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, TextField, Input, Label } from '@heroui/react';
import { Cloud, Coins, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { WalletControl } from './wallet';
import { api, useSession, type PublicConfig } from '@/lib/platform-client';
import { useNotice } from '../providers';
import { WalletAvatar } from '../community/wallet-avatar';
export function Account(){
  const session=useSession(),u=session.data?.user,notice=useNotice();
  const [nickname,setNickname]=useState<string|null>(null),[busy,setBusy]=useState(false);
  const account=useQuery({queryKey:['private-account',u?.id],queryFn:()=>api<{usage:{count:number;bytes:number};quotas:PublicConfig['quotas']}>('account'),enabled:!!u,retry:false,staleTime:0});
  return <><div className="page-content community-page"><div className="page-heading"><div><h1>我的账号</h1><p>钱包身份、云端空间与创作权益。</p></div></div><section className="platform-panel"><div className="community-identity"><WalletAvatar seed={u?.wallet||'moge'} size={52}/><div><h2>{u?.nickname||'墨格创作者'}</h2><p className="community-wallet">{u?.wallet||'连接钱包，开启你的云端创作空间。'}</p></div></div><WalletControl/></section>{u&&<>
    {account.error?<div role="alert">{account.error.message}<Button onPress={()=>void account.refetch()}>重试</Button></div>:<div className="community-metrics"><section className="platform-panel"><Cloud size={21}/><span>云端简历</span><strong>{account.data?.usage.count??'—'} <small>/ {account.data?(u.vip?account.data.quotas.vipCount:account.data.quotas.freeCount):'—'}</small></strong><Link href="/resumes">管理我的简历 <ArrowUpRight size={14}/></Link></section><section className="platform-panel"><ShieldCheck size={21}/><span>已用空间</span><strong>{((account.data?.usage.bytes||0)/1024/1024).toFixed(2)} <small>MB</small></strong><p>原稿、历史和素材共同计入额度。</p></section><section className="platform-panel"><Coins size={21}/><span>模板积分</span><strong>{u.credits}</strong><Link href="/account/credits">查看收支明细 <ArrowUpRight size={14}/></Link></section></div>}
    <section className="platform-panel"><h2>作者资料</h2><p>昵称与钱包头像用于展示你的社区作品。</p><form className="community-inline-form" onSubmit={async e=>{e.preventDefault();setBusy(true);try{await api('account/profile','PATCH',{nickname:nickname??u.nickname});await session.refetch();notice('作者昵称已更新');}catch(e){notice((e as Error).message);}finally{setBusy(false);}}}><TextField value={nickname??u.nickname} onChange={setNickname}><Label>作者昵称</Label><Input maxLength={40} placeholder="你的创作者名字"/></TextField><Button type="submit" isPending={busy} isDisabled={!(nickname??u.nickname).trim()}>保存</Button></form></section>
    <section className="platform-panel community-link-panel"><div><h2>{u.vip?'永久 VIP 已开通':'创作权益'}</h2><p>{u.vip?'平台高级与社区模板均可免费使用，首次有效使用由平台补贴作者。':'发布原创模板获取积分，也可以开通永久 VIP。'}</p></div><Link href="/vip">会员权益 <ArrowUpRight size={15}/></Link></section>
    <Link href="/account/migration" className="community-muted-link">迁移 / 备份旧浏览器简历 <ArrowUpRight size={14}/></Link>
  </>}</div></>;
}
