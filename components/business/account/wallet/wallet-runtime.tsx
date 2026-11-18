"use client";
import { AppKitAccountButton, createAppKit } from "@reown/appkit/react";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import {
  base,
  mainnet,
  arbitrum,
  optimism,
  polygon,
} from "@reown/appkit/networks";
import {
  WagmiProvider,
  useAccount,
  useSignMessage,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { getConnection, watchConnection } from "@wagmi/core";
import { erc20Abi, parseUnits, type Address } from "viem";
import { Button, Spinner } from "@heroui/react";
import { Wallet } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/http/platform-client";
import { useSession, usePlatformRefresh } from "@/features/account/session/queries";
import {
  loginWithWallet,
  type LoginChallenge,
  type WalletLoginPhase,
} from "@/features/account/wallet/wallet-login";
import { useNotice } from "@/components/common/feedback/notice-provider";
import type { PayOrder } from "@/types/business/account/order";
const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || "";
const networks = [base, mainnet, arbitrum, optimism, polygon] as [
  typeof base,
  typeof mainnet,
  typeof arbitrum,
  typeof optimism,
  typeof polygon,
];
const adapter = projectId
  ? new WagmiAdapter({ projectId, networks, ssr: true })
  : null;
const appKit = adapter
  ? createAppKit({
      adapters: [adapter],
      projectId,
      networks,
      metadata: {
        name: "墨格 MOGE",
        description: "让每一段经历，都有恰好的表达",
        url: process.env.NEXT_PUBLIC_APP_ORIGIN || "http://127.0.0.1:3000",
        icons: [
          (process.env.NEXT_PUBLIC_APP_ORIGIN || "http://127.0.0.1:3000") +
            "/brand/mark.png",
        ],
      },
      features: { analytics: false, email: false, socials: false },
      themeMode: "light",
      themeVariables: { "--w3m-accent": "#4f5ee8" },
    })
  : null;

let loginPhase: WalletLoginPhase = "idle";
const loginListeners = new Set<() => void>();
const subscribeLogin = (listener: () => void) => {
  loginListeners.add(listener);
  return () => {
    loginListeners.delete(listener);
  };
};
function setLoginPhase(phase: WalletLoginPhase) {
  loginPhase = phase;
  loginListeners.forEach((listener) => listener());
}
let logoutTask: Promise<void> | null = null;
function clearSession(refresh: () => Promise<void>) {
  if (!logoutTask) {
    logoutTask = api("auth/logout", "POST")
      .then(refresh)
      .finally(() => {
        logoutTask = null;
      });
  }
  return logoutTask;
}

function Controls({
  order,
  onPaid,
  compact,
  autoLogin,
}: {
  order?: PayOrder;
  onPaid?: (hash: string) => void;
  compact?: boolean;
  autoLogin?: boolean;
}) {
  const { address, chainId } = useAccount(),
    { signMessageAsync } = useSignMessage(),
    { switchChainAsync } = useSwitchChain(),
    { writeContractAsync } = useWriteContract();
  const session = useSession(),
    refresh = usePlatformRefresh(),
    notice = useNotice();
  const [busy, setBusy] = useState(false);
  const phase = useSyncExternalStore(
    subscribeLogin,
    () => loginPhase,
    () => "idle",
  );
  const attempt = useRef<AbortController | null>(null);
  const autoLoginAttempted = useRef(false);
  useEffect(() => () => attempt.current?.abort(), []);
  useEffect(() => {
    if (!adapter) return;
    return watchConnection(adapter.wagmiConfig, {
      onChange(current, previous) {
        if (
          previous.address &&
          previous.address !== current.address &&
          session.data?.user
        ) {
          void clearSession(refresh).catch((error) =>
            notice(
              error instanceof Error ? error.message : "账号退出未完成，请重试",
            ),
          );
        }
      },
    });
  }, [session.data?.user, refresh, notice]);
  async function login() {
    if (!adapter || !appKit || loginPhase !== "idle") return;
    const config = adapter.wagmiConfig;
    const modal = appKit;
    const controller = new AbortController();
    attempt.current = controller;
    try {
      await loginWithWallet(
        {
          account: () => {
            const current = getConnection(config);
            return current.status === "connected"
              ? { address: current.address, chainId: current.chainId }
              : undefined;
          },
          subscribeAccount: (listener) =>
            watchConnection(config, { onChange: listener }),
          subscribeModal: (listener) =>
            modal.subscribeState((state) => listener(state.open)),
          open: () => modal.open({ view: "Connect" }),
          close: () => modal.close(),
          beforeLogin: async () => {
            await logoutTask;
          },
          challenge: () => api<LoginChallenge>("auth/challenge", "POST"),
          sign: (account, message) =>
            signMessageAsync({ account: account.address, message }),
          verify: (payload) => api("auth/verify", "POST", payload),
          logout: () => clearSession(refresh),
          refresh,
        },
        controller.signal,
        setLoginPhase,
      );
      notice("已安全登录钱包账号");
    } catch (e) {
      if (!controller.signal.aborted)
        notice(e instanceof Error ? e.message : "登录未完成，请重试");
    } finally {
      attempt.current = null;
      setLoginPhase("idle");
    }
  }
  useEffect(() => {
    if (!autoLogin || autoLoginAttempted.current || session.data?.user) return;
    // Cancel abandoned mounts before opening the wallet or consuming the attempt.
    const start = window.setTimeout(() => {
      autoLoginAttempted.current = true;
      void login();
    }, 0);
    return () => window.clearTimeout(start);
  }, [autoLogin, session.data?.user]);
  async function pay() {
    if (!order || !address) return;
    if (address.toLowerCase() !== order.wallet.toLowerCase()) {
      notice("请切换到创建订单的钱包");
      return;
    }
    setBusy(true);
    try {
      if (chainId !== order.payment.chainId)
        await switchChainAsync({ chainId: order.payment.chainId });
      const hash = await writeContractAsync({
        chainId: order.payment.chainId,
        abi: erc20Abi,
        address: order.payment.token as Address,
        functionName: "transfer",
        args: [
          order.payment.recipient as Address,
          parseUnits(order.payment.amount, order.payment.decimals),
        ],
      });
      onPaid?.(hash);
      notice("交易已提交，等待服务端核验到账");
    } catch (e) {
      notice(e instanceof Error ? e.message : "付款未完成");
    } finally {
      setBusy(false);
    }
  }
  const logged =
    session.data?.user && address?.toLowerCase() === session.data.user.wallet;
  if (compact && session.data?.user) return null;
  return (
    <div
      className={`wallet-controls${compact ? " wallet-controls-compact" : ""}`}
    >
      {address && (logged || !compact) && (
        <div className="workspace-wallet-web3">
          <AppKitAccountButton balance="hide" />
        </div>
      )}
      {!logged && (
        <Button
          variant="primary"
          size={compact ? "sm" : "lg"}
          className="wallet-login-button"
          isPending={phase !== "idle"}
          isDisabled={busy || session.isPending}
          onPress={login}
        >
          {phase !== "idle" ? (
            <Spinner size="sm" color="current" />
          ) : (
            <Wallet size={17} />
          )}
          <span aria-live="polite">
            {phase === "connecting"
              ? "等待连接钱包…"
              : phase === "signing"
                ? "等待钱包签名…"
                : phase === "verifying"
                  ? "正在登录…"
                  : address
                    ? "登录墨格"
                    : "连接钱包并登录"}
          </span>
        </Button>
      )}
      {order && logged && (
        <Button
          className="primary-btn"
          isDisabled={
            busy ||
            order.status !== "pending" ||
            !!order.txHash ||
            !!order.submittedHash
          }
          onPress={pay}
        >
          支付 {order.payment.amount} {order.payment.symbol}
        </Button>
      )}
    </div>
  );
}
export default function WalletRuntime(props: {
  order?: PayOrder;
  onPaid?: (hash: string) => void;
  compact?: boolean;
  autoLogin?: boolean;
}) {
  if (!adapter) return null;
  return (
    <WagmiProvider config={adapter.wagmiConfig}>
      <Controls {...props} />
    </WagmiProvider>
  );
}

export async function openWalletAccount() {
  if (!appKit) throw new Error("钱包服务尚未配置");
  await appKit.open();
}
