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
import { ArrowRight, Fingerprint, Wallet } from "lucide-react";
import { cn } from "cn";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import WalletIdentity from "./wallet-identity";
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

/** 钱包运行时参数。appearance 只控制后台登录的展示。 */
type WalletRuntimeProps = {
  order?: PayOrder;
  onPaid?: (hash: string) => void;
  compact?: boolean;
  autoLogin?: boolean;
  appearance?: "admin-login";
};

/** 使用同一套钱包连接、签名与支付流程，按入口选择对应的界面。 */
function Controls({
  order,
  onPaid,
  compact,
  autoLogin,
  appearance,
}: WalletRuntimeProps) {
  const adminLogin = appearance === "admin-login";
  const { address, chainId } = useAccount(),
    { signMessageAsync } = useSignMessage(),
    { switchChainAsync } = useSwitchChain(),
    { writeContractAsync } = useWriteContract();
  const session = useSession(),
    refresh = usePlatformRefresh(),
    notice = useNotice();
  const [busy, setBusy] = useState(false);
  const phase = useSyncExternalStore<WalletLoginPhase>(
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
  // 等待签名时保留当前钱包信息，并暂停钱包管理入口以免误切账号。
  const pending = phase !== "idle";
  const connectedLabel = adminLogin ? "签名并登录" : "登录墨格";
  const loginLabels = {
    idle: address ? connectedLabel : "连接钱包并登录",
    connecting: "等待连接钱包…",
    signing: "等待钱包签名…",
    verifying: "正在登录…",
  };
  return (
    <div
      className={cn(
        adminLogin ? "grid w-full gap-3" : "wallet-controls",
        { "wallet-controls-compact": compact },
      )}
    >
      {/* 后台独立呈现已连接地址和管理动作，签名仍由下方主操作发起。 */}
      {address && adminLogin && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--adm-line) bg-(--adm-tint) p-2.5">
          <div className="flex min-w-0 flex-1 basis-36 items-center gap-2.5">
            <WalletIdentity wallet={address} />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="ml-auto min-h-11 shrink-0 rounded-lg bg-surface px-3"
            isDisabled={pending}
            onPress={() =>
              void openWalletAccount("Account").catch(() =>
                notice("暂时无法打开钱包管理，请重试"),
              )
            }
          >
            管理钱包
          </Button>
        </div>
      )}
      {address && !adminLogin && (logged || !compact) && (
        <div className="workspace-wallet-web3">
          <AppKitAccountButton balance="hide" />
        </div>
      )}
      {!logged && (
        <Button
          variant="primary"
          size={compact ? "sm" : "lg"}
          fullWidth={adminLogin}
          className={
            adminLogin
              ? "min-h-12 justify-start gap-2.5 rounded-[10px] px-3.5 text-sm font-semibold"
              : "wallet-login-button"
          }
          isPending={pending}
          isDisabled={busy || session.isPending}
          onPress={login}
        >
          {pending ? (
            <Spinner size="sm" color="current" />
          ) : adminLogin && address ? (
            <Fingerprint size={18} aria-hidden="true" />
          ) : (
            <Wallet size={17} aria-hidden="true" />
          )}
          <span aria-live="polite">{loginLabels[phase]}</span>
          {adminLogin && !pending && (
            <ArrowRight className="ml-auto" size={17} aria-hidden="true" />
          )}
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
/** 在浏览器提供钱包上下文，未配置钱包服务时不挂载控件。 */
export default function WalletRuntime(props: WalletRuntimeProps) {
  if (!adapter) return null;
  return (
    <WagmiProvider config={adapter.wagmiConfig}>
      <Controls {...props} />
    </WagmiProvider>
  );
}

/** 打开钱包弹窗，可指定已连接账号的管理视图，默认由 AppKit 判断视图。 */
export async function openWalletAccount(view?: "Account") {
  if (!appKit) throw new Error("钱包服务尚未配置");
  await appKit.open(view ? { view } : undefined);
}
