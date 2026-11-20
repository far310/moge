"use client";

import { forwardRef, useCallback, useEffect, useMemo, useState } from "react";
import {
  Button as HeroButton,
  ColorArea,
  ColorField,
  ColorPicker,
  ColorSlider,
  ColorSwatch,
  parseColor,
} from "@heroui/react";
import { ChevronDown } from "lucide-react";
import { cn } from "cn";
import { useEditorState, type Editor } from "@tiptap/react";

// --- Hooks ---
import { useTiptapEditor } from "@/components/business/editor/v2/template/hooks/use-tiptap-editor";
import {
  useColorHighlight,
  type HighlightColor,
  type UseColorHighlightConfig,
} from "@/components/business/editor/v2/template/tiptap-ui/color-highlight-button";

// --- Icons ---
import { BanIcon } from "@/components/business/editor/v2/template/tiptap-icons/ban-icon";

// --- UI Primitives ---
import type { ButtonProps } from "@/components/business/editor/v2/template/tiptap-ui-primitive/button";
import { Button } from "@/components/business/editor/v2/template/tiptap-ui-primitive/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/business/editor/v2/template/tiptap-ui-primitive/popover";
import { Card } from "@/components/business/editor/v2/template/tiptap-ui-primitive/card";
import {
  normalizeResumeTextColor,
  resumeTextColors,
} from "@/features/resume/markdown/text-colors";

/** 颜色菜单的一项选择；文字颜色与高亮颜色分别记录，方便展示最近使用。 */
export type ColorChoice = {
  kind: "text" | "highlight";
  color: string;
  label: string;
};

const recentColorsStorageKey = "moge-editor-v2-recent-colors";
const recentColorsEvent = "moge:editor-v2-recent-colors";

/** 从本地存储还原少量合法的最近颜色，过滤旧格式或无效色值。 */
function readRecentColors(): ColorChoice[] {
  if (typeof window === "undefined") return [];
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(recentColorsStorageKey) ?? "[]",
    );
    if (!Array.isArray(value)) return [];
    return value
      .flatMap((item): ColorChoice[] => {
        if (!item || (item.kind !== "text" && item.kind !== "highlight"))
          return [];
        const color = normalizeResumeTextColor(item.color);
        if (!color) return [];
        return [
          {
            kind: item.kind,
            color,
            label: typeof item.label === "string" ? item.label : color,
          },
        ];
      })
      .slice(0, 3);
  } catch {
    return [];
  }
}

/** 白色高亮保留为可选颜色，其余高亮直接复用简历统一的柔和色板。 */
const defaultHighlightColors: HighlightColor[] = [
  { label: "白色", value: "#ffffff", colorValue: "#ffffff", border: "#e5e7eb" },
  ...resumeTextColors.map(({ label, background }) => ({
    label,
    value: background,
    colorValue: background,
    border: "color-mix(in srgb, currentColor 16%, transparent)",
  })),
];

/** 高亮颜色面板所需的编辑器、色板和回调参数。 */
export interface ColorHighlightPopoverContentProps {
  /** 当前 Tiptap 编辑器；为空时只渲染不可操作状态。 */
  editor?: Editor | null;
  /** 可覆盖默认的柔和高亮色板。 */
  colors?: HighlightColor[];
  /** 使用颜色条目中的实际色值而非主题变量。 */
  useColorValue?: boolean;
  /** 当前会话最近选用的颜色。 */
  recentColors?: ColorChoice[];
  /** 应用颜色后通知外层以更新最近使用并关闭面板。 */
  onColorSelected?: (choice: ColorChoice) => void;
}

/** 高亮工具按钮属性；保留编辑器与快捷键回调的现有调用方式。 */
export interface ColorHighlightPopoverProps
  extends
    Omit<ButtonProps, "type">,
    Pick<
      UseColorHighlightConfig,
      "editor" | "hideWhenUnavailable" | "onApplied"
    > {
  /** 可覆盖默认的柔和高亮色板。 */
  colors?: HighlightColor[];
  /** 使用颜色条目中的实际色值而非主题变量。 */
  useColorValue?: boolean;
}

/** 绘制工具栏的 A 字色样和下拉箭头，保留「高亮」的可访问名称。 */
export const ColorHighlightPopoverButton = forwardRef<
  HTMLButtonElement,
  ButtonProps
