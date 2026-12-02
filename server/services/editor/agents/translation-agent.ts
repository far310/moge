import {
  validateTranslation,
  type TranslationBlocks,
} from "@/features/resume/translation/document-protocol";
import { Problem, requireThat } from "@/server/http/problem";
import { translateSkill } from "../skills/translate";
import type { EditorAgentInput, EditorAgentPlan } from "./types";

/** 根据用户选择的目标语言翻译。整篇翻译按编号交付译文片段。 */
export function planTranslation({
  targetLanguage,
  documentBlocks,
  selectionBlocks,
  streaming,
}: EditorAgentInput): EditorAgentPlan {
  const instructions = [
    `将提供的内容${targetLanguage ? `翻译为${targetLanguage}` : "翻译"}。`,
    ...translateSkill,
  ];
  if (documentBlocks) {
    return {
      instructions: [
        ...instructions,
        '按正文块理解上下文。每个输入 id 必须对应一条非空单行译文；保持样式边界对应的词义，不跨片段移动、合并或省略内容。仅返回 JSON 数组，例如 [{"id":0,"text":"译文"}]。不要输出 Markdown 或代码围栏。',
      ],
      readTranslations: (output, finishReason) =>
        readDocumentTranslations(output, finishReason, documentBlocks),
    };
  }
  if (!selectionBlocks && !streaming) {
    instructions.push("保留 Markdown 格式，只返回译文。");
  }
  return { instructions };
}

/** 拒绝截断、缺项、重复和格式错误，按原片段顺序返回完整译文。 */
function readDocumentTranslations(
  output: string,
  finishReason: unknown,
  blocks: TranslationBlocks,
) {
  requireThat(
    finishReason == null || finishReason === "stop",
    502,
    "翻译结果未完整生成，请缩短正文或提高输出上限后重试。",
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    throw new Problem(502, "翻译服务返回的片段格式无效，请重新翻译。");
  }
  const ordered = validateTranslation(blocks, parsed);
  requireThat(ordered, 502, "译文片段不完整，请重新翻译。");
  return ordered.map((text, id) => ({ id, text }));
}
