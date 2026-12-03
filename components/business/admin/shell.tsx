"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Breadcrumbs,
  Button,
  Card,
  Drawer,
  Dropdown,
  Label,
  buttonVariants,
} from "@heroui/react";
import { cn } from "cn";
import { AdminLogin } from "./login";
import { QuickNavigation } from "./quick-navigation";
import { WorkspaceArt } from "./workspace-art";
import { adminGroups as groups } from "@/features/admin/config/navigation";
import {
  Menu,
  LogOut,
  ShieldCheck,
  Activity,
  ArrowUpRight,
  PanelLeftClose,
  PanelLeftOpen,
  PanelTop,
  ChevronDown,
} from "lucide-react";
import { api } from "@/lib/http/platform-client";
import {
  useSession,
  usePlatformRefresh,
} from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { AdminAlert, DirtyContext, QueryState } from "./shared";

const WalletIdentity = dynamic(
  () => import("../account/wallet/wallet-identity"),
  {
    ssr: false,
    loading: () => (
      <span
        className="size-[30px] shrink-0 rounded-full bg-(--adm-tint)"
        aria-hidden="true"
      />
    ),
  },
);

/** 显示 API 返回的能力状态；加载和失败不误报成未配置。 */
function AdminServiceStatus() {
  const { data, isPending, isError } = useStatus();
  return (
    <Card className="adm-sidebar-status rounded-2xl! border border-(--adm-line) bg-(--adm-canvas)! p-3.5! shadow-none!">
      <Card.Header className="flex-row! items-center gap-2 p-0!">
        <Activity size={15} />
        <Card.Title className="text-xs!">平台服务</Card.Title>
      </Card.Header>
      <Card.Content className="gap-1.5 p-0!">
        {(
          [
            ["数据库", data?.database],
            ["云端存储", data?.storage],
            ["实时协作", data?.collaboration],
            ["钱包配置", data?.wallet],
          ] as const
        ).map(([label, ready]) => (
          <div
            key={label}
            className="flex items-center justify-between gap-2 text-xs"
          >
            <span className="flex items-center gap-2">
              <i
                className={cn("size-1.5 rounded-full bg-muted", {
                  "bg-success": !isError && ready === true,
                })}
              />
              {label}
            </span>
            <small className="text-[11px] text-muted">
              {isPending
                ? "查询中"
                : isError
                  ? "未知"
                  : ready
                    ? "已就绪"
                    : "未就绪"}
            </small>
          </div>
        ))}
      </Card.Content>
    </Card>
  );
}

