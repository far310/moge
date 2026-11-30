import { expect, it } from "vitest";
import { encodeEventTopics, encodeAbiParameters, erc20Abi } from "viem";
import { matchingTransfer } from "../server/services/account/payments";
import { configSchema } from "@/features/admin/settings/schema";
import { previousDiagnosePrompt, recommendedAiPrompts } from "@/features/admin/settings/ai-prompts";
import { masked, publicConfig } from "../server/services/settings/config";
import { encrypt, decrypt } from "@/server/security/crypto";
import { shanghaiDay } from "@/utils/shanghai-day";
import { createResume } from "../features/resume/model/model";
import { fromResume, project, decode } from "@/features/editor/collaboration/content";
import * as Y from "yjs";
it("Yjs 持久化保留正文与独立排版字段", () => {
  const r = createResume(undefined, "# 张三\n\n## 经历\n- **成果**\n");
  const a = fromResume(r),
    b = decode(Buffer.from(Y.encodeStateAsUpdate(a)));
  a.getMap("appearance").set("color", "#1688ff");
  b.getMap("appearance").set("font", "serif");
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  const merged = project(a, r);
  expect(merged.markdown).toContain("成果");
  expect(merged.appearance.color).toBe("#1688ff");
  expect(merged.appearance.font).toBe("serif");
  expect(merged.title).toBe("张三");
});
it("稳定币核验精确匹配付款方、收款方、合约与最小单位", () => {
  const p = configSchema.parse({}).payment;
  p.token = "0x1111111111111111111111111111111111111111";
  p.recipient = "0x2222222222222222222222222222222222222222";
  const from = "0x3333333333333333333333333333333333333333" as const;
  function transfer(n: bigint, address = p.token) {
    return {
      address,
      topics: encodeEventTopics({
        abi: erc20Abi,
        eventName: "Transfer",
        args: { from, to: p.recipient as "0x" },
      }).flatMap((t) => (typeof t === "string" ? [t] : [])),
      data: encodeAbiParameters([{ type: "uint256" }], [n]),
    };
  }
  expect(matchingTransfer([transfer(1000000n)], p, from)).toBe(true);
  expect(matchingTransfer([transfer(999999n)], p, from)).toBe(false);
  expect(matchingTransfer([transfer(1000001n)], p, from)).toBe(false);
  expect(matchingTransfer([transfer(1000000n, p.recipient)], p, from)).toBe(
    false,
  );
  expect(matchingTransfer([transfer(1000000n)], p, p.recipient)).toBe(false);
});
it("密钥只以加密形式持久化，公共配置和管理员遮罩不泄漏", () => {
  process.env.ENCRYPTION_KEY = "ab".repeat(32);
  const c = configSchema.parse({});
  c.ai.polish.apiKey = encrypt("test-only-secret");
  expect(c.ai.polish.apiKey).not.toContain("test-only-secret");
  expect(decrypt(c.ai.polish.apiKey)).toBe("test-only-secret");
  expect(JSON.stringify(masked(c))).not.toContain(c.ai.polish.apiKey);
  expect(JSON.stringify(publicConfig(c))).not.toContain(c.ai.polish.apiKey);
  const altered =
    c.ai.polish.apiKey.slice(0, -1) +
    (c.ai.polish.apiKey.endsWith("0") ? "1" : "0");
  expect(() => decrypt(altered)).toThrow();
});
it("AI 额度在上海午夜换日", () => {
  expect(shanghaiDay(new Date("2026-11-13T15:59:59Z"))).toBe("2026-11-13");
  expect(shanghaiDay(new Date("2026-11-13T16:00:00Z"))).toBe("2026-11-14");
});

/** 旧配置默认词升级，各任务的连接信息和管理员提示词保持原样。 */
it("按任务升级内置提示词并兼容自定义配置", () => {
  const legacy = "你是专业简历顾问。保留事实，不编造经历。使用中文回答。";
  const config = configSchema.parse({ ai: {
    diagnose: { prompt: legacy },
    polish: { prompt: "优先使用行业原词。" },
    translate: { prompt: "", endpoint: "https://example.test/v1", model: "test-model", apiKey: "stored-value" },
  } });
  expect(configSchema.parse({}).ai.polish.prompt).toBe(recommendedAiPrompts.polish);
  expect(config.ai.diagnose.prompt).toBe(recommendedAiPrompts.diagnose);
  expect(configSchema.parse({ ai: { diagnose: { prompt: previousDiagnosePrompt } } }).ai.diagnose.prompt).toBe(recommendedAiPrompts.diagnose);
  const customized = `${previousDiagnosePrompt}\n\n优先看项目经历。`;
  expect(configSchema.parse({ ai: { diagnose: { prompt: customized } } }).ai.diagnose.prompt).toBe(customized);
  expect(config.ai.polish.prompt).toBe("优先使用行业原词。");
  expect(config.ai.translate).toMatchObject({ prompt: recommendedAiPrompts.translate, endpoint: "https://example.test/v1", model: "test-model", apiKey: "stored-value" });
});
