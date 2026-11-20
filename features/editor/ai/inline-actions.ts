/** 正文 AI 的固定改写指令：客户端只传键名，服务端使用这份白名单。 */
export const inlineImprovements = {
  polish: { label: "润色", prompt: "改善措辞与表达，保留原意。" },
  grammar: { label: "纠正拼写与语法", prompt: "只修正拼写、语法和标点错误，尽量保持原来的措辞。" },
  expand: { label: "扩写", prompt: "展开已有信息，不补造细节或数据。" },
  shorten: { label: "缩写", prompt: "去掉冗余，使表达更精炼，保留关键事实。" },
  simplify: { label: "简化表达", prompt: "改用易懂的词语和句式，保留原意。" },
  emoji: { label: "添加表情", prompt: "保留原文字，在合适的位置添加少量 Unicode 表情。" },
  complete: { label: "补全句子", prompt: "保留输入文字并补全未写完的句子，返回完整句子。" },
  summarize: { label: "总结", prompt: "提炼要点，返回简洁的总结。" },
  tone: { label: "调整语气", prompt: "按指定语气改写，保留原意。" },
  custom: { label: "问 AI", prompt: "按用户另行提供的要求改写选中文字。" },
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
export type InlineAIOptions = { improvement?: InlineImprovement; tone?: InlineTone; instruction?: string };