/** 按管理员会话保护后台布局，提供顶栏面包屑、可收起的桌面侧栏和移动导航抽屉。 */
export function AdminRoot({ children }: { children: ReactNode }) {
  const session = useSession(),
  // 混用 Pages API 时，Next 导航类型允许路由上下文缺省。
    path = usePathname() ?? "",
    router = useRouter(),
    params = useSearchParams() ?? new URLSearchParams(),
    refresh = usePlatformRefresh();
  const [mobile, setMobile] = useState(false),
    [sidebarCollapsed, setSidebarCollapsed] = useState(false),
    [dirty, setDirty] = useState(false),
    [loggingOut, setLoggingOut] = useState(false),
    [logoutError, setLogoutError] = useState("");
  const value = useMemo(() => ({ dirty, setDirty }), [dirty]);
  const login = path === "/admin/login",
    admin = !!session.data?.user?.admin;
  const section = path.split("/")[2] || "";
  const title =
    groups.flatMap((g) => g.items).find((i) => i[0] === section)?.[1] ||
    "平台管理";
  useEffect(() => {
    if (session.isPending || session.error) return;
    if (!admin && !login) {
      // 登录后返回原查询状态，例如系统配置的支付标签。
      const next = path + window.location.search;
      router.replace("/admin/login?next=" + encodeURIComponent(next));
    }
    if (admin && login) {
      const next = params.get("next") || "/admin";
      router.replace(
        /^\/admin(?:\/|$)/.test(next) && !next.startsWith("/admin/login")
          ? next
          : "/admin",
      );
    }
  }, [admin, login, session.isPending, session.error, path, router, params]);
  useEffect(() => setMobile(false), [path]);
  // 存储仅用于恢复桌面折叠偏好；存储不可用也不影响导航。
  useEffect(() => {
    try {
      setSidebarCollapsed(
        localStorage.getItem("moge:admin:sidebar") === "collapsed",
      );
    } catch {
      /* 继续使用默认展开状态。 */
    }
  }, []);
  /** 更新当前导航宽度，并尽可能记住偏好。 */
  function toggleSidebar() {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      localStorage.setItem(
        "moge:admin:sidebar",
        next ? "collapsed" : "expanded",
      );
    } catch {
      /* 保留本次会话内的选择。 */
    }
  }
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: MouseEvent) => {
      const a = (e.target as Element).closest("a");
      // 页内锚点不离开表单，定位到其他字段时不弹出丢弃提示。
      if (a?.getAttribute("href")?.startsWith("#")) return;
      if (
        a?.href &&
        a.href !== location.href &&
        !window.confirm("有尚未保存的更改，确定离开吗？")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const current = new URL(location.href);
    const pop = () => {
      if (
        location.pathname === current.pathname &&
        location.search === current.search
      )
        return;
      if (!window.confirm("有尚未保存的更改，确定离开吗？"))
        router.replace(current.href);
    };
    document.addEventListener("click", guard, true);
    window.addEventListener("popstate", pop);
    return () => {
      document.removeEventListener("click", guard, true);
      window.removeEventListener("popstate", pop);
    };
  }, [dirty, router]);
  /** 保留未保存变更保护，退出后刷新会话及私有缓存。 */
  async function logout() {
    if (dirty && !window.confirm("有尚未保存的更改，确定退出吗？")) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await api("auth/logout", "POST");
      await refresh();
      router.replace("/admin/login");
    } catch (e) {
      setLogoutError((e as Error).message);
    } finally {
      setLoggingOut(false);
    }
  }
  if (session.isPending || session.error)
    return (
      <div className="adm-root adm-auth">
        <QueryState
          pending={session.isPending}
          error={session.error}
          retry={session.refetch}
        />
      </div>
    );
  if (!admin || login)
    return <AdminLogin denied={!!session.data?.user && !admin} />;
  const sidebarToggleLabel = sidebarCollapsed ? "展开导航" : "收起导航";
  /** 桌面折叠时将文字藏在图标后，沿用同一组链接供移动抽屉使用。 */
  const navigation = (inDrawer: boolean) => (
    <>
      {/* 深色底座使用品牌包的反白标志，折叠与移动抽屉共用同一资源。 */}
      <div className="adm-logo flex min-h-11 items-center gap-2.5 px-1">
        <span className="adm-brand-mark">
          <img src="/brand/mark-reversed.png" alt="" width={28} height={21} />
        </span>
        <div className="min-w-0 whitespace-nowrap">
          <strong className="block text-sm font-bold">
            墨格 <span className="font-mono text-[10px] text-muted">MOGE</span>
          </strong>
          <small className="block text-[11px] text-muted">管理控制台</small>
        </div>
        {inDrawer ? (
          <Drawer.CloseTrigger aria-label="关闭导航" className="ml-auto" />
        ) : (
          <Button
            className="adm-sidebar-toggle"
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label={sidebarToggleLabel}
            aria-expanded={!sidebarCollapsed}
            aria-controls="admin-sidebar-navigation"
            onPress={toggleSidebar}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </Button>
        )}
      </div>
      <nav
        id={inDrawer ? undefined : "admin-sidebar-navigation"}
        aria-label="平台管理导航"
        className="grid gap-3"
      >
        {groups.map((g) => (
          <div className="adm-nav-group grid gap-1" key={g.label}>
            <span className="px-2.5 pb-0.5 text-[11px] font-medium text-muted">
              {g.label}
            </span>
            {g.items.map(([key, label, Icon]) => (
              <Link
                key={key}
                href={"/admin" + (key ? "/" + key : "")}
                className={buttonVariants({
                  variant: section === key ? "secondary" : "ghost",
                  fullWidth: true,
                  className:
                    "adm-nav-link h-9 justify-start gap-2.5 rounded-full px-3 text-[13px]",
                })}
                aria-current={section === key ? "page" : undefined}
                aria-label={label}
                title={!inDrawer && sidebarCollapsed ? label : undefined}
              >
                <Icon size={18} />
                <span>{label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="mt-auto grid gap-2.5">
        <AdminServiceStatus />
        {/* 纹理与操作共用一个链接，整块区域都能点击并反馈悬停。 */}
        <Link
          href="/resumes"
          className={buttonVariants({
            variant: "ghost",
            fullWidth: true,
            className: "adm-back-workspace",
          })}
          aria-label="返回创作工作台"
          title={!inDrawer && sidebarCollapsed ? "返回创作工作台" : undefined}
        >
          <WorkspaceArt />
          <PanelTop size={16} aria-hidden="true" />
          <span className="adm-workspace-label">返回创作工作台</span>
          <ArrowUpRight
            size={14}
            className="adm-workspace-arrow"
            aria-hidden="true"
          />
        </Link>
      </div>
    </>
  );
  return (
    <DirtyContext value={value}>
      <div
        className="adm-root adm-theme adm-layout min-h-dvh bg-(--adm-canvas) min-[921px]:grid min-[921px]:grid-cols-[var(--adm-sidebar-width)_minmax(0,1fr)]"
        data-sidebar-collapsed={sidebarCollapsed}
      >
        <aside
          id="admin-desktop-sidebar"
          className="adm-sidebar sticky top-0 hidden h-dvh flex-col gap-5 overflow-y-auto p-3 min-[921px]:flex"
          aria-label="管理导航"
        >
          {navigation(false)}
        </aside>
        <Drawer.Backdrop
          isOpen={mobile}
          onOpenChange={setMobile}
          className="adm-theme"
        >
          <Drawer.Content placement="left" className="adm-nav-container">
            <Drawer.Dialog
              aria-label="管理导航"
              className="adm-mobile-sidebar flex h-full flex-col gap-5 overflow-auto bg-(--adm-shell) p-3!"
            >
              {navigation(true)}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
        <div className="min-w-0">
          <header className="adm-top sticky top-0 z-10 flex min-h-[56px] items-center gap-2 bg-(--adm-shell) px-3 sm:gap-4 sm:px-5 min-[921px]:min-h-[64px]">
            <Button
              variant="ghost"
              isIconOnly
              className="shrink-0 min-[921px]:hidden!"
              aria-label="打开管理导航"
              aria-expanded={mobile}
              onPress={() => setMobile(true)}
            >
              <Menu size={20} />
            </Button>
            {/* 顶栏展示当前位置，后台首页入口作为面包屑的第一项。 */}
            <Breadcrumbs className="adm-breadcrumbs" aria-label="当前位置">
              <Breadcrumbs.Item href="/admin">平台管理</Breadcrumbs.Item>
              {path === "/admin/dictionary" || path === "/admin/settings/dictionary" || path === "/admin/templates/settings/dictionary" ? (
                <>
                  <Breadcrumbs.Item href="/admin/dictionary">平台设置</Breadcrumbs.Item>
                  <Breadcrumbs.Item>字典管理</Breadcrumbs.Item>
                </>
              ) : (
                <Breadcrumbs.Item><span className="block truncate">{title}</span></Breadcrumbs.Item>
              )}
            </Breadcrumbs>
            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
              <QuickNavigation />
              <Dropdown>
                <Button
                  variant="ghost"
                  size="sm"
                  isPending={loggingOut}
                  aria-label="管理员账号"
                  className="h-10 gap-2 rounded-full px-1.5 sm:px-2"
                >
                  <span className="adm-top-wallet flex items-center gap-2">
                    <WalletIdentity wallet={session.data!.user!.wallet} />
                  </span>
                  <ChevronDown
                    size={14}
                    className="text-muted"
                    aria-hidden="true"
                  />
                </Button>
                <Dropdown.Popover className="adm-theme">
                  <Dropdown.Menu aria-label="管理员账号操作">
                    <Dropdown.Item id="identity" textValue="管理员" isDisabled>
                      <ShieldCheck size={16} />
                      <Label>管理员</Label>
                    </Dropdown.Item>
                    <Dropdown.Item
                      id="logout"
                      variant="danger"
                      textValue="退出管理后台"
                      onAction={() => void logout()}
                    >
                      <LogOut size={16} />
                      <Label>退出管理后台</Label>
                    </Dropdown.Item>
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
            </div>
          </header>
          <div className="adm-main-frame min-w-0">
            <main
              className="adm-main mx-auto grid w-full max-w-[1680px] min-w-0 content-start gap-4 px-3 py-5 sm:px-5 sm:py-6 xl:px-6"
              id="admin-content"
              key={path}
            >
              {logoutError && <AdminAlert>{logoutError}</AdminAlert>}
              {children}
            </main>
          </div>
        </div>
      </div>
    </DirtyContext>
  );
}
