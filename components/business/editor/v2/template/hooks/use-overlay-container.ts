"use client";

import { createContext } from "react";

/** 编辑器浮层的挂载容器，使浮层继承该编辑器的主题色与深浅模式。 */
export const OverlayContainerContext = createContext<HTMLElement | null>(null);
