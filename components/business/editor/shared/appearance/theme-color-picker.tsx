"use client";
import { useMemo } from "react";
import { Button, ColorArea, ColorField, ColorPicker, ColorSlider, ColorSwatch, ColorSwatchPicker, parseColor, Tooltip, type Color } from "@heroui/react";
import { ChevronDown, PaintBucket, Shuffle } from "lucide-react";
import { defaultAppearance } from "@/features/resume/model/model";

const themeColors = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#f43f5e",
] as const;

/** 以工具栏按钮或完整字段展示同一主题色选择器，并输出十六进制颜色。 */
export function ThemeColorPicker({
  value,
  onChange,
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
}) {
  const color = useMemo(() => {
    try {
      return parseColor(value);
    } catch {
      return parseColor(defaultAppearance.color);
    }
  }, [value]);

  function handleChange(next: Color) {
    onChange(next.toString("hex").toLowerCase());
  }

  function shuffleColor() {
    const hue = Math.floor(Math.random() * 360);
    const saturation = 50 + Math.floor(Math.random() * 50);
    const lightness = 40 + Math.floor(Math.random() * 30);
    handleChange(parseColor(`hsl(${hue}, ${saturation}%, ${lightness}%)`));
  }

  return (
    <ColorPicker value={color} onChange={handleChange}>
      {compact ? (
        <Tooltip delay={450} closeDelay={80}>
          <Tooltip.Trigger<"button">
            render={(triggerProps) => (
              <ColorPicker.Trigger
                {...(triggerProps as React.ComponentProps<
                  typeof ColorPicker.Trigger
                >)}
                className="preview-theme-trigger"
                aria-label="主题色快捷设置"
              >
                <span
                  className="preview-theme-swatch"
                  style={{ backgroundColor: value }}
                  aria-hidden="true"
                >
                  <PaintBucket size={14} strokeWidth={2.2} />
                </span>
              </ColorPicker.Trigger>
            )}
          />
          <Tooltip.Content className="studio-tooltip">主题色</Tooltip.Content>
        </Tooltip>
      ) : (
        <ColorPicker.Trigger
          className="studio-theme-trigger"
          aria-label="编辑主题颜色"
        >
          <ColorSwatch size="md" />
          <span>编辑主题颜色</span>
          <ChevronDown size={13} />
        </ColorPicker.Trigger>
      )}
      <ColorPicker.Popover
        placement="bottom start"
        className="studio-theme-popover"
      >
        <ColorSwatchPicker
          aria-label="主题颜色预设"
          className="studio-theme-presets"
          size="xs"
          variant="square"
        >
          {themeColors.map((preset) => (
            <ColorSwatchPicker.Item
              key={preset}
              color={preset}
              aria-label={`使用颜色 ${preset}`}
            >
              <ColorSwatchPicker.Swatch />
            </ColorSwatchPicker.Item>
          ))}
        </ColorSwatchPicker>
        <ColorArea
          aria-label="主题颜色区域"
          className="studio-theme-area"
          colorSpace="hsb"
          xChannel="saturation"
          yChannel="brightness"
        >
          <ColorArea.Thumb />
        </ColorArea>
        <div className="studio-theme-controls">
          <ColorSlider
            aria-label="主题色相"
            channel="hue"
            className="studio-theme-slider"
            colorSpace="hsb"
          >
            <ColorSlider.Track>
              <ColorSlider.Thumb />
            </ColorSlider.Track>
          </ColorSlider>
          <Button
            isIconOnly
            aria-label="随机生成主题色"
            className="studio-theme-shuffle"
            size="sm"
            variant="tertiary"
            onPress={shuffleColor}
          >
            <Shuffle size={16} />
          </Button>
        </div>
        <ColorField aria-label="主题颜色值" className="studio-theme-field">
          <ColorField.Group variant="secondary">
            <ColorField.Prefix>
              <ColorSwatch size="xs" />
            </ColorField.Prefix>
            <ColorField.Input />
          </ColorField.Group>
        </ColorField>
      </ColorPicker.Popover>
    </ColorPicker>
  );
}
