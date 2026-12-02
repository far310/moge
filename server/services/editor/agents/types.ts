import type { InlineAIOptions } from "@/features/editor/ai/inline-actions";
import type { TranslationBlocks } from "@/features/resume/translation/document-protocol";
import type { TranslationLanguage } from "@/features/resume/translation/translation";

/** 费用记录与后台服务配置使用的任务通道。 */
export type EditorAITask = "diagnose" | "polish" | "translate";

/** 经过入口校验的任务材料和输出边界，不包含原稿写入能力。 */
export type EditorAgentInput = {
  task: EditorAITask;
  text: string;
  context?: string;
  targetLanguage?: TranslationLanguage;
  refinement?: { suggestion: string; instruction: string };
  writingMode?: "continue" | "ask";
  inline?: InlineAIOptions;
  documentBlocks?: TranslationBlocks;
  selectionBlocks?: TranslationBlocks;
  streaming: boolean;
};

/** 专项 Agent 选出的操作规则及其输出协议。 */
export type EditorAgentPlan = {
  instructions: readonly string[];
  readTranslations?: (
    output: string,
    finishReason: unknown,
  ) => { id: number; text: string }[];
};
