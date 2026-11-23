"use client";

import Link from "next/link";
import { Alert, Card, Separator, buttonVariants } from "@heroui/react";
import { ArrowLeft, LockKeyhole, ShieldCheck } from "lucide-react";
import { WalletControl } from "../account/wallet/wallet";

/** 展示管理员钱包登录入口，denied 表示当前会话的钱包未获管理权限。 */
export function AdminLogin({ denied }: { denied: boolean }) {
  return (
    <div className="adm-root adm-theme grid min-h-dvh grid-rows-[auto_1fr_auto] bg-(--adm-shell)">
      <header className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5"
          aria-label="墨格首页"
        >
          <img src="/brand/mark.svg" alt="" width={37} height={37} />
          <strong className="text-sm">
            墨格 <span className="font-mono text-xs text-muted">MOGE</span>
          </strong>
        </Link>
        <Link
          href="/"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft size={15} /> 返回首页
        </Link>
      </header>

      {/* 单列认证入口在移动端和短窗口也优先呈现可操作控件。 */}
      <main className="grid h-fit w-full place-items-center self-center px-4 py-8 sm:py-12">
        <section
          className="grid w-full max-w-[426px] gap-5"
          aria-labelledby="admin-login-title"
        >
          <div className="border-l-2 border-accent pl-4">
            <p className="mb-2 text-xs font-semibold text-accent">
              墨格管理控制台
            </p>
            <h1
              id="admin-login-title"
              className="text-[28px] leading-tight font-bold"
            >
              平台管理登录
            </h1>
            <p className="mt-2 text-sm text-muted">
              仅限已获得授权的管理员钱包。
            </p>
          </div>

          <Card className="gap-0! rounded-lg! border border-(--adm-line) bg-(--adm-canvas)! p-0! shadow-sm!">
            <Card.Header className="grid! grid-cols-[38px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-b border-(--adm-line) p-4 sm:p-5">
              <span className="row-span-2 grid size-[38px] place-items-center rounded-md bg-(--adm-tint) text-accent">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
              <Card.Title render={(props) => <h2 {...props} />}>
                使用钱包安全登录
              </Card.Title>
              <Card.Description>
                在钱包内签名，验证管理员身份。
              </Card.Description>
            </Card.Header>
            <Card.Content className="gap-4! p-4 sm:p-5">
              {denied && (
                <Alert status="warning" role="alert">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>当前钱包没有平台管理权限</Alert.Title>
                    <Alert.Description>
                      请退出账号并切换到指定的管理员钱包。
                    </Alert.Description>
                  </Alert.Content>
                </Alert>
              )}
              <div className="min-h-11 [&_.platform-unavailable]:flex [&_.platform-unavailable]:items-start [&_.platform-unavailable]:gap-2 [&_.platform-unavailable]:rounded-md [&_.platform-unavailable]:bg-(--adm-tint) [&_.platform-unavailable]:p-3 [&_.platform-unavailable]:text-sm [&_.platform-unavailable]:text-muted [&_.platform-unavailable>svg]:shrink-0">
                <WalletControl appearance="admin-login" />
              </div>
              <Separator />
              <div className="flex items-start gap-2.5 text-xs leading-relaxed text-muted">
                <LockKeyhole
                  size={15}
                  className="shrink-0 text-accent"
                  aria-hidden="true"
                />
                <p>登录签名用于验证身份，不发起交易或收取费用。</p>
              </div>
            </Card.Content>
          </Card>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-7xl px-4 py-4 text-xs text-muted sm:px-8">
        © 墨格 MOGE
      </footer>
    </div>
  );
}
