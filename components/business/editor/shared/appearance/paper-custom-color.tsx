"use client";

import { Button, parseColor } from "@heroui/react";
import { Palette, Pipette } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { normalizeResumeTextColor } from "@/features/resume/markdown/text-colors";
import { CustomColorPanel } from "./custom-color-controls";

/** 可选的浏览器吸色笔只返回本次用户选中的六位色值。 */
type ScreenEyeDropper = new () => {
  open: (options: { signal: AbortSignal }) => Promise<{ sRGBHex: string }>;
};

/** 在预设色板下展开自定义色板，取到的屏幕色先进入草稿，确认后应用。 */
export function PaperCustomColor({
  value,
  onApply,
}: {
  value: string;
  onApply: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState(() => parseColor(value));
  const [message, setMessage] = useState("");
  const picker = useRef<AbortController | null>(null);
  useEffect(() => () => picker.current?.abort(), []);

  /** 关闭面板时取消正在进行的取色，避免迟到的结果覆盖下次草稿。 */
  function toggle() {
    picker.current?.abort();
    setMessage("");
    if (!open) setColor(parseColor(value));
    setOpen(!open);
  }

  /** 在点击事件中启动系统吸色笔，用户取消时保留草稿。 */
  async function sample() {
    const EyeDropper = (window as Window & { EyeDropper?: ScreenEyeDropper })
      .EyeDropper;
    if (!EyeDropper) {
      setMessage("当前浏览器无法使用吸色笔，仍可在色板中选色或输入色值。");
      return;
    }
    if (picker.current && !picker.current.signal.aborted) return;
    const controller = new AbortController();
    picker.current = controller;
    setMessage("");
    try {
      const { sRGBHex } = await new EyeDropper().open({
        signal: controller.signal,
      });
      const sampled = normalizeResumeTextColor(sRGBHex);
      if (!controller.signal.aborted && sampled) setColor(parseColor(sampled));
    } catch (error) {
      if (
        !controller.signal.aborted &&
        !(error instanceof DOMException && error.name === "AbortError")
      ) {
        setMessage("无法启动吸色笔，请重试。");
      }
    } finally {
      if (picker.current === controller) picker.current = null;
    }
  }

  return (
    <div className="grid gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="justify-self-start"
        aria-expanded={open}
        onPress={toggle}
      >
        <Palette size={15} aria-hidden="true" /> 自定义底色
        <span
          aria-hidden="true"
          className="size-4 rounded-sm border border-default"
          style={{ backgroundColor: value }}
        />
      </Button>
      {open && (
        <div className="grid min-w-0 gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="justify-self-end"
            onPress={sample}
          >
            <Pipette size={15} aria-hidden="true" /> 吸色笔
          </Button>
          {message && (
            <p role="status" className="text-xs text-muted">
              {message}
            </p>
          )}
          <CustomColorPanel
            color={color}
            onChange={setColor}
            onApply={(next) => {
              onApply(next);
              toggle();
            }}
          />
        </div>
      )}
    </div>
  );
}
