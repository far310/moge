"use client";

import { cn } from "cn";
import type { ReactNode } from "react";
import { Label, ListBox, Select } from "@heroui/react";

/** 为选择器提供统一的文本选项，可选图标会同时显示在选项和选中值中。 */
export function SelectField({
  label,
  value,
  options,
  onChange,
  className = "",
  disabled = false,
  showLabel = false,
  prefix,
  renderOptionIcon,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
  showLabel?: boolean;
  prefix?: ReactNode;
  renderOptionIcon?: (id: string) => ReactNode;
}) {
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={(key) => key !== null && onChange(String(key))}
      isDisabled={disabled}
      className={cn("adm-select", className)}
    >
      {showLabel && <Label>{label}</Label>}
      <Select.Trigger>
        {prefix && <span aria-hidden="true">{prefix}</span>}
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover className="adm-popover">
        <ListBox aria-label={label}>
          {options.map(([id, text]) => (
            <ListBox.Item id={id} key={id} textValue={text}>
              {renderOptionIcon ? (
                <span className="inline-flex items-center gap-2 align-middle">
                  <span aria-hidden="true" className="shrink-0">
                    {renderOptionIcon(id)}
                  </span>
                  {text}
                </span>
              ) : (
                text
              )}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
