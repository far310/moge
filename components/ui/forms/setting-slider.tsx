"use client";
import { Label, Slider } from "@heroui/react";

/** 渲染带标签和值输出的数值滑块。 */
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
