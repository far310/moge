"use client";

import { createElement, useSyncExternalStore } from "react";
import { useAppKitNetwork } from "@reown/appkit/react";
import {
  AssetController,
  AssetUtil,
  ChainController,
} from "@reown/appkit-controllers";
import "@reown/appkit-ui/wui-avatar";
import { Wallet } from "lucide-react";
import styles from "./wallet-identity.module.scss";

const subscribeProfile = (listener: () => void) =>
  ChainController.subscribeChainProp("accountState", listener, "eip155");
const subscribeNetworkImages = (listener: () => void) =>
  AssetController.subscribeNetworkImages(listener);

export default function WalletIdentity({ wallet }: { wallet: string }) {
  const { caipNetwork } = useAppKitNetwork();
  const profileImage = useSyncExternalStore(
    subscribeProfile,
    () => ChainController.getAccountData("eip155")?.profileImage ?? undefined,
    () => undefined,
  );
  const networkImage = useSyncExternalStore(
    subscribeNetworkImages,
    () => AssetUtil.getNetworkImage(caipNetwork),
    () => undefined,
  );
  return (
    <>
      <span
        className={styles.avatar}
        role="img"
        aria-label="钱包头像"
      >
        {createElement("wui-avatar", {
          address: wallet,
          imageSrc: profileImage,
          size: "md",
          alt: "钱包头像",
        })}
        {caipNetwork && (
          <span
            className={styles.chainIcon}
            title={caipNetwork.name}
          >
            {networkImage ? (
              <img src={networkImage} alt="" />
            ) : (
              <Wallet size={9} />
            )}
          </span>
        )}
      </span>
      <span className={styles.copy}>
        <span className={styles.address} title={wallet}>
          {wallet.slice(0, 6)}…{wallet.slice(-4)}
        </span>
        <span className={styles.network}>
          {caipNetwork?.name || "钱包账号"}
        </span>
      </span>
    </>
  );
}
