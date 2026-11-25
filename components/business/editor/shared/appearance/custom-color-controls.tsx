"use client";

import { Button, ColorArea, ColorField, ColorPicker, ColorSlider, ColorSwatch, type Color } from "@heroui/react";
import { normalizeResumeTextColor } from "@/features/resume/markdown/text-colors";

/** 高亮与条形使用同一个取色界面，确认后才提交校验过的颜色。 */
export function CustomColorPanel({ color, onChange, onApply }: {
  color: Color;
  onChange: (color: Color) => void;
  onApply: (color: string) => void;
}) {
  return (
    <div className="simple-color-custom-picker">
      <ColorPicker value={color} onChange={onChange}>
        <ColorArea aria-label="颜色区域" colorSpace="hsb" xChannel="saturation" yChannel="brightness"
          className="studio-theme-area">
          <ColorArea.Thumb />
        </ColorArea>
        <ColorSlider aria-label="色相" channel="hue" colorSpace="hsb" className="studio-theme-slider">
          <ColorSlider.Track><ColorSlider.Thumb /></ColorSlider.Track>
        </ColorSlider>
        <ColorField aria-label="十六进制色值" className="studio-theme-field">
          <ColorField.Group variant="secondary">
            <ColorField.Prefix><ColorSwatch size="xs" /></ColorField.Prefix>
            <ColorField.Input />
          </ColorField.Group>
        </ColorField>
      </ColorPicker>
      <Button className="simple-color-apply" size="sm" variant="primary" onPress={() => {
        const value = normalizeResumeTextColor(color.toString("hex"));
        if (value) onApply(value);
      }}>应用</Button>
    </div>
  );
}
