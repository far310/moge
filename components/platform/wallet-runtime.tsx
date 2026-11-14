"use client";
import { createAppKit, useAppKit } from "@reown/appkit/react";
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
import { createSiweMessage } from "viem/siwe";
import { erc20Abi, parseUnits, type Address } from "viem";
import { Button } from "@heroui/react";
import { useEffect, useRef, useState } from "react";
import { api, useSession, usePlatformRefresh } from "@/lib/platform-client";
import { useNotice } from "../providers";
import type { PayOrder } from "./wallet";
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
if (adapter)
  createAppKit({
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
  });
function Controls({
  order,
  onPaid,
}: {
  order?: PayOrder;
  onPaid?: (hash: string) => void;
}) {
  const { open } = useAppKit(),
    { address, chainId } = useAccount(),
    { signMessageAsync } = useSignMessage(),
    { switchChainAsync } = useSwitchChain(),
    { writeContractAsync } = useWriteContract();
  const session = useSession(),
    refresh = usePlatformRefresh(),
    notice = useNotice();
  const [busy, setBusy] = useState(false);
  const previous = useRef(address);
  useEffect(() => {
    if (
      previous.current &&
      previous.current !== address &&
      session.data?.user
    ) {
      void api("auth/logout", "POST").then(refresh);
    }
    previous.current = address;
  }, [address, session.data?.user, refresh]);
  async function login() {
    if (!address) {
      await open();
      return;
    }
    setBusy(true);
    try {
      const c = await api<{
        id: string;
        nonce: string;
        domain: string;
        uri: string;
        issuedAt: string;
        expirationTime: string;
      }>("auth/challenge", "POST");
      const message = createSiweMessage({
        address,
        chainId: chainId || 8453,
        domain: c.domain,
        uri: c.uri,
        version: "1",
        nonce: c.nonce,
        statement: "登录墨格。此签名不会发起交易或收取费用。",
        issuedAt: new Date(c.issuedAt),
        expirationTime: new Date(c.expirationTime),
      });
      const signature = await signMessageAsync({ message });
      await api("auth/verify", "POST", { id: c.id, message, signature });
      await refresh();
      notice("已安全登录钱包账号");
    } catch (e) {
      notice(e instanceof Error ? e.message : "签名未完成");
    } finally {
      setBusy(false);
    }
  }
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
  return (
    <div className="wallet-controls">
      <Button variant="outline" onPress={() => open()}>
        {address ? address.slice(0, 6) + "…" + address.slice(-4) : "连接钱包"}
      </Button>
      {!logged && address && (
        <Button className="primary-btn" isPending={busy} onPress={login}>
          签名登录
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
}) {
  if (!adapter) return null;
  return (
    <WagmiProvider config={adapter.wagmiConfig}>
      <Controls {...props} />
    </WagmiProvider>
  );
}
