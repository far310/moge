"use client";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Fingerprint, LockKeyhole, ShieldCheck, Wallet } from "lucide-react";
import { WalletControl } from "../platform/wallet";

export function AdminLogin({ denied }: { denied: boolean }) {
  return <div className="adm-root adm-auth adm-login-layout">
    <aside className="adm-login-story" aria-label="墨格平台管理">
      <div className="adm-login-brand"><img src="/brand/mark.png" alt="墨格" /><span>墨格 <b>MOGE</b></span><small>平台管理</small></div>
      <div className="adm-login-editorial"><span className="adm-eyebrow">MOGE · PLATFORM CONSOLE</span><h2>内容有秩序，<br />运营有章法。</h2><p>专注每一份简历背后的产品体验。</p></div>
      <img className="adm-login-art" src="/brand/paper-sculpture.webp" alt="" width={960} height={1200} fetchPriority="high" />
      <div className="adm-login-caption"><span>01 / 折页之间，自有章法</span><span>CONTENT. CRAFT. CLARITY.</span></div>
    </aside>
    <div className="adm-login-access">
      <Link href="/" className="adm-auth-back"><ArrowLeft size={15} />返回墨格<ArrowUpRight size={13} /></Link>
      <section className="adm-login-card">
        <div className="adm-login-symbol"><Fingerprint size={27} strokeWidth={1.5} /></div>
        <div className="adm-login-kicker">管理员入口</div>
        <h1>平台管理登录</h1>
        <p>连接指定的管理员钱包，<br />安全进入墨格管理控制台。</p>
        {denied && <div className="adm-inline-error" role="alert">当前钱包没有平台管理权限。请退出并切换到指定管理员钱包。</div>}
        <div className="adm-login-wallet"><WalletControl /></div>
        <ol className="adm-login-steps" aria-label="认证流程">
          <li><Wallet size={16} /><span>连接钱包</span><b>01</b></li><li><Fingerprint size={16} /><span>签名验证</span><b>02</b></li><li><ShieldCheck size={16} /><span>进入后台</span><b>03</b></li>
        </ol>
        <div className="adm-login-security"><LockKeyhole size={17} /><div><b>签名验证，安心登录</b><p>签名仅用于身份验证，不发起交易、不收取费用。</p></div></div>
        <footer><ShieldCheck size={14} />仅对平台管理员开放</footer>
      </section>
      <div className="adm-auth-foot"><span>© 墨格 MOGE</span><span>把经历，写成一张能投的纸。</span></div>
    </div>
  </div>;
}
