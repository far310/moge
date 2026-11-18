"use client";

import dynamic from "next/dynamic";
import { cn } from "cn";

const WalletAvatarElement = dynamic(
  () =>
    import("@/components/web-components/wallet-avatar-react").then(
      (mod) => mod.WalletAvatarElement,
    ),
  { ssr: false },
);

/** 显示钱包生成头像；seed 决定图案，size 设置像素尺寸，className 扩展外观。 */
export function WalletAvatar({
  seed,
  size = 32,
  className,
}: {
  seed: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 overflow-hidden rounded-full align-middle",
        className,
      )}
      role="img"
      aria-label="钱包生成头像"
      style={{
        width: size,
        height: size,
        background: "var(--wallet-avatar-background, #f3f1fa)",
      }}
    >
      <WalletAvatarElement seed={seed} aria-hidden="true" />
    </span>
  );
}
