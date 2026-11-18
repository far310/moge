import { PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { ToolButton } from "@/components/ui/actions/tool-button";

/** 为两侧窄栏提供展开按钮，根据 side 选择图标方向，折页角色仅作装饰。 */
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
        {/* 直接沿用墨格折页 M 标志，在标志外单独绘制表情、垂脚和落座阴影。 */}
        <div className="editor-pane-rail-seat">
          <div className="editor-pane-rail-mascot">
            <span className="editor-pane-rail-feet" />
            <img src="/brand/mark.svg" width={38} height={26} alt="" />
            <span className="editor-pane-rail-face" />
          </div>
        </div>
        <span className="editor-pane-rail-caption">我被收起来啦</span>
      </div>
    </div>
  );
}
