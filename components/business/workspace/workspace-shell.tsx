"use client";
import Link, { useLinkStatus } from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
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
import { cn } from "cn";
import walletAccountStyles from "@/components/business/account/wallet/loading.module.scss";
import { Brand } from "@/components/common/layout/public-shell";
import { workspaceLinks } from "@/features/workspace/config/navigation";
const WalletControl = dynamic(
  () =>
    import("@/components/business/account/wallet/wallet").then(
      (module) => module.WalletControl,
    ),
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
  // 混用 Pages API 时，Next 导航类型允许路由上下文缺省。
  const path = usePathname() ?? "",
    [collapsed, setCollapsed] = useState(false),
    [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const title =
    workspaceLinks.find(
      ([, , href]) => path === href || path.startsWith(href + "/"),
    )?.[1] || "工作空间";
  /** 桌面和移动端使用同一份导航配置与当前页状态。 */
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
            className={cn({
              active: path === href || path.startsWith(href + "/"),
            })}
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
    <div className={cn("mg-workspace", { collapsed })}>
      <aside className="workspace-side">
        <div className="side-brand">
          <Brand />
          <Button
            variant="ghost"
            isIconOnly
            size="sm"
            className="collapse-button"
            aria-label={collapsed ? "展开导航" : "收起导航"}
            aria-expanded={!collapsed}
            aria-controls="workspace-sidebar"
            onPress={() => setCollapsed((value) => !value)}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </Button>
        </div>
        <div id="workspace-sidebar">{nav()}</div>
        {/* 招呼语的位置留给指南与官网等低频入口。 */}
        <Link
          href="/help"
          className="workspace-help-link"
          title="使用指南"
          aria-label="使用指南"
        >
          <CircleHelp size={16} />
          <span>使用指南</span>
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
