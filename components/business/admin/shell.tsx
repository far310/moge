"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Breadcrumbs,
  Button,
  Chip,
  Modal,
  Separator,
  buttonVariants,
} from "@heroui/react";
import { AdminLogin } from "./login";
import { QuickNavigation } from "./quick-navigation";
import { adminGroups as groups } from "@/features/admin/config/navigation";
import {
  Menu,
  X,
  LogOut,
  ShieldCheck,
  ChevronRight,
  ArrowUpRight,
  PanelTop,
} from "lucide-react";
import { api } from "@/lib/http/platform-client";
import { useSession, usePlatformRefresh } from "@/features/account/session/queries";
import { AdminAlert, DirtyContext, QueryState, short } from "./shared";
export function AdminRoot({ children }: { children: ReactNode }) {
  const session = useSession(),
    path = usePathname(),
    router = useRouter(),
    params = useSearchParams(),
    refresh = usePlatformRefresh();
  const [mobile, setMobile] = useState(false),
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
    if (!admin && !login)
      router.replace("/admin/login?next=" + encodeURIComponent(path));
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
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: MouseEvent) => {
      const a = (e.target as Element).closest("a");
      if (
        a?.href &&
        a.href !== location.href &&
        !window.confirm("有尚未保存的更改，确定离开吗？")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const current = location.href;
    const pop = () => {
      if (!window.confirm("有尚未保存的更改，确定离开吗？"))
        router.replace(current);
    };
    document.addEventListener("click", guard, true);
    window.addEventListener("popstate", pop);
    return () => {
      document.removeEventListener("click", guard, true);
      window.removeEventListener("popstate", pop);
    };
  }, [dirty, router]);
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
  const navigation = (
    <>
      <div className="adm-logo">
        <img src="/brand/mark.svg" alt="" width={34} height={34} />
        <div>
          <strong>
            墨格 <span>MOGE</span>
          </strong>
          <small>管理控制台</small>
        </div>
        <Button
          className="adm-mobile-close"
          variant="ghost"
          isIconOnly
          aria-label="关闭导航"
          onPress={() => setMobile(false)}
        >
          <X size={18} />
        </Button>
      </div>
      <Separator />
      <nav aria-label="平台管理导航">
        {groups.map((g) => (
          <div className="adm-nav-group" key={g.label}>
            <span>{g.label}</span>
            {g.items.map(([key, label, Icon]) => (
              <Link
                key={key}
                href={"/admin" + (key ? "/" + key : "")}
                className={buttonVariants({
                  variant: section === key ? "secondary" : "ghost",
                  fullWidth: true,
                  className:
                    "adm-nav-link " + (section === key ? "active" : ""),
                })}
                aria-current={section === key ? "page" : undefined}
              >
                <Icon size={18} />
                <span>{label}</span>
                {section === key && <ChevronRight size={14} />}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <Link href="/resumes" className="adm-back-workspace">
        <PanelTop size={16} />
        <span>返回创作工作台</span>
        <ArrowUpRight size={14} />
      </Link>
      <div className="adm-sidebar-foot">
        <ShieldCheck size={18} />
        <div>
          <b>管理员专属空间</b>
          <small>关键操作均记录审计</small>
        </div>
      </div>
    </>
  );
  return (
    <DirtyContext value={value}>
      <div className="adm-root adm-theme adm-layout adm-redesign">
        <aside className="adm-sidebar" aria-label="管理导航">
          {navigation}
        </aside>
        <Modal.Backdrop
          isOpen={mobile}
          onOpenChange={setMobile}
          className="adm-theme adm-redesign adm-nav-backdrop"
        >
          <Modal.Container className="adm-nav-container">
            <Modal.Dialog aria-label="管理导航" className="adm-mobile-sidebar">
              {navigation}
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
        <div className="adm-work">
          <header className="adm-top">
            <Button
              variant="ghost"
              isIconOnly
              className="adm-mobile-menu"
              aria-label="打开管理导航"
              aria-expanded={mobile}
              onPress={() => setMobile(true)}
            >
              <Menu size={20} />
            </Button>
            <Breadcrumbs className="adm-breadcrumb" aria-label="当前位置">
              <Breadcrumbs.Item href="/admin">平台管理</Breadcrumbs.Item>
              <Breadcrumbs.Item>{title}</Breadcrumbs.Item>
            </Breadcrumbs>
            <div className="adm-top-actions">
              <QuickNavigation />
              <Separator orientation="vertical" />
              <div className="adm-identity">
                <Chip
                  size="sm"
                  color="accent"
                  variant="soft"
                  className="adm-admin-label"
                >
                  管理员
                </Chip>
                <code title={session.data!.user!.wallet}>
                  {short(session.data!.user!.wallet)}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={logout}
                  isPending={loggingOut}
                  aria-label="退出管理后台"
                >
                  <LogOut size={15} />
                  <span>退出</span>
                </Button>
              </div>
            </div>
          </header>
          <main className="adm-main" id="admin-content" key={path}>
            {logoutError && <AdminAlert>{logoutError}</AdminAlert>}
            {children}
          </main>
          <footer className="adm-footer">
            <span>墨格 MOGE · 管理控制台</span>
            <span>所有数据来自当前平台</span>
          </footer>
        </div>
      </div>
    </DirtyContext>
  );
}
