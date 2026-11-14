"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@heroui/react";
import {
  type LucideIcon,
  Activity,
  Users,
  ReceiptText,
  LayoutTemplate,
  Palette,
  Bot,
  CreditCard,
  GitPullRequest,
  ScrollText,
  Menu,
  X,
  LogOut,
  ShieldCheck,
  ChevronRight,
  LockKeyhole,
  ArrowLeft,
} from "lucide-react";
import { api, useSession, usePlatformRefresh } from "@/lib/platform-client";
import { WalletControl } from "../platform/wallet";
import { DirtyContext, QueryState, short } from "./shared";
const groups: { label: string; items: [string, string, LucideIcon][] }[] = [
  { label: "工作空间", items: [["", "平台概览", Activity]] },
  {
    label: "业务管理",
    items: [
      ["users", "用户与会员", Users],
      ["orders", "订单管理", ReceiptText],
    ],
  },
  {
    label: "内容管理",
    items: [
      ["templates", "模板管理", LayoutTemplate],
      ["themes", "主题管理", Palette],
    ],
  },
  {
    label: "平台设置",
    items: [
      ["ai", "AI 设置", Bot],
      ["billing", "支付与权益", CreditCard],
      ["releases", "配置发布", GitPullRequest],
      ["audit", "审计日志", ScrollText],
    ],
  },
];
export function AdminRoot({ children }: { children: ReactNode }) {
  const session = useSession(),
    path = usePathname(),
    router = useRouter(),
    params = useSearchParams(),
    refresh = usePlatformRefresh();
  const [mobile, setMobile] = useState(false),
    [narrow, setNarrow] = useState(false),
    [dirty, setDirty] = useState(false),
    [loggingOut, setLoggingOut] = useState(false),
    [logoutError, setLogoutError] = useState("");
  const sidebar = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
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
    const media = window.matchMedia("(max-width: 800px)");
    const update = () => {
      setNarrow(media.matches);
      if (!media.matches) setMobile(false);
    };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!mobile || !narrow) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () =>
      Array.from(
        sidebar.current?.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled])",
        ) || [],
      );
    focusable()[0]?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobile(false);
      }
      if (event.key !== "Tab") return;
      const elements = focusable(),
        first = elements[0],
        last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keydown);
      menuButton.current?.focus();
    };
  }, [mobile, narrow]);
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
    return (
      <div className="adm-root adm-auth">
        <Link href="/" className="adm-auth-back">
          <ArrowLeft size={16} />
          返回墨格
        </Link>
        <section className="adm-login-card">
          <img src="/brand/mark.png" alt="墨格" />
          <div className="adm-login-kicker">MOGE ADMIN</div>
          <h1>平台管理登录</h1>
          <p>
            使用指定的管理员钱包连接并签名，
            <br />
            进入墨格运营与配置后台。
          </p>
          {session.data?.user && !admin && (
            <div className="adm-inline-error" role="alert">
              当前钱包没有平台管理权限。请退出并切换到指定管理员钱包。
            </div>
          )}
          <WalletControl />
          <div className="adm-login-security">
            <LockKeyhole size={15} />
            <span>签名仅用于身份验证，不发起交易。</span>
          </div>
          <footer>
            <ShieldCheck size={14} />
            仅对平台管理员开放
          </footer>
        </section>
        <div className="adm-auth-foot">墨格 MOGE · 平台管理</div>
      </div>
    );
  return (
    <DirtyContext value={value}>
      <div className="adm-root adm-layout">
        {mobile && (
          <button
            className="adm-scrim"
            aria-label="关闭管理导航"
            onClick={() => setMobile(false)}
          />
        )}
        <aside
          ref={sidebar}
          id="admin-navigation"
          className={`adm-sidebar ${mobile ? "is-open" : ""}`}
          inert={narrow && !mobile}
          aria-hidden={narrow && !mobile ? true : undefined}
          role={narrow && mobile ? "dialog" : undefined}
          aria-modal={narrow && mobile ? true : undefined}
          aria-label="管理导航"
        >
          <div className="adm-logo">
            <img src="/brand/mark.png" alt="" />
            <div>
              <strong>
                墨格 <span>MOGE</span>
              </strong>
              <small>平台管理</small>
            </div>
            <button
              className="adm-mobile-close"
              aria-label="关闭导航"
              onClick={() => setMobile(false)}
            >
              <X size={18} />
            </button>
          </div>
          <nav aria-label="平台管理导航">
            {groups.map((g) => (
              <div className="adm-nav-group" key={g.label}>
                <span>{g.label}</span>
                {g.items.map(([key, label, Icon]) => (
                  <Link
                    key={key}
                    href={"/admin" + (key ? "/" + key : "")}
                    className={section === key ? "active" : ""}
                    aria-current={section === key ? "page" : undefined}
                  >
                    <Icon size={18} />
                    {label}
                    {section === key && <i />}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          <div className="adm-sidebar-foot">
            <ShieldCheck size={16} />
            <div>
              <b>管理员专属空间</b>
              <small>关键操作均记录审计</small>
            </div>
          </div>
        </aside>
        <div className="adm-work" inert={narrow && mobile}>
          <header className="adm-top">
            <button
              className="adm-mobile-menu"
              ref={menuButton}
              aria-label="打开管理导航"
              aria-controls="admin-navigation"
              aria-expanded={mobile}
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <div className="adm-breadcrumb">
              平台管理
              <ChevronRight size={14} />
              <strong>{title}</strong>
            </div>
            <div className="adm-identity">
              <span className="adm-admin-label">管理员</span>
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
          </header>
          <main className="adm-main" key={path}>
            {logoutError && (
              <div className="adm-inline-error" role="alert">
                {logoutError}
              </div>
            )}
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
