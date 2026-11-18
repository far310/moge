"use client";
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Coins } from 'lucide-react';
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { creditLabels } from "@/features/account/credits/labels";
import type { CreditEntry } from "@/types/business/account/credits";
import { DataGrid } from '@/components/ui/table/data-grid';
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { WalletControl } from './wallet/wallet';
export function Credits(){
  const session=useSession(),u=session.data?.user,[page,setPage]=useState(1),[filter,setFilter]=useState('all');
  const list=useQuery({queryKey:['private-credits',u?.id,page,filter],queryFn:()=>api<{balance:number;granted:boolean;rows:CreditEntry[];total:number}>('account/credits?page='+page+'&filter='+filter),enabled:!!u,retry:false,staleTime:0});
  return <><div className="page-content community-page"><div className="page-heading"><div><h1>模板积分</h1><p>你的作品价值，在每一次被使用时积累。</p></div></div>{!u?<WalletControl/>:<><section className="platform-panel community-balance"><Coins size={30}/><div><span>可用积分</span><strong>{list.data?.balance??u.credits}</strong></div><p>永久有效 · 站内模板使用 · 不可提现、转赠或充值</p></section>{!list.data?.granted&&<p className="community-notice">初始积分在下一次完成钱包签名登录时领取一次。</p>}<DataGrid label="积分收支明细" rows={list.data?.rows||[]} total={list.data?.total} page={page} pageSize={15} onQueryChange={v=>setPage(Number(v.page)||1)} pending={list.isPending} error={list.error} onRefresh={()=>list.refetch()} toolbar={<StudioSelect label="流水类型" value={filter} onChange={v=>{setFilter(v);setPage(1);}} options={[{id:'all',label:'全部收支'},...Object.entries(creditLabels).map(([id,label])=>({id,label}))]}/>} columns={[{id:'time',title:'时间',rowHeader:true,render:r=>new Date(r.createdAt).toLocaleString('zh-CN')},{id:'kind',title:'来源',render:r=>creditLabels[r.kind]},{id:'amount',title:'变动',render:r=><strong className={r.amount>0?'community-income':''}>{r.amount>0?'+':''}{r.amount}</strong>},{id:'balance',title:'变动后余额',render:r=>r.balance},{id:'reason',title:'说明',render:r=>r.reason}]}/></>}</div></>;
}
