"use client";
import Link, { useLinkStatus } from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  ArrowRight,
  FileText,
  CircleHelp,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  ArrowLeft,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import { useState, useEffect, type ReactNode } from "react";
import { Button, Modal } from "@heroui/react";
import walletAccountStyles from "@/components/business/account/wallet/loading.module.scss";
import { Brand } from "@/components/common/layout/public-shell";
import { workspaceLinks } from "@/features/workspace/config/navigation";
const WalletControl = dynamic(
  () => import("@/components/business/account/wallet/wallet").then((module) => module.WalletControl),
  {
    ssr: false,
    loading: () => (
      <span className={walletAccountStyles.placeholder} aria-hidden="true" />
    ),
  },
);
/** 在路由等待期间把当前链接图标替换为加载指示器。 */
function WorkspaceNavContent({
  icon: Icon,
  label,
  active,
}: {
  icon: LucideIcon;
  label: string;
  active: boolean;
}) {
  const { pending } = useLinkStatus();
  return (
    <>
      {pending ? (
        <LoaderCircle
          size={19}
          className="workspace-nav-spinner"
          role="status"
          aria-hidden={false}
          aria-label={`正在打开${label}`}
        />
      ) : (
        <Icon size={19} />
      )}
      <span>{label}</span>
      {active && <ChevronRight size={14} />}
    </>
  );
}
/** 为工作台页面提供侧栏、顶部账户入口和移动端导航。 */
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const path = usePathname(),
    [collapsed, setCollapsed] = useState(false),
    [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const title =
    workspaceLinks.find(
      ([, , href]) => path === href || path.startsWith(href + "/"),
    )?.[1] || "工作空间";
  const nav = () => (
    <nav aria-label="工作台导航">
      {workspaceLinks.map(([Icon, label, href], index) => (
        <div className="workspace-nav-item" key={href}>
          {(index === 0 || index === 3) && (
            <span className="workspace-nav-label">
              {index === 0 ? "创作空间" : "个人中心"}
            </span>
          )}
          <Link
            key={href}
            href={href}
            aria-label={label}
            title={label}
            aria-current={
              path === href || path.startsWith(href + "/") ? "page" : undefined
            }
            className={
              path === href || path.startsWith(href + "/") ? "active" : ""
            }
            onNavigate={() => setOpen(false)}
          >
            <WorkspaceNavContent
              icon={Icon}
              label={label}
              active={path === href || path.startsWith(href + "/")}
            />
          </Link>
        </div>
      ))}
    </nav>
  );
  return (
    <div
      className={`workspace-redesign workspace mg-workspace ${collapsed ? "collapsed" : ""}`}
    >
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
        <div className="workspace-space-label">
          <span className="workspace-space-icon">
            <FileText size={17} />
          </span>
          <div>
            个人工作台
            <small className="mt-1 block text-[10px] font-normal text-slate-400">
              让表达，更进一步
            </small>
          </div>
        </div>
        {nav()}
        <div className="workspace-side-note">
          <span className="text-[9px] tracking-widest text-indigo-400">
            MOGE · 创作手记
          </span>
          <p className="mt-3 mb-4 text-base leading-relaxed font-medium text-slate-700">
            好经历，
            <br />
            值得好好表达。
          </p>
          <Link
            className="inline-flex items-center gap-2 text-[11px] text-indigo-600 hover:text-indigo-800"
            href="/templates"
          >
            寻找一点灵感 <ArrowRight size={14} />
          </Link>
        </div>
        <Link href="/help" className="workspace-help-link" title="使用指南">
          <CircleHelp size={16} />
          <span className={collapsed ? "hidden" : ""}>使用指南</span>
          {!collapsed && <ArrowUpRight className="ml-auto" size={13} />}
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
              aria-expanded={open}
              onPress={() => setOpen(true)}
            >
              <Menu size={20} />
            </Button>
            <span>
              <span className="workspace-context-root">个人工作台</span>{" "}
              <ChevronRight size={13} />
              <b>{title}</b>
            </span>
          </div>
          <div className="mg-workspace-status">
            {path !== "/account" && <WalletControl compact />}
          </div>
        </header>
        <div className="workspace-view">{children}</div>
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
              <Link href="/help" className="workspace-help-link">
                <CircleHelp size={16} />
                使用指南
                <ArrowUpRight size={13} />
              </Link>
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
