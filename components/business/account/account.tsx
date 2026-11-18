"use client";
import Link from "next/link";
import { useState } from "react";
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
} from "lucide-react";
import { WalletControl } from "./wallet/wallet";
import { VIP } from "./vip";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import type { PublicConfig } from "@/types/business/platform/status";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { WalletAvatar } from "@/components/common/identity/wallet-avatar";

type AccountTab = "overview" | "membership" | "orders";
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
    enabled: !!u,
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
          <span className="workspace-eyebrow">你的身份，你的创作空间</span>
          <h1>账号与会员</h1>
          <p>管理个人资料、空间用量与会员权益，一处就好。</p>
        </div>
        <span className="workspace-heading-mark" aria-hidden="true">
          <UserRound size={23} />
        </span>
      </div>
      <section className="account-identity-card" aria-label="账号信息">
        <div className="account-identity-main">
          <WalletAvatar seed={u?.wallet || "moge"} size={56} />
          <div>
            <div className="account-name-line">
              <h2>
                {session.isPending
                  ? "正在读取账号…"
                  : u?.nickname || "墨格创作者"}
              </h2>
              {u && (
                <span className={`account-plan-badge ${u.vip ? "is-vip" : ""}`}>
                  {u.vip && <Crown size={12} />}
                  {u.vip ? "永久 VIP" : "免费账号"}
                </span>
              )}
            </div>
            <p className="account-wallet" title={u?.wallet}>
              {u?.wallet || "连接钱包，开启属于你的云端创作空间。"}
            </p>
          </div>
        </div>
        <div className="account-wallet-control">
          <WalletControl compact={!!u} />
        </div>
      </section>
      <nav className="account-tabs" aria-label="账号中心导航">
        {(
          [
            ["overview", "账号概览"],
            ["membership", "会员权益"],
            ["orders", "订单记录"],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            href={key === "overview" ? "/account" : `/account?tab=${key}`}
            aria-current={tab === key ? "page" : undefined}
            className="account-tab-link"
            scroll={false}
          >
            {label}
          </Link>
        ))}
      </nav>
      {tab === "overview" ? (
        <>
          {!u ? (
            <section className="account-guest-panel">
              <ShieldCheck size={28} />
              <h2>用一个身份，收藏所有准备。</h2>
              <p>登录后，简历、模板积分与会员权益都会保存在你的账号中。</p>
              <Link href="/account?tab=membership">
                了解会员权益 <ArrowRight size={15} />
              </Link>
            </section>
          ) : (
            <>
              {account.error ? (
                <div className="platform-panel" role="alert">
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
                  <section className="account-usage-card">
                    <div className="account-card-label">
                      <Cloud size={17} />
                      <span>云端简历</span>
                    </div>
                    <strong>
                      {account.data?.usage.count ?? "—"}
                      <small>{unlimited ? "无限" : `/ ${countLimit ?? "—"} 份`}</small>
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
                    <Link href="/resumes">
                      管理我的简历 <ArrowUpRight size={14} />
                    </Link>
                  </section>
                  <section className="account-usage-card">
                    <div className="account-card-label">
                      <HardDrive size={17} />
                      <span>云端空间</span>
                    </div>
                    <strong>
                      {usedMB?.toFixed(2) ?? "—"}
                      <small>{unlimited ? "无限" : `/ ${spaceLimit ?? "—"} MB`}</small>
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
                  <section className="account-usage-card">
                    <div className="account-card-label">
                      <Coins size={17} />
                      <span>模板积分</span>
                    </div>
                    <strong>
                      {(u.credits ?? 0).toLocaleString()}
                      <small>积分</small>
                    </strong>
                    <span className="account-credit-note">让原创获得回响</span>
                    <Link href="/account/credits">
                      查看收支明细 <ArrowUpRight size={14} />
                    </Link>
                  </section>
                </div>
              )}
              <div className="account-detail-grid">
                <section className="account-profile-panel">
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
                <section
                  className={`account-membership-summary ${u.vip ? "is-vip" : ""}`}
                >
                  <span className="account-membership-kicker">
                    <Crown size={15} /> MOGE MEMBERSHIP
                  </span>
                  <h2>
                    {u.vip ? "永久相伴，自由创作。" : "为下一步，留更多空间。"}
                  </h2>
                  <p>
                    {u.vip
                      ? "你已解锁高级与社区模板。安心表达，其余交给墨格。"
                      : "更多云端空间、更多 AI 额度，以及全部高级模板。"}
                  </p>
                  <Link href="/account?tab=membership">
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
