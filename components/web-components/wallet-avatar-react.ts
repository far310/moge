"use client";

import * as React from "react";
import { createComponent } from "@lit/react";
import { MogeWalletAvatar } from "./wallet-avatar";

/** 将钱包头像原生组件桥接到 React，负责传递响应式属性。 */
export const WalletAvatarElement = createComponent({
  react: React,
  tagName: "moge-wallet-avatar",
  elementClass: MogeWalletAvatar,
});
