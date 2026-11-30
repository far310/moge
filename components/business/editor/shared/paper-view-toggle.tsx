"use client";

import { Button, Tooltip } from "@heroui/react";
import { Files, FileText } from "lucide-react";

/** 在纸面页脚显示当前模式，按钮提示和无障碍名称说明切换后的视图。 */
export function PaperViewToggle({ paged, onToggle }: { paged: boolean; onToggle: () => void }) {
  return (
    <Tooltip delay={450} closeDelay={80}>
      <Button
        size="sm"
        variant="ghost"
        className="paper-view-toggle"
        aria-label={paged ? "连续排版" : "分页预览"}
        onPress={onToggle}
      >
        {paged ? <Files size={12} aria-hidden="true" /> : <FileText size={12} aria-hidden="true" />}
        {paged ? "分页" : "连续"}
      </Button>
      <Tooltip.Content className="studio-tooltip">
        {paged ? "切换到连续排版" : "切换到分页预览"}
      </Tooltip.Content>
    </Tooltip>
  );
}
