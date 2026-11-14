"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  FileText,
  Cloud,
  Crown,
  LayoutGrid,
  CircleHelp,
  ShieldCheck,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useState } from "react";
import { useSession } from "@/lib/platform-client";
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="墨格首页">
      <img src="/brand/mark.png" alt="" />
      <span>
        墨格<small>MOGE</small>
      </span>
    </Link>
  );
}
export function Header() {
  const path = usePathname();
  return (
    <header className="site-header">
      <Brand />
      <nav aria-label="主导航">
        <Link className={path === "/" ? "active" : ""} href="/">
          首页
        </Link>
        <Link
          className={path === "/templates" ? "active" : ""}
          href="/templates"
        >
          简历模板
        </Link>
        <Link className="header-platform-link" href="/account">
          云端空间
        </Link>
        <Link className="header-platform-link" href="/vip">
          永久 VIP
        </Link>
        <Link className={path === "/help" ? "active" : ""} href="/help">
          使用指南
        </Link>
      </nav>
      <Link className="header-cta" href="/resumes">
        进入工作台 <ArrowUpRight size={16} />
      </Link>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="site-footer">
      <Brand />
      <span>让每一段经历，都有恰好的表达。</span>
      <small>
        © {new Date().getFullYear()} 墨格 · 匿名本地编辑 · 可选云端同步
      </small>
    </footer>
  );
}
export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const session = useSession(),
    user = session.data?.user;
  return (
    <div className={`workspace ${collapsed ? "collapsed" : ""}`}>
      <aside className="workspace-side">
        <div className="side-brand">
          <Brand />
          <button
            className="collapse-button"
            aria-label={collapsed ? "展开导航" : "收起导航"}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>
        </div>
        <div className="side-label">个人工作空间</div>
        <nav aria-label="工作台导航">
          {[
            [FileText, "我的简历", "/resumes"],
            [LayoutGrid, "模板中心", "/templates"],
            [Cloud, "云端空间", "/account"],
            [Crown, "永久 VIP", "/vip"],
            [CircleHelp, "使用指南", "/help"],
          ].map(([Icon, label, href]) => {
            const I = Icon as typeof FileText;
            return (
              <Link
                key={String(href)}
                href={String(href)}
                aria-label={String(label)}
                title={String(label)}
                className={path === href ? "active" : ""}
              >
                <I size={18} />
                <span>{String(label)}</span>
                {path === href && <ChevronRight size={14} />}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-note">
          <div className="small-brand-symbol">M</div>
          <h4>写下你的下一站。</h4>
          <p>
            每一次认真表达，
            <br />
            都离机会更近一步。
          </p>
          <Link href="/templates">
            寻找灵感 <ArrowUpRight size={14} />
          </Link>
        </div>
        <div className="local-profile">
          <div className="avatar">M</div>
          <div>
            <b>
              {user
                ? user.wallet.slice(0, 6) + "…" + user.wallet.slice(-4)
                : "我的本地空间"}
            </b>
            <small>
              <ShieldCheck size={11} />{" "}
              {user
                ? user.vip
                  ? "永久 VIP"
                  : "钱包账号"
                : "无需登录 · 隐私优先"}
            </small>
          </div>
        </div>
      </aside>
      <main className="workspace-main">
        <div className="workspace-top">
          <span>
            工作空间 <ChevronRight size={13} />
            <b>
              {{
                "/resumes": "我的简历",
                "/account": "云端空间",
                "/vip": "永久 VIP",
                "/admin": "平台管理",
              }[path] || "模板中心"}
            </b>
          </span>
          <span className="local-badge">
            <span /> {session.data?.user ? "钱包账号" : "本地模式"}
          </span>
        </div>
        {children}
      </main>
    </div>
  );
}
