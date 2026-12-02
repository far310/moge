import { z } from "zod";
import { previousDiagnosePrompt, recommendedAiPrompts } from "./ai-prompts";
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
export const paymentSchema = z.object({
  enabled: z.boolean().default(false),
  chainId: z.number().int().positive().default(8453),
  name: z.string().default("Base"),
  rpc: z.string().default(""),
  token: address.or(z.literal("")).default(""),
  symbol: z.string().max(20).default("USDC"),
  decimals: z.number().int().min(0).max(18).default(6),
  amount: z
    .string()
    .regex(/^\d+(\.\d+)?$/)
    .default("1"),
  recipient: address.or(z.literal("")).default(""),
  confirmations: z.number().int().min(1).max(1000).default(12),
});
const legacyAiPrompt = "你是专业简历顾问。保留事实，不编造经历。使用中文回答。";

/** 读取旧任务配置时升级内置提示词，保留管理员写过的自定义内容。 */
function aiRouteSchema(task: keyof typeof recommendedAiPrompts) {
  const recommended = recommendedAiPrompts[task];
  return z.object({
    enabled: z.boolean().default(false),
    name: z.string().max(100).default("未配置"),
    endpoint: z.string().default(""),
    model: z.string().max(200).default(""),
    apiKey: z.string().default(""),
    prompt: z
      .string()
      .max(16000)
      .default(recommended)
      .transform((prompt) => {
        const value = prompt.trim();
        const oldPreset = value === legacyAiPrompt ||
          (task === "diagnose" && value === previousDiagnosePrompt);
        return !value || oldPreset ? recommended : prompt;
      }),
    inputLimit: z.number().int().min(100).max(100000).default(12000),
    outputLimit: z.number().int().min(100).max(16000).default(2000),
    inputRate: z.number().min(0).default(0),
    outputRate: z.number().min(0).default(0),
  });
}
export const configSchema = z.object({
  credits: z.object({
    initialGrant: z.number().int().min(0).max(1000000).default(20),
    maxTemplatePrice: z.number().int().min(1).max(1000000).default(100),
  }).prefault({}),
  payment: paymentSchema.prefault({}),
  quotas: z
    .object({
      freeCount: z.number().int().min(1).default(3),
      vipCount: z.number().int().min(1).default(50),
      freeMB: z.number().positive().default(10),
      vipMB: z.number().positive().default(100),
      freeAI: z.number().int().min(0).default(3),
      vipAI: z.number().int().min(0).default(30),
    })
    .prefault({}),
  ai: z
    .object({
      diagnose: aiRouteSchema("diagnose").prefault({}),
      // 完整模板同时生成履历、样式与图形，使用独立上限并计入原有平台预算。
      polish: aiRouteSchema("polish").extend({
        templateOutputLimit: z.number().int().min(1000).max(16000).default(8000),
      }).prefault({}),
      translate: aiRouteSchema("translate").prefault({}),
    })
    .prefault({}),
  budget: z
    .object({
      calls: z.number().int().positive().default(1000),
      tokens: z.number().int().positive().default(2000000),
      cost: z.number().positive().default(20),
    })
    .prefault({}),
  sharing: z.object({ pdf: z.boolean().default(false) }).prefault({}),
});
