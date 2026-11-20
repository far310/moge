"use client";

import { useState, type ReactNode } from "react";
import { cn } from "cn";
import { OverlayContainerContext } from "./hooks/use-overlay-container";
import { Spacer } from "./tiptap-ui-primitive/spacer";
import { Toolbar, ToolbarGroup, ToolbarSeparator } from "./tiptap-ui-primitive/toolbar";
import "./simple-editor.scss";

/** 可视化与 Markdown 共用的工具栏骨架，各模式提供对应的编辑命令。 */
export function SimpleToolbar({ label, history, blocks, marks, menus, utilities, end, overlay, dark }: {
  label: string;
  history: ReactNode;
  blocks: ReactNode;
  marks: ReactNode;
  menus: ReactNode;
  utilities?: ReactNode;
  end?: ReactNode;
  /** 挂在粘性工具栏下方的浮层，与可横向滚动的按钮区域分开。 */
  overlay?: ReactNode;
  dark?: boolean;
}) {
  const [overlayContainer, setOverlayContainer] = useState<HTMLDivElement | null>(null);
  return (
    <OverlayContainerContext.Provider value={overlayContainer}>
      {/* 浮层挂在可滚动按钮区外，模式切换固定在右侧。 */}
      <div ref={setOverlayContainer} className={cn("editor-toolbar editor-toolbar-simple simple-editor-toolbar-row", { dark })} data-tiptap-template="simple">
        <Toolbar aria-label={label}>
          <ToolbarGroup>{history}</ToolbarGroup>
          <ToolbarSeparator />
          <ToolbarGroup>{blocks}</ToolbarGroup>
          <ToolbarSeparator />
          <ToolbarGroup>{marks}</ToolbarGroup>
          <ToolbarSeparator />
          <ToolbarGroup>{menus}</ToolbarGroup>
          <Spacer />
          {utilities && <ToolbarGroup>{utilities}</ToolbarGroup>}
        </Toolbar>
        {end}
        {/* 外层负责定位，避免 Card 的相对定位样式让搜索面板占用工具栏高度。 */}
        {overlay && <div className="simple-editor-toolbar-overlay">{overlay}</div>}
      </div>
    </OverlayContainerContext.Provider>
  );
}
