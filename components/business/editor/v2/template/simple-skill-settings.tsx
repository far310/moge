"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button as HeroButton, ColorSwatchPicker, parseColor } from "@heroui/react";
import { normalizeResumeTextColor, resumeTextColors } from "@/features/resume/markdown/text-colors";
import { skillProgressSizes, type SkillProgress } from "@/features/resume/markdown/skill-progress";
import { CustomColorPanel } from "@/components/business/editor/shared/appearance/custom-color-controls";
import { SettingSlider } from "@/components/ui/forms/setting-slider";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import { Button } from "./tiptap-ui-primitive/button";
import { ContextToolPosition } from "./simple-context-tools";

/** 三档尺寸直接写入已有宽高字段，手动值继续使用原来的单位。 */
const dimensions = [
  { key: "width", label: "宽度", unit: "%", values: [50, 75, 100] },
  { key: "height", label: "粗细", unit: "px", values: [3, 6, 10] },
] as const;
const sizeOptions = [{ id: "0", label: "小" }, { id: "1", label: "中" }, { id: "2", label: "大" }];

/** 名称对齐独立于技能条所在布局的左右对齐。 */
const labelAlignmentOptions: { id: NonNullable<SkillProgress["labelAlign"]>; label: string }[] = [
  { id: "left", label: "左对齐" },
  { id: "center", label: "居中" },
  { id: "right", label: "右对齐" },
];

const settingsTitles = { all: "进度条设置", size: "条形尺寸", color: "条形颜色" };

/** 六点菜单展示完整设置，轨道工具条直接打开尺寸或颜色。 */
export type SkillSettingsSection = keyof typeof settingsTitles;

/** 在浮层中调整名称对齐与条形尺寸，并复用高亮的自定义取色面板。 */
export function SimpleSkillSettings({ skill, anchor, surface, section, onChange, onClose }: {
  skill: SkillProgress;
  anchor: HTMLElement;
  surface: HTMLElement;
  section: SkillSettingsSection;
  onChange: <K extends keyof SkillProgress>(key: K, value: SkillProgress[K]) => void;
  onClose: () => void;
}) {
  const [precise, setPrecise] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customColor, setCustomColor] = useState(() => parseColor(skill.fillColor ?? "#3366cc"));
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = useEffectEvent((restoreFocus: boolean) => {
    const focused = panel.current?.ownerDocument.activeElement;
    if (focused instanceof HTMLElement && panel.current?.contains(focused)) focused.blur();
    onClose();
    if (restoreFocus) anchor.focus({ preventScroll: true });
  });

  useEffect(() => {
    const document = anchor.ownerDocument;
    panel.current?.focus({ preventScroll: true });

    /** 按下外部时提交正在编辑的值并收起，不抢走被点击控件的焦点。 */
    function onOutside(event: PointerEvent) {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !anchor.contains(event.target)) dismiss(false);
    }

    /** Esc 返回六点入口，以便继续使用该块的其他操作。 */
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      dismiss(true);
    }

    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("keydown", onEscape);
    };
  }, [anchor]);

  const title = settingsTitles[section];
  return (
    <ContextToolPosition surface={surface} reference={anchor} placement={section === "all" ? "right-start" : "bottom-end"}>
      <div ref={panel} role="dialog" aria-label={title} tabIndex={-1}
        className="skill-progress-block-settings" data-section={section}>
        {section === "all" && <h2 className="skill-progress-settings-title">{title}</h2>}
        {section === "all" && !customOpen && (
          <section className="skill-progress-settings-section">
            <h2 className="skill-progress-settings-title">名称对齐</h2>
            <StudioSegments label="名称对齐" options={labelAlignmentOptions}
              value={skill.labelAlign ?? "left"} onChange={(value) => onChange("labelAlign", value)} />
          </section>
        )}
        {section !== "color" && !customOpen && (
          <div className="skill-progress-settings-section" data-divider={section === "all" || undefined}>
            <div className="simple-color-section-header">
              <h2 className="skill-progress-settings-title">条形尺寸</h2>
              <Button type="button" variant="ghost" size="small"
                className="simple-color-custom-trigger skill-progress-mode-button" onClick={() => setPrecise(!precise)}>
                {precise ? "返回预设" : "精确尺寸"}
              </Button>
            </div>
            {precise ? (
              <div className="skill-progress-precise-fields">
                {dimensions.map(({ key, label, unit }) => {
                  const { min, max, defaultValue } = skillProgressSizes[key];
                  return <SettingSlider key={key} label={label} unit={unit} step={1}
                    value={skill[key] ?? defaultValue} min={min} max={max} onChange={(value) => onChange(key, value)} />;
                })}
              </div>
            ) : dimensions.map(({ key, label, unit, values }) => {
              const value = skill[key] ?? skillProgressSizes[key].defaultValue;
              const index = values.findIndex((preset) => preset === value);
              return (
                <div className="skill-progress-preset-row" key={key}>
                  <span>{label}</span>
                  <StudioSegments className="skill-progress-presets" label={label} options={sizeOptions}
                    value={String(index)} onChange={(id) => onChange(key, values[Number(id)])} />
                  <span className="skill-progress-current-size">{value}{unit}</span>
                </div>
              );
            })}
          </div>
        )}
        {section !== "size" && (
          <section className="skill-progress-settings-section" data-divider={section === "all" && !customOpen || undefined}>
            <div className="simple-color-section-header">
              <h2 className="simple-color-section-title">条形颜色</h2>
              <Button type="button" variant="ghost" size="small"
                className="simple-color-custom-trigger skill-progress-mode-button"
                aria-label={customOpen ? "返回条形颜色色板" : "自定义颜色"}
                onClick={() => {
                  // 色板和取色器在同一位置互换，返回色板会丢弃尚未应用的草稿。
                  if (!customOpen) setCustomColor(parseColor(skill.fillColor ?? "#4388d1"));
                  setCustomOpen(!customOpen);
                }}>
                {customOpen ? "返回色板" : "自定义"}
              </Button>
            </div>
            {customOpen ? (
              <CustomColorPanel color={customColor} onChange={setCustomColor} onApply={(color) => {
                onChange("fillColor", color);
                setCustomOpen(false);
              }} />
            ) : (
              <>
                {/* 透明值表示没有匹配的预设，让重置后的色板继续受控。 */}
                <ColorSwatchPicker aria-label="条形颜色预设" className="skill-progress-swatches"
                  size="xs" variant="square" value={skill.fillColor ?? "#00000000"}
                  onChange={(color) => onChange("fillColor", normalizeResumeTextColor(color.toString("hex")) ?? undefined)}>
                  {resumeTextColors.map((color) => (
                    <ColorSwatchPicker.Item key={color.key} color={color.text} aria-label={color.label}>
                      <ColorSwatchPicker.Swatch />
                      <ColorSwatchPicker.Indicator />
                    </ColorSwatchPicker.Item>
                  ))}
                </ColorSwatchPicker>
                <HeroButton variant="ghost" size="sm" className="skill-progress-color-reset"
                  isDisabled={!skill.fillColor} onPress={() => onChange("fillColor", undefined)}>跟随主题</HeroButton>
              </>
            )}
          </section>
        )}
      </div>
    </ContextToolPosition>
  );
}