>(({ className, children, ...props }, ref) => (
  <Button
    type="button"
    className={className}
    variant="ghost"
    data-appearance="default"
    role="button"
    tabIndex={-1}
    aria-label="高亮"
    tooltip="高亮"
    ref={ref}
    {...props}
  >
    {children ?? (
      <>
        <span className="simple-color-trigger-icon" aria-hidden="true">A</span>
        <ChevronDown className="tiptap-button-dropdown-small" aria-hidden="true" />
      </>
    )}
  </Button>
));
ColorHighlightPopoverButton.displayName = "ColorHighlightPopoverButton";

/** 订阅当前选区颜色，支持工具栏选中态及面板内颜色回显。 */
function useActiveColors(editor?: Editor | null) {
  return useEditorState({
    editor: editor ?? null,
    selector: ({ editor: currentEditor }) => {
      if (!currentEditor)
        return {
          textColor: null,
          highlightColor: null,
          hasTextColor: false,
          hasHighlight: false,
        };
      return {
        textColor: normalizeResumeTextColor(
          currentEditor.getAttributes("resumeTextColor").color,
        ),
        highlightColor: normalizeResumeTextColor(
          currentEditor.getAttributes("highlight").color,
        ),
        hasTextColor: currentEditor.isActive("resumeTextColor"),
        hasHighlight: currentEditor.isActive("highlight"),
      };
    },
  });
}

