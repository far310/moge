import { createInterface } from "node:readline";
import { z } from "zod";
import type { Node } from "@tiptap/pm/model";
import { configSchema } from "@/features/admin/settings/schema";
import {
  documentSchema,
  markdownManager,
} from "@/features/editor/collaboration/collaboration-schema";
import {
  inlineImprovements,
  inlineTones,
} from "@/features/editor/ai/inline-actions";
import { translationLanguages } from "@/features/resume/translation/translation";
import { compileResumeTemplate } from "@/features/templates/config/compile-template";
import { templateDesignSchema, templateGenerationRequest } from "@/features/templates/config/generation";
import { getTemplateComposition } from "@/features/templates/config/template-compositions";
import { getTemplateDirections, templateArtDirections, templateDesignStyles, type TemplateDesignStyle } from "@/features/templates/config/template-art-catalog";
import { templateGenerationInstructions } from "@/server/services/editor/skills/template-generation";

const schema = documentSchema();
const markdown = markdownManager();
const maxCharacters = 150_000;
const comparisonInput = z.strictObject({
  original: z.string().max(maxCharacters),
  candidate: z.string().max(maxCharacters),
});
const supportedVersions = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];
const tools = [
  {
    name: "get_editor_capabilities",
    description: "读取编辑器的节点、行内样式、AI 操作和代码默认限额。",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "compare_markdown_structure",
    description:
      "用项目解析器比较两份 Markdown 的节点、属性、行内样式和顺序。忽略普通文本内容，返回首个差异。",
    inputSchema: z.toJSONSchema(comparisonInput),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_template_generation_capabilities",
    description: "读取 Moge 模板生成的要求、设计数据格式与纸面能力。",
    inputSchema: z.toJSONSchema(z.strictObject({})),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "compile_resume_template",
    description: "用 Moge 的模板生成逻辑将结构化设计编译为可编辑 Markdown 和纸面外观，校验往返结果。",
    inputSchema: z.toJSONSchema(templateDesignSchema),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

/** 以从零开始的子节点索引记录首处差异，省略原稿文本与属性值。 */
type Difference = {
  path: number[];
  reason: "type" | "attributes_or_marks" | "protected_content" | "child_count";
  originalType: string;
  candidateType: string;
};

/** 比较解析后的编辑器结构，允许文字变化并保留节点属性和 Mark 的位置。 */
function firstDifference(
  original: Node,
  candidate: Node,
  path: number[] = [],
): Difference | undefined {
  const originalType = original.type.name;
  const candidateType = candidate.type.name;
  if (original.type !== candidate.type)
    return { path, reason: "type", originalType, candidateType };
  if (!original.sameMarkup(candidate))
    return { path, reason: "attributes_or_marks", originalType, candidateType };
  // 无法识别的自定义围栏会降级为代码块，保留其中的原始内容。
  if (
    originalType === "codeBlock" &&
    original.textContent !== candidate.textContent
  )
    return { path, reason: "protected_content", originalType, candidateType };

  for (
    let index = 0;
    index < Math.min(original.childCount, candidate.childCount);
    index++
  ) {
    const nested = firstDifference(
      original.child(index),
      candidate.child(index),
      [...path, index],
    );
    if (nested) return nested;
  }
  if (original.childCount !== candidate.childCount)
    return { path, reason: "child_count", originalType, candidateType };
}

/** 解析并检查文档 schema。解析失败时不回显可能包含个人信息的异常内容。 */
function parseDocument(source: string) {
  try {
    const doc = schema.nodeFromJSON(markdown.parse(source));
    doc.check();
    return doc;
  } catch {
    return undefined;
  }
}

/** 执行只读工具并返回 MCP 文本结果，参数错误按工具错误返回。 */
function callTool(name: unknown, args: unknown) {
  if (name === "get_template_generation_capabilities") {
    if (!z.strictObject({}).safeParse(args).success)
      return toolResult({ error: "此工具不接受参数。" }, true);
    return toolResult({
      requestSchema: z.toJSONSchema(templateGenerationRequest),
      // 随机模式独立于两级目录，原创方案可以省略具体方向。
      randomStyle: { id: "random", label: "随机风格", description: "可选任意目录方向，或省略 artDirection 并使用章节布局、baseCss 和静态图形原创。" },
      designSchema: z.toJSONSchema(templateDesignSchema),
      // MCP 暴露完整的两级目录，产品生成请求则仅发送用户所选分组。
      styles: (Object.keys(templateDesignStyles) as TemplateDesignStyle[]).map(id => ({
        id, label: templateDesignStyles[id].label, description: templateDesignStyles[id].description,
        directions: getTemplateDirections(id).map(key => ({
          id: key, label: templateArtDirections[key].label, description: templateArtDirections[key].description,
          composition: getTemplateComposition(key),
        })),
      })),
      instructions: templateGenerationInstructions,
    });
  }
  if (name === "compile_resume_template") {
    const input = templateDesignSchema.safeParse(args);
    if (!input.success) {
      // 仅报告字段路径与校验类型，避免回显草稿中提交的文本。
      return toolResult({ issues: input.error.issues.map(({ path, code }) => ({ path, code })) }, true);
    }
    try {
      return toolResult(compileResumeTemplate(input.data));
    } catch (cause) {
      return toolResult({ error: cause instanceof Error ? cause.message : "模板编译失败。" }, true);
    }
  }
  if (name === "get_editor_capabilities") {
    if (!z.strictObject({}).safeParse(args).success)
      return toolResult({ error: "此工具不接受参数。" }, true);
    const defaults = configSchema.parse({});
    return toolResult({
      nodes: Object.keys(schema.nodes),
      marks: Object.keys(schema.marks),
      inlineImprovements: Object.fromEntries(
        Object.entries(inlineImprovements).map(([key, value]) => [
          key,
          value.label,
        ]),
      ),
      inlineTones,
      translationLanguages,
      defaultLimits: Object.fromEntries(
        Object.entries(defaults.ai).map(([task, config]) => [
          task,
          {
            inputCharacters: config.inputLimit,
            outputTokens: config.outputLimit,
          },
        ]),
      ),
      defaultDailyQuota: {
        free: defaults.quotas.freeAI,
        vip: defaults.quotas.vipAI,
      },
      defaultDailyBudget: defaults.budget,
    });
  }

  const input = comparisonInput.safeParse(args);
  if (!input.success)
    return toolResult(
      {
        error: `original 与 candidate 必须是字符串，各最多 ${maxCharacters} 字符。`,
      },
      true,
    );
  const original = parseDocument(input.data.original);
  const candidate = parseDocument(input.data.candidate);
  if (!original || !candidate)
    return toolResult(
      {
        error: "输入未通过编辑器文档结构校验。",
        invalid: [!original && "original", !candidate && "candidate"].filter(
          Boolean,
        ),
      },
      true,
    );
  const difference = firstDifference(original, candidate);
  return toolResult({ matches: !difference, difference: difference ?? null });
}

/** 将结构化结果编码为兼容旧版 MCP 客户端的文本内容。 */
function toolResult(value: object, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(value) }], isError };
}

const requestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number().int()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

/** 输出单行 JSON-RPC 消息，stdout 专供 MCP 通信。 */
function send(message: object) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
}

/** 分发握手、工具发现和调用。忽略不需要响应的通知。 */
function handleLine(line: string) {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return send({
      id: null,
      error: { code: -32700, message: "JSON 解析失败。" },
    });
  }
  const request = requestSchema.safeParse(raw);
  if (!request.success)
    return send({
      id: null,
      error: { code: -32600, message: "无效的 JSON-RPC 请求。" },
    });
  const { id, method, params } = request.data;
  if (id === undefined) return;

  try {
    switch (method) {
      case "initialize": {
        const version = params?.protocolVersion;
        if (typeof version !== "string")
          return send({
            id,
            error: { code: -32602, message: "需要 protocolVersion。" },
          });
        return send({
          id,
          result: {
            protocolVersion: supportedVersions.includes(version)
              ? version
              : supportedVersions[0],
            capabilities: { tools: {} },
            serverInfo: { name: "moge-editor", version: "1.0.0" },
          },
        });
      }
      case "ping":
        return send({ id, result: {} });
      case "tools/list":
        return send({ id, result: { tools } });
      case "tools/call":
        if (tools.some((tool) => tool.name === params?.name))
          return send({
            id,
            result: callTool(params?.name, params?.arguments ?? {}),
          });
        return send({ id, error: { code: -32602, message: "未知工具。" } });
      default:
        return send({ id, error: { code: -32601, message: "未知方法。" } });
    }
  } catch {
    send({ id, error: { code: -32603, message: "编辑器工具执行失败。" } });
  }
}

// 使用与仓库现有 MCP 一致的逐行 stdio 传输。
createInterface({ input: process.stdin, crlfDelay: Infinity }).on(
  "line",
  handleLine,
);
