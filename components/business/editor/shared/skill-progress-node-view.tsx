"use client";

import { useRef, useState, type DragEvent, type PointerEvent } from "react";
import { Button, Slider } from "@heroui/react";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { ArrowDownUp, Plus } from "lucide-react";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { CSSProperties } from "react";
import { skillProgressLevel, skillProgressStyle, skillProgressValueText } from "@/features/resume/markdown/skill-progress";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { SkillProgressNode, skillProgressFromNode, updateSkillProgressAttribute } from "@/features/editor/content/skill-progress-node";

/** 编辑器只在正文中放置轨道和普通文字，名称使用 ProseMirror 原生选区。 */
function SkillProgressView({ editor, node, getPos }: NodeViewProps) {
  const notice = useNotice();
  const skill = skillProgressFromNode(node);
  const label = node.firstChild?.type.name === "skillProgressLabel" ? node.firstChild : null;
  const description = node.lastChild?.type.name === "skillProgressLevel" ? node.lastChild : null;
  const [draftValue, setDraftValue] = useState<number>();
  const [dropSide, setDropSide] = useState<"above" | "below">();
  const labelMove = useRef<{ pointer: number; x: number; y: number; dragging: boolean; handle: boolean } | null>(null);
  const track = useRef<HTMLDivElement>(null);

  /** 旧协作节点首次点按名称时补齐真正的正文，并选中名称以便修改。 */
  function activateLegacyTitle() {
    if (!editor.isEditable || label) return;
    const pos = getPos();
    if (pos === undefined || editor.state.doc.nodeAt(pos)?.firstChild?.type.name === "skillProgressLabel") return;
    const { schema, tr } = editor.state;
    const restored = schema.nodes.skillProgressLabel.create(null, schema.text(skill.label));
    tr.setNodeAttribute(pos, "label", null).insert(pos + 1, restored);
    tr.setSelection(TextSelection.create(tr.doc, pos + 2, pos + 2 + skill.label.length));
    editor.view.dispatch(tr);
    editor.view.focus();
  }

  /** 点按自动等级或重新添加说明时，将文字交给原生选区和格式工具。 */
  function activateLevel() {
    const pos = getPos();
    if (!editor.isEditable || pos === undefined) return;
    const live = editor.state.doc.nodeAt(pos);
    if (live?.type !== node.type) return;
    const existing = live.lastChild?.type.name === "skillProgressLevel" ? live.lastChild : null;
    const { schema, tr } = editor.state;
    const start = existing ? pos + live.nodeSize - 1 - existing.nodeSize : pos + live.nodeSize - 1;
    const text = existing ? "" : skillProgressLevel(skill);
    if (!existing) tr.insert(start, schema.nodes.skillProgressLevel.create(null, text ? schema.text(text) : null));
    tr.setSelection(TextSelection.create(tr.doc, start + 1, start + 1 + text.length));
    editor.view.dispatch(tr);
    editor.view.focus();
  }

  /** 条形得到焦点时选中整个块，触屏也可以打开六点和条形工具。 */
  function selectTrack() {
    const pos = getPos();
    const { selection, doc } = editor.state;
    if (!editor.isEditable || pos === undefined || doc.nodeAt(pos)?.type !== node.type
      || selection instanceof NodeSelection && selection.from === pos) return;
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(doc, pos)));
  }

  /** 只有明显的纵向拖动才接管手势，横向拖选继续使用原生文字选择。 */
  function startLabelMove(event: PointerEvent<HTMLDivElement>) {
    if (!editor.isEditable || event.button !== 0 || !(event.target instanceof Element)) return;
    const handle = !!event.target.closest("[data-skill-label-grip]");
    if (!handle && (event.pointerType !== "mouse" || !event.target.closest("[data-resume-skill-label]"))) return;
    labelMove.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, dragging: false, handle };
    if (handle) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  /** 计算条形附近的吸附目标，移出当前技能块后取消落点提示。 */
  function labelDropSide(element: HTMLElement, x: number, y: number) {
    const bar = track.current?.getBoundingClientRect();
    const block = element.getBoundingClientRect();
    if (!bar || x < block.left - 24 || x > block.right + 24 || y < block.top - 24 || y > block.bottom + 24) return;
    return y < bar.top + bar.height / 2 ? "above" as const : "below" as const;
  }

  /** 预览吸附边缘，松手前保持原稿和纸面布局。 */
  function moveLabel(event: PointerEvent<HTMLDivElement>) {
    const move = labelMove.current;
    if (!move || event.pointerId !== move.pointer || !event.buttons) return;
    if (!move.dragging) {
      const x = Math.abs(event.clientX - move.x);
      const y = Math.abs(event.clientY - move.y);
      if (!move.handle && x >= 10 && x >= y) { labelMove.current = null; return; }
      if (y < (move.handle ? 4 : 8) || !move.handle && y <= x * 1.25) return;
      move.dragging = true;
      event.currentTarget.setPointerCapture(move.pointer);
    }
    event.preventDefault();
    setDropSide(labelDropSide(event.currentTarget, event.clientX, event.clientY));
  }

  /** 清理未提交的拖放预览，包括浏览器取消指针捕获的情况。 */
  function cancelLabelMove() {
    labelMove.current = null;
    setDropSide(undefined);
  }

  /** 吸附到条形上方或下方，写入前仍使用节点的实时位置。 */
  function finishLabelMove(event: PointerEvent<HTMLDivElement>) {
    const move = labelMove.current;
    if (!move || event.pointerId !== move.pointer) return;
    const side = move.dragging ? labelDropSide(event.currentTarget, event.clientX, event.clientY)
      : move.handle ? (skill.labelPosition === "above" ? "below" : "above") : undefined;
    cancelLabelMove();
    if (!side) return;
    event.preventDefault();
    const pos = getPos();
    if (updateSkillProgressAttribute(editor, pos, "labelPosition", side === "above" ? "above" : undefined) && pos !== undefined) {
      // 用户拖的是名称位置，清除手势中浏览器临时选中的其他正文。
      const live = editor.state.doc.nodeAt(pos);
      if (live?.firstChild?.type.name === "skillProgressLabel") editor.commands.setTextSelection(pos + 2 + live.firstChild.content.size);
    }
  }

  const displaySkill = { ...skill, value: draftValue ?? skill.value };
  const autoLevel = skillProgressLevel(displaySkill);
  const emptyLevel = !!description && !description.textContent.trim();
  return (
    <NodeViewWrapper className="skill-progress-node" data-skill-label-drop={dropSide}
      onPointerDownCapture={startLabelMove} onPointerMoveCapture={moveLabel} onPointerUpCapture={finishLabelMove}
      onPointerCancel={cancelLabelMove} onLostPointerCapture={cancelLabelMove}
      onDragStartCapture={(event: DragEvent<HTMLDivElement>) => {
        // 已选中的文字仍能纵向移动；横向从空光标拖动则保留选词。
        if (event.target instanceof Element && event.target.closest("[data-resume-skill-label]")) event.preventDefault();
      }}>
      <div className="resume-skill-progress skill-progress-edit-layout" style={skillProgressStyle(skill) as CSSProperties}
        data-label-position={skill.labelPosition ?? "below"} data-level-empty={emptyLevel || undefined}>
        <NodeViewContent className="skill-progress-text-content" />
        {!label && <span className="skill-progress-legacy-label" contentEditable={false} onClick={activateLegacyTitle}>{skill.label}</span>}
        <div className="skill-progress-label-handle" data-skill-label-grip contentEditable={false} data-skill-interactive>
          <Button variant="ghost" size="sm" isIconOnly aria-label="拖动技能名称"
            onPress={(event) => {
              if (event.pointerType === "keyboard" || event.pointerType === "virtual") {
                updateSkillProgressAttribute(editor, getPos(), "labelPosition", skill.labelPosition === "above" ? undefined : "above");
              }
            }}>
            <ArrowDownUp size={13} aria-hidden="true" />
          </Button>
        </div>
        <div ref={track} className="skill-progress-track-control" contentEditable={false} data-skill-interactive
          onPointerDownCapture={selectTrack} onFocusCapture={selectTrack}>
          <Slider aria-label="熟练度" className="skill-progress-slider" value={displaySkill.value}
            minValue={0} maxValue={100} step={1} onChange={(value) => setDraftValue(Number(value))}
            onChangeEnd={(value) => {
              setDraftValue(undefined);
              if (!updateSkillProgressAttribute(editor, getPos(), "value", Number(value))) notice("当前技能进度条无法更新");
            }}>
            <Slider.Track className="skill-progress-slider-track">
              <Slider.Fill className="resume-skill-progress-fill" />
              <Slider.Thumb className="skill-progress-slider-thumb" />
            </Slider.Track>
          </Slider>
          <span className="resume-skill-progress-track skill-progress-readonly" role="meter" aria-label={skill.label}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={skill.value} aria-valuetext={skillProgressValueText(skill)}>
            <span className="resume-skill-progress-fill" style={{ width: `${skill.value}%` }} />
          </span>
        </div>
        {(!description || emptyLevel) && (
          <div className="skill-progress-level-action" data-add-level={!autoLevel || undefined}
            contentEditable={false} data-skill-interactive>
            {autoLevel && <span className="skill-progress-readonly">{autoLevel}</span>}
            <Button variant="ghost" size="sm" className="skill-progress-level-button"
              aria-label={autoLevel ? undefined : "添加等级说明"} onPress={activateLevel}>
              {autoLevel || <Plus size={13} aria-hidden="true" />}
            </Button>
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}

/** 隔离滑块手势，名称交给编辑器原生选择、键盘输入和选区工具。 */
export const EditableSkillProgressNode = SkillProgressNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(SkillProgressView, {
      stopEvent: ({ event }) => event.target instanceof Element && !!event.target.closest("[data-skill-interactive]"),
    });
  },
});
