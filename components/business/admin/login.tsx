"use client";

import Link from "next/link";
import { Alert, Card, Chip, Separator, buttonVariants } from "@heroui/react";
import {
  ArrowLeft,
  ArrowRight,
  Fingerprint,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { WalletControl } from "../account/wallet/wallet";

export function AdminLogin({ denied }: { denied: boolean }) {
  return (
    <div className="adm-root adm-theme adm-login-page">
      <header className="adm-login-top">
        <Link href="/" className="adm-brand" aria-label="墨格首页">
          <img src="/brand/mark.svg" alt="" width={34} height={34} />
          <strong>
            墨格 <span>MOGE</span>
          </strong>
          <Separator orientation="vertical" />
          <span>管理控制台</span>
        </Link>
        <Link
          href="/"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft size={15} /> 返回首页
        </Link>
      </header>
      <main className="adm-login-main">
        <div className="adm-login-intro">
          <Chip size="sm" variant="soft" color="accent">
            <ShieldCheck size={13} /> 管理员工作空间
          </Chip>
          <h1>平台管理登录</h1>
          <p>管理内容、服务与运营，让每一处细节井然有序。</p>
        </div>
        <Card className="adm-login-card">
          <Card.Header>
            <div className="adm-login-icon">
              <Wallet size={25} strokeWidth={1.7} />
            </div>
            <Card.Title>使用钱包安全登录</Card.Title>
            <Card.Description>
              点击下方按钮，连接管理员钱包并确认登录签名。
            </Card.Description>
          </Card.Header>
          <Card.Content>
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
            <div className="adm-login-wallet">
              <WalletControl />
            </div>
            <div className="adm-login-flow" aria-label="登录步骤">
              <span>
                <i>1</i>连接钱包
              </span>
              <ArrowRight size={14} />
              <span>
                <i>2</i>签名验证
              </span>
            </div>
            <Separator />
            <div className="adm-login-assurance">
              <Fingerprint size={20} />
              <div>
                <strong>你的资产始终由你掌控</strong>
                <p>签名仅用于身份验证，不发起交易或收取费用。</p>
              </div>
            </div>
          </Card.Content>
          <Card.Footer>
            <ShieldCheck size={14} /> 仅对指定管理员开放，关键操作会记录审计。
          </Card.Footer>
        </Card>
        <p className="adm-login-hint">
          连接成功后会自动请求登录签名，请在钱包中确认。
        </p>
      </main>
      <footer className="adm-login-bottom">
        <span>© 墨格 MOGE</span>
        <span>平台管理控制台</span>
      </footer>
    </div>
  );
}
