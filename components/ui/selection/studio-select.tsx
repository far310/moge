"use client";
import { Label, ListBox, Select } from "@heroui/react";

/** 提供带可访问标签的单选下拉控件。 */
export function StudioSelect({
  label,
  value,
  options,
  onChange,
  showLabel = false,
  disabled = false,
}: {
  label: string;
  value: string;
  options: { id: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
  showLabel?: boolean;
  disabled?: boolean;
}) {
  return (
    <Select
      className="studio-select"
      aria-label={showLabel ? undefined : label}
      isDisabled={disabled}
      value={value}
      onChange={(key) => key !== null && onChange(String(key))}
    >
      {showLabel && <Label>{label}</Label>}
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover className="studio-popover">
        <ListBox aria-label={label}>
          {options.map((item) => (
            <ListBox.Item
              key={item.id}
              id={item.id}
              textValue={item.label}
              isDisabled={item.disabled}
            >
              {item.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
