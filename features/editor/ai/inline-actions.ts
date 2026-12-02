/** 前端菜单与接口校验共用的选区操作键和名称。 */
export const inlineImprovements = {
  polish: { label: "润色" },
  grammar: { label: "纠正拼写与语法" },
  expand: { label: "扩写" },
  shorten: { label: "缩写" },
  simplify: { label: "简化表达" },
  emoji: { label: "添加表情" },
  complete: { label: "补全句子" },
  summarize: { label: "总结" },
  tone: { label: "调整语气" },
  custom: { label: "问 AI" },
} as const;

/** 可用于段落生成和选区改写的语气。 */
export const inlineTones = {
  professional: "专业",
  confident: "自信",
  direct: "直接",
  friendly: "自然友好",
} as const;

/** 固定改写命令的键名。 */
export type InlineImprovement = keyof typeof inlineImprovements;

/** 生成时可选的语气键名。 */
export type InlineTone = keyof typeof inlineTones;

/** 发送前已展示给用户的任务选项；自定义要求作为用户消息处理。 */
export type InlineAIOptions = {
  improvement?: InlineImprovement;
  tone?: InlineTone;
  instruction?: string;
};
