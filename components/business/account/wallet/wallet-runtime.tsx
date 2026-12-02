"use client";
import { createAppKit } from "@reown/appkit/react";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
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
import accountStyles from "./wallet-account.module.scss";
import { api } from "@/lib/http/platform-client";
import {
  useSession,
  usePlatformRefresh,
} from "@/features/account/session/queries";
import {
  loginWithWallet,
  type LoginChallenge,
  type WalletLoginPhase,
} from "@/features/account/wallet/wallet-login";
import { useNotice } from "@/components/common/feedback/notice-provider";
import type { PayOrder } from "@/types/business/account/order";
import { paymentChains } from "@/config/payment-chains";
import { rememberWalletNetwork } from "@/features/account/wallet/last-network";
const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || "";
/** AppKit 接收可变的非空元组，与后台收款支持的网络保持一致。 */
const networks: [...typeof paymentChains] = [...paymentChains];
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

/** 钱包运行时参数。preferredChainId 是后台收款链，付款入口优先使用订单快照。 */
type WalletRuntimeProps = {
  order?: PayOrder;
  preferredChainId?: number;
  onPaid?: (hash: string) => void;
  compact?: boolean;
  autoLogin?: boolean;
  showIdentity?: boolean;
  paymentPending?: boolean;
  appearance?: "admin-login";
};

/** 使用同一套钱包连接、签名与支付流程，按入口选择对应的界面。 */
function Controls({
  order,
  preferredChainId,
  onPaid,
  compact,
  autoLogin,
  showIdentity = true,
  paymentPending = false,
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
  const activePayment = useRef(false);
  const sentOrder = useRef<string | null>(null);
  useEffect(() => {
    if (address && chainId) rememberWalletNetwork(address, chainId);
  }, [address, chainId]);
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
            appKit.subscribeState((state) => listener(state.open)),
          open: () =>
            openWalletAccount({
              view: "Connect",
              preferredChainId,
              signal: controller.signal,
            }),
          close: () => appKit.close(),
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
  /** 用订单快照切链并发送一次付款，广播后立即停止重复提交。 */
  async function pay() {
    if (
      !adapter ||
      !order ||
      !address ||
      activePayment.current ||
      sentOrder.current === order.id ||
      paymentPending ||
      order.status !== "pending" ||
      order.txHash ||
      order.submittedHash
    )
      return;
    if (address.toLowerCase() !== order.wallet.toLowerCase()) {
      notice("请切换到创建订单的钱包");
      return;
    }
    activePayment.current = true;
    setBusy(true);
    try {
      if (chainId !== order.payment.chainId)
        await switchChainAsync({ chainId: order.payment.chainId });
      const current = getConnection(adapter.wagmiConfig);
      if (
        current.status !== "connected" ||
        current.address.toLowerCase() !== order.wallet.toLowerCase()
      ) {
        throw new Error("请在钱包中选中创建订单的地址后重试");
      }
      const hash = await writeContractAsync({
        account: current.address,
        chainId: order.payment.chainId,
        abi: erc20Abi,
        address: order.payment.token as Address,
        functionName: "transfer",
        args: [
          order.payment.recipient as Address,
          parseUnits(order.payment.amount, order.payment.decimals),
        ],
      });
      sentOrder.current = order.id;
      onPaid?.(hash);
    } catch (e) {
      notice(e instanceof Error ? e.message : "付款未完成");
    } finally {
      activePayment.current = false;
      setBusy(false);
    }
  }
  const logged =
    session.data?.user &&
    address?.toLowerCase() === session.data.user.wallet.toLowerCase();
  if (compact && session.data?.user) return null;
  if (order) {
    const submitted =
      paymentPending ||
      order.submittedHash ||
      order.txHash ||
      sentOrder.current === order.id;
    return (
      <div className="membership-wallet-actions">
        {address && (
          <div className="wallet-connected-identity">
            <WalletIdentity wallet={address} chainId={chainId} />
          </div>
        )}
        {submitted ? (
          <span role="status">交易已提交，等待到账核验</span>
        ) : !address || address.toLowerCase() !== order.wallet.toLowerCase() ? (
          <>
            <p>请使用创建订单的钱包付款。</p>
            <Button
              variant="outline"
              onPress={() =>
                void openWalletAccount({
                  view: address ? "Account" : "Connect",
                  preferredChainId: order.payment.chainId,
                }).catch(() => notice("暂时无法打开钱包，请重试"))
              }
            >
              {address ? "切换付款钱包" : "连接付款钱包"}
            </Button>
          </>
        ) : (
          <Button
            isPending={busy}
            isDisabled={order.status !== "pending"}
            onPress={pay}
          >
            {busy
              ? "请在钱包中确认…"
              : `支付 ${order.payment.amount} ${order.payment.symbol}`}
          </Button>
        )}
      </div>
    );
  }
  // 等待签名时保留当前钱包信息，并暂停钱包管理入口以免误切账号。
  const pending = phase !== "idle";
  const connectedLabel = "签名并登录";
  const loginLabels = {
    idle: address ? connectedLabel : "连接钱包并登录",
    connecting: "等待连接钱包…",
    signing: "等待钱包签名…",
    verifying: "正在登录…",
  };
  return (
    <div
      className={cn(adminLogin ? "grid w-full gap-3" : "wallet-controls", {
        "wallet-controls-compact": compact,
      })}
    >
      {/* 后台独立呈现已连接地址和管理动作，签名仍由下方主操作发起。 */}
      {address && adminLogin && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--adm-line) bg-(--adm-tint) p-2.5">
          <div className="flex min-w-0 flex-1 basis-36 items-center gap-2.5">
            <WalletIdentity wallet={address} chainId={chainId} />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="ml-auto min-h-11 shrink-0 rounded-lg bg-surface px-3"
            isDisabled={pending}
            onPress={() =>
              void openWalletAccount({ view: "Account" }).catch(() =>
                notice("暂时无法打开钱包管理，请重试"),
              )
            }
          >
            管理钱包
          </Button>
        </div>
      )}
      {address && showIdentity && !adminLogin && !compact && (
        <div className="wallet-connected-identity">
          <WalletIdentity wallet={address} chainId={chainId} />
        </div>
      )}
      {!logged && pending && !adminLogin ? (
        <div className={accountStyles.status} role="status">
          <Spinner size="sm" color="current" aria-hidden="true" />
          <span>{loginLabels[phase]}</span>
        </div>
      ) : (
        !logged && (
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
        )
      )}
      {!logged && !adminLogin && !compact && phase === "signing" && (
        <p className="wallet-signing-note">
          请在钱包中确认登录签名。这一步无需付款。
        </p>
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

/** 打开钱包弹窗。新连接优先使用指定网络，已连接的钱包保留实际网络。 */
export async function openWalletAccount({
  view,
  preferredChainId,
  signal,
}: {
  view?: "Account" | "Connect";
  preferredChainId?: number;
  signal?: AbortSignal;
} = {}) {
  if (!appKit || !adapter) throw new Error("钱包服务尚未配置");
  const network = networks.find(({ id }) => id === preferredChainId);
  if (view !== "Account" && network) {
    await appKit.ready();
    signal?.throwIfAborted();
    // 等待连接恢复后再预选网络，避免向已经连接的钱包发起切链请求。
    if (
      getConnection(adapter.wagmiConfig).status === "disconnected" &&
      !appKit.getIsConnectedState() &&
      Number(appKit.getChainId()) !== network.id
    ) {
      await appKit.switchNetwork(network);
    }
  }
  signal?.throwIfAborted();
  await appKit.open(view ? { view } : undefined);
}
