"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button, Dropdown, Label } from "@heroui/react";
import { Wallet, ChevronDown } from "lucide-react";
import { useNotice } from "../providers";
import {
  useSession,
  useStatus,
  usePlatformRefresh,
  api,
} from "@/lib/platform-client";
const Runtime = dynamic(() => import("./wallet-runtime"), {
  ssr: false,
  loading: () => null,
});
const WalletIdentity = dynamic(() => import("./wallet-identity"), {
  ssr: false,
  loading: () => (
    <span className="workspace-account-placeholder" aria-hidden="true" />
  ),
});
export type PayOrder = {
  id: string;
  wallet: string;
  status: string;
  txHash?: string | null;
  submittedHash?: string | null;
  reason?: string | null;
  createdAt: string;
  payment: {
    chainId: number;
    name: string;
    token: string;
    symbol: string;
    amount: string;
    decimals: number;
    recipient: string;
    confirmations: number;
  };
};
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
      <div className="wallet-controls wallet-controls-compact workspace-account">
        <Dropdown>
          <Button
            variant="ghost"
            className="workspace-account-trigger"
            aria-label="账号与作品菜单"
          >
            <WalletIdentity wallet={user.wallet} />
            <span
              className="workspace-account-credits"
              aria-label={`我的积分：${user.credits ?? 0}`}
            >
              <strong>{(user.credits ?? 0).toLocaleString()}</strong>
              <span>积分</span>
            </span>
            <ChevronDown className="workspace-account-chevron" size={13} />
          </Button>
          <Dropdown.Popover className="studio-popover">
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
              <Dropdown.Item id="account" textValue="我的账号" href="/account">
                <Label>我的账号{user.vip ? " · 永久 VIP" : ""}</Label>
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
        className="workspace-wallet-loading"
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
