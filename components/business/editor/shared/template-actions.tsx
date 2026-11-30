"use client";

import { Button } from "@heroui/react";
import { Save, Send, SlidersHorizontal } from "lucide-react";

/** 共用模板工作台顶栏。公开方式与按钮可用状态由业务入口提供。 */
export function TemplateActions({
  onSettings,
  onSave,
  onPublish,
  saveDisabled,
  saving,
  publishDisabled,
  publishLabel = "发布模板",
  publishText = "发布",
}: {
  onSettings: () => void;
  onSave: () => void;
  onPublish: () => void;
  saveDisabled: boolean;
  saving: boolean;
  publishDisabled: boolean;
  publishLabel?: string;
  publishText?: string;
}) {
  return (
    <div className="flex shrink-0 gap-1.5 sm:gap-2">
      <Button
        size="sm"
        variant="ghost"
        aria-label="发布设置"
        onPress={onSettings}
      >
        <SlidersHorizontal size={15} />
        <span className="hidden sm:inline">发布设置</span>
      </Button>
      <Button
        size="sm"
        variant="outline"
        aria-label="保存草稿"
        isDisabled={saveDisabled}
        isPending={saving}
        onPress={onSave}
      >
        <Save size={15} />
        <span className="hidden sm:inline">保存草稿</span>
      </Button>
      <Button
        size="sm"
        aria-label={publishLabel}
        isDisabled={publishDisabled}
        onPress={onPublish}
      >
        <Send size={15} />
        <span>{publishText}</span>
      </Button>
    </div>
  );
}
