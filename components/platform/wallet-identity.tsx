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
        className="workspace-account-avatar"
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
            className="workspace-account-chain-icon"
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
      <span className="workspace-account-copy">
        <span className="workspace-account-address" title={wallet}>
          {wallet.slice(0, 6)}…{wallet.slice(-4)}
        </span>
        <span className="workspace-account-network">
          {caipNetwork?.name || "钱包账号"}
        </span>
      </span>
    </>
  );
}
