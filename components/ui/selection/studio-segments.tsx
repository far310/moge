"use client";
import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { cn } from "cn";
import type { ReactNode } from "react";

/** 提供必须保留一项选择的分段控件，调用方可禁用单个选项。 */
export function StudioSegments<T extends string>({
  label,
  value,
  onChange,
  options,
  className = "",
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { id: T; label: string; icon?: ReactNode; iconOnly?: boolean; disabled?: boolean }[];
  className?: string;
}) {
  return (
    <ToggleButtonGroup
      className={cn("studio-segments", className)}
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      size="sm"
      onSelectionChange={(keys) => {
        const key = [...keys][0];
        if (key !== undefined) onChange(String(key) as T);
      }}
    >
      {options.map((option) => (
        <ToggleButton
          key={option.id}
          id={option.id}
          aria-label={option.label}
          isIconOnly={option.iconOnly}
          isDisabled={option.disabled}
        >
          {option.icon}
          {!option.iconOnly && option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
