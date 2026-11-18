"use client";

import { cn } from "cn";
import type { ReactNode } from "react";
import { Label, ListBox, Select } from "@heroui/react";

export function SelectField({
  label,
  value,
  options,
  onChange,
  className = "",
  disabled = false,
  showLabel = false,
  prefix,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
  showLabel?: boolean;
  prefix?: ReactNode;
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
              {text}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
