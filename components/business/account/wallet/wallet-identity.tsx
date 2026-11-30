"use client";

import { createElement, useSyncExternalStore } from "react";
import { useAppKitNetwork, useAppKitAccount } from "@reown/appkit/react";
import { ChainController } from "@reown/appkit-controllers";
import "@reown/appkit-ui/wui-avatar";
import { Wallet } from "lucide-react";
import { paymentChains } from "@/config/payment-chains";
import {
  readWalletNetwork,
  subscribeWalletNetwork,
} from "@/features/account/wallet/last-network";
import { cn } from "cn";
import styles from "./wallet-identity.module.scss";

const chainIcons: Partial<Record<number, string>> = {
  1: "ethereum.png",
  10: "optimism.png",
  56: "bsc.png",
  137: "polygon.png",
  196: "xlayer.svg",
  8453: "base.png",
  42161: "arbitrum.png",
};

/** 监听 Reown 已连接地址的头像资料，切换钱包时不会借用另一个账号的头像。 */
const subscribeProfile = (listener: () => void) =>
  ChainController.subscribeChainProp("accountState", listener, "eip155");

/** 统一顶栏、账号概览和签名前的钱包头像。仅在地址匹配时使用实时网络。 */
export default function WalletIdentity({
  wallet,
  chainId,
  avatarOnly = false,
}: {
  wallet?: string;
  chainId?: number;
  avatarOnly?: boolean;
}) {
  const live = useAppKitAccount({ namespace: "eip155" });
  const { caipNetwork } = useAppKitNetwork();
  const address = wallet ?? (live.isConnected ? live.address : undefined);
  const matching =
    live.isConnected && live.address?.toLowerCase() === address?.toLowerCase();
  const storedChainId = useSyncExternalStore(
    subscribeWalletNetwork,
    () => readWalletNetwork(address),
    () => undefined,
  );
  const resolvedChainId =
    chainId ??
    (matching ? Number(caipNetwork?.id) || undefined : undefined) ??
    storedChainId;
  const network = paymentChains.find(({ id }) => id === resolvedChainId);
  const networkName =
    network?.name ??
    (matching && Number(caipNetwork?.id) === resolvedChainId
      ? caipNetwork?.name
      : undefined);
  const networkIcon = resolvedChainId ? chainIcons[resolvedChainId] : undefined;
  const profileImage = useSyncExternalStore(
    subscribeProfile,
    () => {
      const profile = ChainController.getAccountData("eip155");
      return address &&
        profile?.address?.toLowerCase() === address.toLowerCase()
        ? (profile.profileImage ?? undefined)
        : undefined;
    },
    () => undefined,
  );
  return (
    <>
      <span
        className={cn(styles.avatar, { [styles.large]: avatarOnly })}
        role="img"
        aria-label={address ? "钱包头像" : "钱包账号"}
      >
        {address ? (
          createElement("wui-avatar", {
            address,
            imageSrc: profileImage,
            size: avatarOnly ? "lg" : "md",
            alt: "钱包头像",
          })
        ) : (
          <Wallet size={23} aria-hidden="true" />
        )}
        {networkName && (
          <span
            className={styles.chainIcon}
            title={networkName}
            data-wallet-network={networkName}
          >
            {networkIcon ? (
              <img src={`/chains/${networkIcon}`} alt="" />
            ) : (
              <Wallet size={9} />
            )}
          </span>
        )}
      </span>
      {!avatarOnly && address && (
        <span className={styles.copy}>
          <span className={styles.address} title={address}>
            {address.slice(0, 6)}…{address.slice(-4)}
          </span>
          <span className={styles.network}>{networkName || "钱包账号"}</span>
        </span>
      )}
    </>
  );
}
