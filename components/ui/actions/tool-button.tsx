"use client";
import { Button, Tooltip } from "@heroui/react";
import type { ReactNode } from "react";

/** 为工具按钮提供统一状态、提示及可访问名称。 */
export function ToolButton({
  label,
  shortcut,
  children,
  onPress,
  disabled = false,
  className = "",
}: {
  label: string;
  shortcut?: string;
  children: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Tooltip delay={500} closeDelay={80}>
      <Button
        className={`studio-tool-button ${className}`}
        size="sm"
        variant="ghost"
        isIconOnly
        aria-label={label}
        isDisabled={disabled}
        onPress={onPress}
      >
        {children}
      </Button>
      <Tooltip.Content className="studio-tooltip">
        {label}
        {shortcut && <kbd>{shortcut}</kbd>}
      </Tooltip.Content>
    </Tooltip>
  );
}
