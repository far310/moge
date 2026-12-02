import {
  inlineImprovements,
  inlineTones,
} from "@/features/editor/ai/inline-actions";
import { polishSkill } from "../skills/polish";
import { selectionSkills } from "../skills/selection";
import { askSkill, continueSkill } from "../skills/writing";
import type { EditorAgentInput, EditorAgentPlan } from "./types";

/** 执行用户已选定的改写或写作 Skill，并限定返回内容的使用范围。 */
export function planEditing({
  inline,
  writingMode,
  selectionBlocks,
  streaming,
}: EditorAgentInput): EditorAgentPlan {
  const tone = inline?.tone ? [`语气：${inlineTones[inline.tone]}。`] : [];
  if (inline?.improvement) {
    const improvement = inline.improvement;
    return {
      instructions: [
        `本次选区操作为「${inlineImprovements[improvement].label}」。`,
        ...selectionSkills[improvement],
        ...(improvement === "expand"
          ? []
          : [
              "只处理用户选中的文字。",
              ...(selectionBlocks
                ? []
                : ["只返回可替换的正文，不加代码围栏。"]),
            ]),
        ...tone,
      ],
    };
  }
  if (writingMode) {
    return {
      instructions: [
        ...(writingMode === "continue" ? continueSkill : askSkill),
        ...tone,
      ],
    };
  }
  return {
    instructions: [
      ...polishSkill,
      ...(selectionBlocks || streaming
        ? []
        : ["直接返回润色后的 Markdown，保留原有块顺序、层级和行内样式。"]),
    ],
  };
}