/** 展示当前选区的紧凑色板，自定义取色与预设在同一浮层中切换。 */
export function ColorHighlightPopoverContent({
  editor,
  colors = defaultHighlightColors,
  useColorValue = false,
  recentColors = [],
  onColorSelected,
}: ColorHighlightPopoverContentProps) {
  const activeColors = useActiveColors(editor);
  const resolvedHighlights = useMemo(
    () =>
      colors.map((color) => ({
        ...color,
        colorValue: useColorValue ? color.colorValue : color.value,
      })),
    [colors, useColorValue],
  );
  const [customKind, setCustomKind] = useState<ColorChoice["kind"] | null>(
    null,
  );
  const [customColor, setCustomColor] = useState<ReturnType<typeof parseColor>>(
    () => parseColor("#4388d1"),
  );

  /** 打开同一面板内的取色器，优先沿用当前选区颜色。 */
  const openCustomPicker = useCallback(
    (kind: ColorChoice["kind"]) => {
      const current =
        kind === "text"
          ? activeColors?.textColor
          : activeColors?.highlightColor;
      setCustomColor(
        parseColor(current ?? (kind === "text" ? "#4388d1" : "#dff6e7")),
      );
      setCustomKind(kind);
    },
    [activeColors],
  );

  /** 将颜色写入对应的行内标记，先恢复编辑器焦点以保留已选文字。 */
  const applyColor = useCallback(
    (choice: ColorChoice) => {
      if (!editor || editor.isDestroyed || !editor.isEditable) return;
      const mark = choice.kind === "text" ? "resumeTextColor" : "highlight";
      const applied = editor
        .chain()
        .focus()
        .setMark(mark, { color: choice.color })
        .run();
      if (applied) onColorSelected?.(choice);
    },
    [editor, onColorSelected],
  );

  /** 清除一种颜色标记而不影响加粗、链接等其他行内格式。 */
  const clearColor = useCallback(
    (kind: ColorChoice["kind"]) => {
      if (!editor || editor.isDestroyed || !editor.isEditable) return;
      const applied = editor
        .chain()
        .focus()
        .unsetMark(kind === "text" ? "resumeTextColor" : "highlight")
        .run();
      if (applied)
        onColorSelected?.({
          kind,
          color: "",
          label: kind === "text" ? "默认文字颜色" : "清除高亮",
        });
    },
    [editor, onColorSelected],
  );

  /** 在行内取色器确认颜色，仅把校验过的十六进制值写入标记。 */
  const applyCustomColor = useCallback(() => {
    if (!customKind) return;
    const color = normalizeResumeTextColor(customColor.toString("hex"));
    if (!color) return;
    applyColor({
      kind: customKind,
      color,
      label: customKind === "text" ? "自定义文字颜色" : "自定义高亮颜色",
    });
    setCustomKind(null);
  }, [applyColor, customColor, customKind]);

  /** 统一生成两类颜色按钮，区分文字样式和高亮底色的呈现。 */
  const renderChoice = (choice: ColorChoice, selected = false) => (
    <Button
      key={`${choice.kind}-${choice.color}-${choice.label}`}
      type="button"
      variant="ghost"
      className="simple-color-swatch"
      data-kind={choice.kind}
      data-selected={selected || undefined}
      aria-label={choice.label}
      aria-pressed={selected}
      tooltip={choice.label}
      onClick={() => applyColor(choice)}
      style={{ "--simple-color-value": choice.color } as React.CSSProperties}
    >
      {choice.kind === "text" ? <span aria-hidden="true">A</span> : null}
    </Button>
  );

  const renderClear = (kind: ColorChoice["kind"], selected: boolean) => (
    <Button
      key={`${kind}-clear`}
      type="button"
      variant="ghost"
      className="simple-color-swatch simple-color-swatch-clear"
      data-kind={kind}
      data-selected={selected || undefined}
      aria-label={kind === "text" ? "默认文字颜色" : "清除高亮"}
      aria-pressed={selected}
      tooltip={kind === "text" ? "默认文字颜色" : "清除高亮"}
      onClick={() => clearColor(kind)}
    >
      {kind === "text" ? (
        <span aria-hidden="true">A</span>
      ) : (
        <BanIcon className="tiptap-button-icon" />
      )}
    </Button>
  );

  // 两组使用同一布局和选中样式，保留各自的默认项与实际色值。
  const sections = [
    {
      kind: "text",
      title: "文字颜色",
      activeColor: activeColors?.textColor,
      hasColor: activeColors?.hasTextColor,
      choices: resumeTextColors.map(({ label, text }) => ({
        label: `${label}文字`,
        color: text,
      })),
    },
    {
      kind: "highlight",
      title: "高亮",
      activeColor: activeColors?.highlightColor,
      hasColor: activeColors?.hasHighlight,
      choices: resolvedHighlights.map(({ label, colorValue }) => ({
        label: `${label}高亮`,
        color: colorValue,
      })),
    },
  ] as const;

  return (
    <Card
      className="simple-color-popover"
      role="group"
      aria-label="文字颜色与高亮选择"
    >
      {!customKind && recentColors.length > 0 && (
        <section className="simple-color-section" aria-label="最近使用">
          <h3 className="simple-color-section-title">最近使用</h3>
          <div className="simple-color-grid">
            {recentColors.map((choice) =>
              renderChoice(
                choice,
                choice.color ===
                  activeColors?.[
                    choice.kind === "text" ? "textColor" : "highlightColor"
                  ],
              ),
            )}
          </div>
        </section>
      )}
      {sections.map(({ kind, title, activeColor, hasColor, choices }) => {
        if (customKind && customKind !== kind) return null;
        const isCustom = customKind === kind;
        return (
          <section key={kind} className="simple-color-section" aria-label={title}>
            <div className="simple-color-section-header">
              <h3 className="simple-color-section-title">{title}</h3>
              {/* 同一个按钮负责打开和返回，键盘切换时焦点留在这里。 */}
              <Button
                type="button"
                variant="ghost"
                size="small"
                className="simple-color-custom-trigger"
                aria-label={isCustom ? `返回${title}色板` : kind === "text" ? "自定义文字颜色" : "自定义高亮颜色"}
                onClick={() => (isCustom ? setCustomKind(null) : openCustomPicker(kind))}
              >
                {isCustom ? "返回色板" : "自定义"}
              </Button>
            </div>
            {isCustom ? (
              <div className="simple-color-custom-picker">
                <ColorPicker value={customColor} onChange={setCustomColor}>
                  <ColorArea
                    aria-label="颜色区域"
                    colorSpace="hsb"
                    xChannel="saturation"
                    yChannel="brightness"
                    className="studio-theme-area"
                  >
                    <ColorArea.Thumb />
                  </ColorArea>
                  <ColorSlider
                    aria-label="色相"
                    channel="hue"
                    colorSpace="hsb"
                    className="studio-theme-slider"
                  >
                    <ColorSlider.Track>
                      <ColorSlider.Thumb />
                    </ColorSlider.Track>
                  </ColorSlider>
                  <ColorField
                    aria-label="十六进制色值"
                    className="studio-theme-field"
                  >
                    <ColorField.Group variant="secondary">
                      <ColorField.Prefix>
                        <ColorSwatch size="xs" />
                      </ColorField.Prefix>
                      <ColorField.Input />
                    </ColorField.Group>
                  </ColorField>
                </ColorPicker>
                <HeroButton
                  className="simple-color-apply"
                  size="sm"
                  variant="primary"
                  onPress={applyCustomColor}
                >
                  应用
                </HeroButton>
              </div>
            ) : (
              <div className="simple-color-grid">
                {renderClear(kind, !hasColor)}
                {choices.map(({ label, color }) =>
                  renderChoice(
                    { kind, color, label },
                    activeColor === normalizeResumeTextColor(color),
                  ),
                )}
              </div>
            )}
          </section>
        );
      })}
    </Card>
  );
}

