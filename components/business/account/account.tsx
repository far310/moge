"use client";
import Link from "next/link";
import { useState } from "react";
import { cn } from "cn";
import { useQuery } from "@tanstack/react-query";
import { Button, TextField, Input, Label } from "@heroui/react";
import {
  Cloud,
  Coins,
  ArrowUpRight,
  ArrowRight,
  HardDrive,
  Crown,
  UserRound,
  ShieldCheck,
  ReceiptText,
} from "lucide-react";
import { WalletControl, WalletIdentity } from "./wallet/wallet";
import { VIP } from "./vip";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import type { PublicConfig } from "@/types/business/platform/status";
import { useNotice } from "@/components/common/feedback/notice-provider";

type AccountTab = "overview" | "membership" | "orders";
/** 提供账号概览、会员权益和订单记录，子页通过 URL 保留当前视图。 */
export function Account({ tab = "overview" }: { tab?: AccountTab }) {
  const session = useSession(),
    u = session.data?.user,
    notice = useNotice();
  const [nickname, setNickname] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const account = useQuery({
    queryKey: ["private-account", u?.id],
    queryFn: () =>
      api<{
        usage: { count: number; bytes: number };
        quotas: PublicConfig["quotas"];
      }>("account"),
    enabled: !!u && tab === "overview",
    retry: false,
    staleTime: 0,
  });
  const quotas = account.data?.quotas;
  const unlimited = !!u?.admin;
  const countLimit = quotas
    ? unlimited
      ? undefined
      : u?.vip
        ? quotas.vipCount
        : quotas.freeCount
    : undefined;
  const spaceLimit = quotas
    ? unlimited
      ? undefined
      : u?.vip
        ? quotas.vipMB
        : quotas.freeMB
    : undefined;
  const usedMB = account.data
    ? account.data.usage.bytes / 1024 / 1024
    : undefined;
  return (
    <div className="account-center page-content">
      <div className="page-heading">
        <div>
          <h1>账号与会员</h1>
          <p>管理作者资料、云端空间和永久会员。</p>
        </div>
      </div>
      <section
        className="account-identity-card workspace-cover"
        aria-label="账号信息"
      >
        <div className="account-identity-main">
          <WalletIdentity wallet={u?.wallet} avatarOnly />
          <div>
            <div className="account-name-line">
              <h2>
                {session.isPending
                  ? "正在读取账号…"
                  : u?.nickname || (u ? "墨格创作者" : "连接你的墨格账号")}
              </h2>
              {u && (
                <span className={cn("account-plan-badge", { "is-vip": u.vip })}>
                  {u.vip && <Crown size={12} />}
                  {u.vip ? "永久 VIP" : "免费账号"}
                </span>
              )}
            </div>
            <p className="account-wallet" title={u?.wallet}>
              {u?.wallet || "通过钱包登录，访问云端简历与会员权益。"}
            </p>
          </div>
        </div>
        <div className="account-wallet-control">
          <WalletControl compact={!!u} showIdentity={false} />
        </div>
      </section>
      <nav className="account-tabs" aria-label="账号中心导航">
        {(
          [
            ["overview", "账号概览", UserRound],
            ["membership", "会员权益", Crown],
            ["orders", "订单记录", ReceiptText],
          ] as const
        ).map(([key, label, Icon]) => (
          <Link
            key={key}
            href={key === "overview" ? "/account" : `/account?tab=${key}`}
            aria-current={tab === key ? "page" : undefined}
            className="account-tab-link"
            scroll={false}
          >
            <Icon size={16} aria-hidden="true" /> {label}
          </Link>
        ))}
      </nav>
      {tab === "overview" ? (
        <>
          {session.isPending ? (
            <div className="workspace-panel workspace-state" role="status">
              正在读取账号…
            </div>
          ) : !u ? (
            <section className="workspace-panel workspace-state account-guest-panel">
              <span className="workspace-icon">
                <ShieldCheck size={20} />
              </span>
              <h2>登录后查看账号概览</h2>
              <p>登录后，简历、模板积分与会员权益都会保存在你的账号中。</p>
              <Link
                className="workspace-inline-link"
                href="/account?tab=membership"
              >
                了解会员权益 <ArrowRight size={15} />
              </Link>
            </section>
          ) : (
            <>
              {account.error ? (
                <div className="workspace-panel workspace-state" role="alert">
                  <p>{account.error.message}</p>
                  <Button
                    variant="outline"
                    onPress={() => void account.refetch()}
                  >
                    重试
                  </Button>
                </div>
              ) : (
                <div className="account-usage-grid" aria-label="空间与积分">
                  <section className="workspace-panel account-usage-card">
                    <h2 className="account-card-label">
                      <Cloud size={17} />
                      <span>云端简历</span>
                    </h2>
                    <strong>
                      {account.data?.usage.count ?? "—"}
                      <small>
                        {unlimited ? "无限" : `/ ${countLimit ?? "—"} 份`}
                      </small>
                    </strong>
                    {unlimited ? (
                      <p>管理员空间不限额</p>
                    ) : (
                      <progress
                        aria-label="云端简历用量"
                        value={account.data?.usage.count ?? 0}
                        max={countLimit ?? 1}
                      />
                    )}
                    <Link className="workspace-inline-link" href="/resumes">
                      管理我的简历 <ArrowUpRight size={14} />
                    </Link>
                  </section>
                  <section className="workspace-panel account-usage-card">
                    <h2 className="account-card-label">
                      <HardDrive size={17} />
                      <span>云端空间</span>
                    </h2>
                    <strong>
                      {usedMB?.toFixed(2) ?? "—"}
                      <small>
                        {unlimited ? "无限" : `/ ${spaceLimit ?? "—"} MB`}
                      </small>
                    </strong>
                    {unlimited ? (
                      <p>管理员空间不限额</p>
                    ) : (
                      <>
                        <progress
                          aria-label="云端空间用量"
                          value={usedMB ?? 0}
                          max={spaceLimit ?? 1}
                        />
                        <p>包含原稿、历史版本与素材</p>
                      </>
                    )}
                  </section>
                  <section className="workspace-panel account-usage-card">
                    <h2 className="account-card-label">
                      <Coins size={17} />
                      <span>模板积分</span>
                    </h2>
                    <strong>
                      {(u.credits ?? 0).toLocaleString()}
                      <small>积分</small>
                    </strong>
                    <p>用于获取社区模板</p>
                    <Link
                      className="workspace-inline-link"
                      href="/account/credits"
                    >
                      查看收支明细 <ArrowUpRight size={14} />
                    </Link>
                  </section>
                </div>
              )}
              <div className="account-detail-grid">
                <section className="workspace-panel account-profile-panel">
                  <div className="account-section-heading">
                    <span className="account-section-icon">
                      <UserRound size={18} />
                    </span>
                    <div>
                      <h2>个人资料</h2>
                      <p>让社区认识你的创作。</p>
                    </div>
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setBusy(true);
                      try {
                        await api("account/profile", "PATCH", {
                          nickname: nickname ?? u.nickname,
                        });
                        await session.refetch();
                        setNickname(null);
                        notice("作者昵称已更新");
                      } catch (e) {
                        notice((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <TextField
                      value={nickname ?? u.nickname ?? ""}
                      onChange={setNickname}
                    >
                      <Label>作者昵称</Label>
                      <Input maxLength={40} placeholder="你的创作者名字" />
                    </TextField>
                    <div className="account-form-footer">
                      <p>用于展示你的原创模板与社区作品。</p>
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        isPending={busy}
                        isDisabled={!(nickname ?? u.nickname ?? "").trim()}
                      >
                        保存资料
                      </Button>
                    </div>
                  </form>
                </section>
                <section className="workspace-panel account-membership-summary">
                  <span className="account-membership-kicker">
                    <Crown size={18} /> 会员权益
                  </span>
                  <h2>{u.vip ? "永久 VIP 已开通" : "永久 VIP"}</h2>
                  <p>
                    {u.vip
                      ? "可使用高级与社区模板，并享有更多云端空间与 AI 额度。"
                      : "解锁高级与社区模板，获得更多云端空间和 AI 额度。"}
                  </p>
                  <Link
                    className="workspace-inline-link"
                    href="/account?tab=membership"
                  >
                    {u.vip ? "查看我的会员权益" : "探索永久 VIP"}
                    <ArrowRight size={16} />
                  </Link>
                </section>
              </div>
            </>
          )}
        </>
      ) : (
        <VIP section={tab} />
      )}
    </div>
  );
}
