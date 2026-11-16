"use client";
import dynamic from "next/dynamic";
import { Button } from "@heroui/react";
import { Wallet } from "lucide-react";
import {
  useSession,
  useStatus,
  usePlatformRefresh,
  api,
} from "@/lib/platform-client";
const Runtime = dynamic(() => import("./wallet-runtime"), {
  ssr: false,
  loading: () => <span>正在加载钱包…</span>,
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
      <Runtime order={order} onPaid={onPaid} compact={compact} />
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
