"use client";

import type { ReactNode } from "react";
import {
  Button,
  Label,
  ListBox,
  Select,
  Slider,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from "@heroui/react";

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
  options: { id: T; label: string; icon?: ReactNode; iconOnly?: boolean }[];
  className?: string;
}) {
  return (
    <ToggleButtonGroup
      className={`studio-segments ${className}`}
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
        >
          {option.icon}
          {!option.iconOnly && option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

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

export function SettingSlider({
  label,
  value,
  min,
  max,
  step,
  unit = "",
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <Slider
      className="studio-slider"
      value={value}
      minValue={min}
      maxValue={max}
      step={step}
      isDisabled={disabled}
      onChange={(next) => onChange(Array.isArray(next) ? next[0] : next)}
    >
      <Label>{label}</Label>
      <Slider.Output>
        {({ state }) => `${Number(state.values[0].toFixed(2))}${unit}`}
      </Slider.Output>
      <Slider.Track>
        <Slider.Fill />
        <Slider.Thumb />
      </Slider.Track>
    </Slider>
  );
}
