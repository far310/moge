"use client";

import { Button, Label, Popover, Slider, Tooltip } from "@heroui/react";
import { ArrowLeft, ArrowRight, Columns2 } from "lucide-react";
import type { ResumeSection } from "@/features/resume/model/resume-sections";
import { formatColumnRatio, sidebarWidth } from "@/features/resume/markdown/section-column";

/** 通过预览工具栏统一调整双栏比例和章节栏位，局部左右布局保留自己的比例。 */
export function TemplateColumns({ sections, width, onWidthChange, onPlace, disabled }: {
  sections: ResumeSection[];
  width?: number;
  onWidthChange: (width: number) => void;
  onPlace: (start: number, side: "left" | "right") => void;
  disabled: boolean;
}) {
  const blocks = sections.filter((section) => section.level === 2);

  return (
    <Popover>
      <Tooltip delay={450} closeDelay={80}>
        <Button
          size="sm"
          variant="ghost"
          isIconOnly
          aria-label="内容布局"
          isDisabled={disabled}
          className="preview-action-trigger shrink-0"
        >
          <Columns2 size={15} aria-hidden="true" />
        </Button>
        <Tooltip.Content className="studio-tooltip">内容布局</Tooltip.Content>
      </Tooltip>
      <Popover.Content placement="bottom start" className="adm-theme w-[min(17rem,calc(100vw-2rem))] p-0">
        <Popover.Dialog aria-label="内容布局">
          <div className="px-3 py-2.5">
            <Slider
              className="template-ratio-slider"
              value={100 - (width ?? sidebarWidth.initial)}
              minValue={100 - sidebarWidth.max}
              maxValue={100 - sidebarWidth.min}
              step={1}
              isDisabled={disabled}
              onChange={(value) => onWidthChange(100 - (Array.isArray(value) ? value[0] : value))}
            >
              <Label className="text-xs text-muted">双栏比例</Label>
              <Slider.Output className="text-xs">
                {({ state }) => formatColumnRatio(state.values[0])}
              </Slider.Output>
              <Slider.Track>
                <Slider.Fill />
                <Slider.Thumb />
              </Slider.Track>
            </Slider>
          </div>
          {blocks.length > 0 && (
            <ul className="max-h-44 list-none divide-y divide-(--adm-line) overflow-y-auto border-t border-(--adm-line) px-3 py-0.5" aria-label="内容栏位">
              {blocks.map(({ start, title, sidebar }) => (
                <li key={start} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 py-0.5">
                  <span className="truncate text-xs font-medium" title={title}>{title}</span>
                  <span className="text-xs text-muted">{sidebar ? "右栏" : "左栏"}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    className="size-7 min-w-7"
                    aria-label={`将${title}移到${sidebar ? "左栏" : "右栏"}`}
                    isDisabled={disabled}
                    onPress={() => onPlace(start, sidebar ? "left" : "right")}
                  >
                    {sidebar ? <ArrowLeft size={14} aria-hidden="true" /> : <ArrowRight size={14} aria-hidden="true" />}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="border-t border-(--adm-line) px-3 py-2 text-xs text-muted">也可以在纸面拖动内容把手或栏间分隔线。</p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
