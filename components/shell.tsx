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
  Menu,
  ArrowLeft,
  Plus,
} from "lucide-react";
import { useState, useEffect, type ReactNode } from "react";
import { Button, Modal } from "@heroui/react";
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
const siteLinks = [
  ["首页", "/"],
  ["简历模板", "/templates"],
  ["云端空间", "/account"],
  ["永久 VIP", "/vip"],
  ["使用指南", "/help"],
];
export function Header() {
  const path = usePathname(),
    [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  return (
    <>
      <a className="mg-skip-link" href="#main-content">
        跳至正文
      </a>
      <header className="site-header mg-header">
        <Brand />
        <nav aria-label="主导航">
          {siteLinks.map(([label, href]) => (
            <Link
              key={href}
              className={path === href ? "active" : ""}
              aria-current={path === href ? "page" : undefined}
              href={href}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="mg-header-actions">
          <Link className="header-cta" href="/resumes">
            进入工作台 <ArrowUpRight size={16} />
          </Link>
          <Button
            variant="ghost"
            isIconOnly
            className="mg-mobile-menu"
            aria-label="打开主导航"
            onPress={() => setOpen(true)}
          >
            <Menu size={21} />
          </Button>
        </div>
      </header>
      <Modal.Backdrop
        isOpen={open}
        onOpenChange={setOpen}
        className="mg-nav-backdrop"
      >
        <Modal.Container placement="top" size="sm">
          <Modal.Dialog className="mg-mobile-dialog">
            <Modal.Header>
              <Modal.Heading>探索墨格</Modal.Heading>
              <Modal.CloseTrigger aria-label="关闭主导航" />
            </Modal.Header>
            <Modal.Body>
              <nav aria-label="移动端主导航">
                {siteLinks.map(([label, href]) => (
                  <Link key={href} href={href} onClick={() => setOpen(false)}>
                    {label}
                    <ArrowUpRight size={16} />
                  </Link>
                ))}
              </nav>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
export function Footer() {
  return (
    <footer className="site-footer mg-footer">
      <div>
        <Brand />
        <p>把经历，写成一张能投的纸。</p>
      </div>
      <nav aria-label="页脚导航">
        <Link href="/templates">探索模板</Link>
        <Link href="/help">使用指南</Link>
        <Link href="/resumes">
          开始制作 <ArrowUpRight size={13} />
        </Link>
      </nav>
      <div className="mg-footer-meta">
        <span>认真表达，从容出发。</span>
        <small>© {new Date().getFullYear()} 墨格 MOGE</small>
      </div>
    </footer>
  );
}
const workspaceLinks = [
  [FileText, "我的简历", "/resumes"],
  [LayoutGrid, "模板中心", "/templates"],
  [Cloud, "云端空间", "/account"],
  [Crown, "永久 VIP", "/vip"],
  [CircleHelp, "使用指南", "/help"],
] as const;
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const path = usePathname(),
    [collapsed, setCollapsed] = useState(false),
    [open, setOpen] = useState(false),
    session = useSession(),
    user = session.data?.user;
  useEffect(() => setOpen(false), [path]);
  const title =
    workspaceLinks.find(([, , href]) => href === path)?.[1] || "工作空间";
  const nav = () => (
    <nav aria-label="工作台导航">
      {workspaceLinks.map(([Icon, label, href]) => (
        <Link
          key={href}
          href={href}
          aria-label={label}
          title={label}
          aria-current={path === href ? "page" : undefined}
          className={path === href ? "active" : ""}
          onClick={() => setOpen(false)}
        >
          <Icon size={19} />
          <span>{label}</span>
          {path === href && <ChevronRight size={14} />}
        </Link>
      ))}
    </nav>
  );
  return (
    <div className={`workspace mg-workspace ${collapsed ? "collapsed" : ""}`}>
      <aside className="workspace-side">
        <div className="side-brand">
          <Brand />
          <Button
            variant="ghost"
            isIconOnly
            size="sm"
            className="collapse-button"
            aria-label={collapsed ? "展开导航" : "收起导航"}
            onPress={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </Button>
        </div>
        <div className="side-label">
          创作空间 <span>WORKSPACE</span>
        </div>
        {nav()}
        <div className="sidebar-note">
          <span className="mg-sidebar-kicker">MAKE IT YOURS.</span>
          <h4>
            你的下一站，
            <br />
            值得认真准备。
          </h4>
          <Link href="/templates">
            从好模板开始 <ArrowUpRight size={15} />
          </Link>
        </div>
        <Link href="/account" className="local-profile">
          <div className="avatar">
            {user ? user.wallet.slice(2, 4).toUpperCase() : "M"}
          </div>
          <div>
            <b>
              {user
                ? user.wallet.slice(0, 6) + "…" + user.wallet.slice(-4)
                : "我的本地空间"}
            </b>
            <small>
              <ShieldCheck size={12} />
              {user
                ? user.vip
                  ? "永久 VIP"
                  : "钱包账号"
                : "无需登录 · 隐私优先"}
            </small>
          </div>
          <ChevronRight size={14} />
        </Link>
        <Link
          href="/"
          className="mg-back-home"
          aria-label="返回官网"
          title="返回官网"
        >
          <ArrowLeft size={14} />
          <span>返回官网</span>
        </Link>
      </aside>
      <a className="mg-skip-link" href="#workspace-content">
        跳至工作区
      </a>
      <main className="workspace-main" id="workspace-content" tabIndex={-1}>
        <header className="workspace-top">
          <div className="mg-workspace-context">
            <Button
              variant="ghost"
              isIconOnly
              size="sm"
              className="mg-workspace-menu"
              aria-label="打开工作台导航"
              onPress={() => setOpen(true)}
            >
              <Menu size={20} />
            </Button>
            <span>
              工作空间 <ChevronRight size={13} />
              <b>{title}</b>
            </span>
          </div>
          <div className="mg-workspace-status">
            <span className="local-badge">
              <span />
              {user ? "钱包已登录" : "本地空间"}
            </span>
            <Link href="/templates" className="mg-top-template">
              <Plus size={14} />
              从模板开始
            </Link>
          </div>
        </header>
        <div className="workspace-view" key={path}>
          {children}
        </div>
      </main>
      <Modal.Backdrop
        isOpen={open}
        onOpenChange={setOpen}
        className="mg-nav-backdrop"
      >
        <Modal.Container placement="bottom" size="sm">
          <Modal.Dialog className="mg-workspace-mobile">
            <Modal.Header>
              <Modal.Heading>墨格 · 创作空间</Modal.Heading>
              <Modal.CloseTrigger aria-label="关闭工作台导航" />
            </Modal.Header>
            <Modal.Body>
              {nav()}
              <Link href="/" className="mg-back-home">
                <ArrowLeft size={15} />
                返回官网
              </Link>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  );
}