/** 同步顶部和选区工具栏的当前色样与最近使用颜色。 */
export function ColorHighlightPopover({
  editor: providedEditor,
  colors = defaultHighlightColors,
  hideWhenUnavailable = false,
  useColorValue = false,
  onApplied,
  className,
  ...props
}: ColorHighlightPopoverProps) {
  const { editor } = useTiptapEditor(providedEditor);
  const [isOpen, setIsOpen] = useState(false);
  const [recentColors, setRecentColors] = useState<ColorChoice[]>([]);
  const activeColors = useActiveColors(editor);

  useEffect(() => {
    const syncRecentColors = () => setRecentColors(readRecentColors());
    syncRecentColors();
    window.addEventListener(recentColorsEvent, syncRecentColors);
    window.addEventListener("storage", syncRecentColors);
    return () => {
      window.removeEventListener(recentColorsEvent, syncRecentColors);
      window.removeEventListener("storage", syncRecentColors);
    };
  }, []);
  const { isVisible, canColorHighlight } = useColorHighlight({
    editor,
    hideWhenUnavailable,
    onApplied,
    label: "高亮",
  });

  /** 同类型最近颜色置顶，最多保留三种，避免面板不断变高。 */
  const rememberColor = useCallback(
    (choice: ColorChoice) => {
      if (choice.color) {
        const next = [
          choice,
          ...recentColors.filter(
            (item) => item.kind !== choice.kind || item.color !== choice.color,
          ),
        ].slice(0, 3);
        setRecentColors(next);
        try {
          window.localStorage.setItem(
            recentColorsStorageKey,
            JSON.stringify(next),
          );
          window.dispatchEvent(new Event(recentColorsEvent));
        } catch {
          // 隐私模式禁止本地存储时，当前面板仍保留内存中的最近颜色。
        }
        if (choice.kind === "highlight")
          onApplied?.({
            color: choice.color,
            label: choice.label,
            mode: "mark",
          });
      } else if (choice.kind === "highlight") {
        onApplied?.({ color: "", label: "清除高亮", mode: "mark" });
      }
      setIsOpen(false);
    },
    [onApplied, recentColors],
  );

  if (!isVisible) return null;

  // 字色与底色独立显示，旧版无色值高亮使用主题默认黄。
  const textColor = activeColors?.hasTextColor ? activeColors.textColor : null;
  const highlightColor = activeColors?.hasHighlight
    ? activeColors.highlightColor ?? "var(--tt-color-highlight-yellow)"
    : null;

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <ColorHighlightPopoverButton
          disabled={!canColorHighlight}
          data-active-state={
            activeColors?.hasTextColor || activeColors?.hasHighlight
              ? "on"
              : "off"
          }
          data-disabled={!canColorHighlight}
          aria-pressed={
            !!(activeColors?.hasTextColor || activeColors?.hasHighlight)
          }
          className={cn("simple-color-trigger", className)}
          {...props}
          style={
            {
              ...props.style,
              "--simple-current-text": textColor ?? undefined,
              "--simple-current-highlight": highlightColor ?? undefined,
            } as React.CSSProperties
          }
        >
          <span
            className="simple-color-trigger-icon"
            data-text-colored={textColor ? "true" : undefined}
            data-highlight-colored={highlightColor ? "true" : undefined}
            aria-hidden="true"
          >
            A
          </span>
          <ChevronDown
            className="tiptap-button-dropdown-small"
            aria-hidden="true"
          />
        </ColorHighlightPopoverButton>
      </PopoverTrigger>
      <PopoverContent
        aria-label="高亮"
        className="simple-color-popover-content"
      >
        <ColorHighlightPopoverContent
          editor={editor}
          colors={colors}
          useColorValue={useColorValue}
          recentColors={recentColors}
          onColorSelected={rememberColor}
        />
      </PopoverContent>
    </Popover>
  );
}

export default ColorHighlightPopover;
