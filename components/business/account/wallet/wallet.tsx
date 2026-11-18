"use client";
import loadingStyles from "./loading.module.scss";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button, Dropdown, Label } from "@heroui/react";
import { Wallet, ChevronDown } from "lucide-react";
import { useNotice } from "@/components/common/feedback/notice-provider";
import styles from "./wallet-account.module.scss";
import { useSession, usePlatformRefresh } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { api } from "@/lib/http/platform-client";
const Runtime = dynamic(() => import("./wallet-runtime"), {
  ssr: false,
  loading: () => null,
});
const WalletIdentity = dynamic(() => import("./wallet-identity"), {
  ssr: false,
  loading: () => (
    <span className={loadingStyles.placeholder} aria-hidden="true" />
  ),
});
import type { PayOrder } from "@/types/business/account/order";

export function WalletControl({
  order,
  onPaid,
  compact = false,
}: {
  order?: PayOrder;
  onPaid?: (hash: string) => void;
  compact?: boolean;
}) {
  const session = useSession(),
    status = useStatus(),
    refresh = usePlatformRefresh();
  const notice = useNotice();
  const user = session.data?.user;
  const [runtimeRequested, setRuntimeRequested] = useState(
    !compact || Boolean(order),
  );
  const [autoLogin, setAutoLogin] = useState(false);
  if (compact && user)
    return (
      <div
        className={`wallet-controls wallet-controls-compact workspace-account ${styles.account}`}
      >
        <Dropdown>
          <Button
            variant="ghost"
            className={styles.trigger}
            aria-label="账号与作品菜单"
          >
            <WalletIdentity wallet={user.wallet} />
            <span
              className={styles.credits}
              aria-label={`我的积分：${user.credits ?? 0}`}
            >
              <strong>{(user.credits ?? 0).toLocaleString()}</strong>
              <span>积分</span>
            </span>
            <ChevronDown className={styles.chevron} size={13} />
          </Button>
          <Dropdown.Popover className={styles.popover}>
            <Dropdown.Menu
              aria-label="账号与作品"
              onAction={(key) => {
                if (key === "logout")
                  void api("auth/logout", "POST")
                    .then(refresh)
                    .catch(() => notice("退出未完成，请重试"));
                if (key === "wallet")
                  void import("./wallet-runtime")
                    .then((runtime) => runtime.openWalletAccount())
                    .catch(() => notice("钱包加载失败，请重试"));
              }}
            >
              <Dropdown.Item id="account" textValue="账号与会员" href="/account">
                <Label>账号与会员{user.vip ? " · 永久 VIP" : ""}</Label>
              </Dropdown.Item>
              <Dropdown.Item id="wallet" textValue="管理钱包">
                <Label>管理钱包</Label>
              </Dropdown.Item>
              <Dropdown.Item
                id="credits"
                textValue="积分与流水"
                href="/account/credits"
              >
                <Label>积分与流水 · {user.credits ?? 0}</Label>
              </Dropdown.Item>
              <Dropdown.Item
                id="templates"
                textValue="我的模板"
                href="/my-templates"
              >
                <Label>我的模板</Label>
              </Dropdown.Item>
              <Dropdown.Item id="logout" textValue="退出账号">
                <Label>退出账号</Label>
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </div>
    );
  if (compact && (status.isPending || session.isPending))
    return (
      <div
        className={loadingStyles.loading}
        role="status"
        aria-label="正在加载账号"
      >
        <span />
        <span />
      </div>
    );
  if (status.isPending)
    return <div className="platform-unavailable">正在检查钱包登录服务…</div>;
  if (status.isError)
    return (
      <div className="platform-unavailable">
        钱包服务状态暂时无法获取。
        <Button variant="ghost" onPress={() => void status.refetch()}>
          重试
        </Button>
      </div>
    );
  if (session.isError && !user)
    return (
      <div className="platform-unavailable" role="alert">
        账号状态暂时无法获取。
        <Button variant="ghost" onPress={() => void session.refetch()}>
          重试
        </Button>
      </div>
    );
  if (!status.data?.wallet)
    return (
      <div className="platform-unavailable">
        <Wallet size={18} />
        <span>
          钱包登录尚未启用
          <span className="muted">
            {status.data?.database
              ? "，数据库已连接，请配置 Reown Project ID。"
              : "，请先配置数据库和 Reown Project ID。"}
          </span>
        </span>
      </div>
    );
  return (
    <div className="wallet-controls">
      {runtimeRequested ? (
        <Runtime
          order={order}
          onPaid={onPaid}
          compact={compact}
          autoLogin={autoLogin}
        />
      ) : (
        <Button
          variant="primary"
          size="sm"
          className="wallet-login-button"
          onPress={() => {
            setAutoLogin(true);
            setRuntimeRequested(true);
          }}
        >
          <Wallet size={17} />
          <span>连接钱包并登录</span>
        </Button>
      )}
      {session.data?.user && !compact && (
        <Button
          variant="ghost"
          onPress={async () => {
            await api("auth/logout", "POST");
            await refresh();
          }}
        >
          退出账号
        </Button>
      )}
    </div>
  );
}
