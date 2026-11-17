"use client";
import { Avatar } from '@heroui/react';
export function WalletAvatar({seed,size=32}:{seed:string;size?:number}){
  if(seed.startsWith("0x")) seed=seed.slice(-12);
  let h=2166136261;for(const c of seed){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
  const color='hsl('+((h>>>0)%360)+' 58% 48%)';
  const cells=Array.from({length:15},(_,i)=>((h>>>(i%24))&1)?i:null).filter((i):i is number=>i!==null);
  return <Avatar aria-label="钱包生成头像" style={{width:size,height:size,background:'#f3f1fa',flexShrink:0}}><svg viewBox="0 0 7 7" role="img" aria-label="钱包头像" width={size} height={size}><rect width="7" height="7" fill="#f3f1fa"/>{cells.flatMap(i=>{const x=i%3,y=Math.floor(i/3);return [<rect key={i+'a'} x={x+1} y={y+1} width="1" height="1" fill={color}/>,...(x<2?[<rect key={i+'b'} x={5-x} y={y+1} width="1" height="1" fill={color}/>]:[])];})}</svg></Avatar>;
}
