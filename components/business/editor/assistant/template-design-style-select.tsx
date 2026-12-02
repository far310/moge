"use client";

import { Label, ListBox, Select } from "@heroui/react";
import { Shuffle } from "lucide-react";
import { getTemplateDirections, templateDesignStyles, type TemplateDesignStyle } from "@/features/templates/config/template-art-catalog";

import { createStyleThumbnail } from "./template-style-specimen";

/** 每组取目录中的首个方向，与右侧“按岗位推荐”初始示意使用同一套纸色和版头。 */
const styleOptions = [{ id: "random" as const, label: "随机风格", count: 0, thumbnail: "" }, ...(Object.keys(templateDesignStyles) as TemplateDesignStyle[]).map(id => {
  const directions = getTemplateDirections(id);
  return { id, label: templateDesignStyles[id].label, count: directions.length, thumbnail: createStyleThumbnail(directions[0]) };
})];

/** 开放式创作没有固定样张，用随机图标区分可预览的目录分组。 */
function StyleThumbnail({ src }: { src: string }) {
  return src ? <img alt="" className="template-style-thumbnail" src={src} /> : (
    <span aria-hidden="true" className="template-style-thumbnail template-style-shuffle"><Shuffle size={22} /></span>
  );
}

/** 以可用键盘浏览的样张网格选择设计分组，收起时显示当前分组与可选方向数量。 */
export function TemplateDesignStyleSelect({ value, disabled, onChange }: {
  value: TemplateDesignStyle | "random";
  disabled: boolean;
  onChange: (value: TemplateDesignStyle | "random") => void;
}) {
  const current = styleOptions.find(option => option.id === value)!;
  return (
    <Select className="studio-select template-style-select" value={value} isDisabled={disabled}
      onChange={key => { if (key !== null && key !== value) onChange(key as typeof value); }}>
      <Label>设计风格</Label>
      <Select.Trigger>
        <StyleThumbnail src={current.thumbnail} />
        <Select.Value>{() => current.label}</Select.Value>
        <span className="template-style-count">{current.count ? current.count + " 种具体风格" : "含原创构图"}</span>
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover className="studio-popover template-style-popover" placement="bottom start">
        <ListBox aria-label="设计风格" layout="grid" className="template-style-grid">
          {styleOptions.map(option => (
            <ListBox.Item key={option.id} id={option.id} textValue={option.label} aria-label={option.label} className="template-style-option">
              <StyleThumbnail src={option.thumbnail} />
              <span className="template-style-caption">{option.label}<ListBox.ItemIndicator /></span>
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
