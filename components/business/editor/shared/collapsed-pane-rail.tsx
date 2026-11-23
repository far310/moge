import { PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { ToolButton } from "@/components/ui/actions/tool-button";
import { PaneRailMascot } from "./pane-rail-mascot";

/** 保留窄栏顶部的展开入口和折页角色，按实际 side 在底部放置对应方向的机器人。 */
export function CollapsedPaneRail({
  label,
  side,
  onExpand,
}: {
  label: string;
  side: "left" | "right";
  onExpand: () => void;
}) {
  const OpenIcon = side === "left" ? PanelLeftOpen : PanelRightOpen;
  return (
    <div className="editor-pane-rail">
      <ToolButton label={label} onPress={onExpand}>
        <OpenIcon size={17} />
      </ToolButton>
      <div className="editor-pane-rail-note" aria-hidden="true">
        {/* 保留原来的折页 M、垂脚和落座动画，底部机器人是独立的装饰。 */}
        <div className="editor-pane-rail-seat">
          <div className="editor-pane-rail-mascot">
            <span className="editor-pane-rail-feet" />
            <img src="/brand/mark.svg" width={38} height={26} alt="" />
            <span className="editor-pane-rail-face" />
          </div>
        </div>
        <span className="editor-pane-rail-caption">我被收起来啦</span>
      </div>
      <PaneRailMascot side={side} />
    </div>
  );
}
