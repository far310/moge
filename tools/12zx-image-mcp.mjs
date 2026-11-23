#!/usr/bin/env node

/**
 * 将 Codex 的 MCP 生图调用转发到 OpenAI Images API 兼容接口。
 * 配置地址、接口路径和密钥通过环境变量传入，避免把凭据写入源码。
 */

const DEFAULT_API_BASE_URL = "https://ai.12zx.net";
const DEFAULT_API_PATH = "/v1/images/generations";
const DEFAULT_MODEL = "gpt-image-2";
const PROTOCOL_VERSION = "2024-11-05";

/**
 * 通过标准输出发送 MCP JSON-RPC 响应；标准错误仅用于诊断。
 * @param {object} message 要发送的 JSON-RPC 消息。
 */
function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

/**
 * 规范化接口地址，允许 Base URL 已包含版本前缀。
 * @returns {string} 完整请求地址。
 */
function getApiUrl() {
  const base = (process.env.MEDIA_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
  const path = process.env.MEDIA_API_PATH || DEFAULT_API_PATH;
  return `${base}/${path.replace(/^\/+/, "")}`;
}

/**
 * 调用兼容 OpenAI Images API 的生图接口。
 * @param {object} args Codex 工具参数：prompt、model、size 和 n。
 * @returns {Promise<object>} MCP 工具结果，含图像内容或图片 URL。
 */
async function generateImage(args) {
  const apiKey = process.env.MEDIA_API_KEY;
  if (!apiKey) throw new Error("未设置 MEDIA_API_KEY，请在 CC Switch 的 MCP 环境变量中填写媒体 API Key。");
  if (typeof args.prompt !== "string" || !args.prompt.trim()) {
    throw new Error("prompt 不能为空。");
  }

  const body = {
    model: args.model || process.env.MEDIA_IMAGE_MODEL || DEFAULT_MODEL,
    prompt: args.prompt,
    size: args.size || "1024x1024",
    n: Number.isInteger(args.n) ? Math.min(Math.max(args.n, 1), 4) : 1,
    quality: args.quality || "high",
  };

  const response = await fetch(getApiUrl(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  const raw = await response.text();
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error(`生图 API 返回非 JSON（HTTP ${response.status}）：${raw.slice(0, 500)}`);
  }
  if (!response.ok) {
    const detail = payload?.error?.message || payload?.message || JSON.stringify(payload);
    throw new Error(`生图 API 请求失败（HTTP ${response.status}）：${detail}`);
  }

  const items = Array.isArray(payload?.data) ? payload.data : [];
  if (!items.length) throw new Error(`API 响应中没有图片数据：${JSON.stringify(payload).slice(0, 500)}`);

  const content = [];
  for (const item of items) {
    if (typeof item.b64_json === "string") {
      content.push({ type: "image", mimeType: "image/png", data: item.b64_json });
    } else if (typeof item.url === "string") {
      content.push({ type: "text", text: `图片 URL：${item.url}` });
    }
  }
  if (!content.length) throw new Error("接口响应既没有 data[].b64_json，也没有 data[].url；需要按服务商文档调整适配器。");
  return { content };
}

/**
 * 按 MCP stdio 传输协议逐行处理 JSON-RPC 请求。
 * @param {string} line 一条 JSON-RPC 消息。
 */
async function handleLine(line) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return;
  }
  if (request.method === "notifications/initialized" || request.method?.startsWith("notifications/")) return;

  if (request.method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id: request.id,
      result: {
        protocolVersion: request.params?.protocolVersion || PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "12zx-image-mcp", version: "1.0.0" },
      },
    });
  }
  if (request.method === "ping") return send({ jsonrpc: "2.0", id: request.id, result: {} });
  if (request.method === "tools/list") {
    return send({
      jsonrpc: "2.0",
      id: request.id,
      result: {
        tools: [{
          name: "generate_image",
          description: "使用 12ZX AI API 根据文字提示生成图片。",
          inputSchema: {
            type: "object",
            properties: {
              prompt: { type: "string", description: "图片内容描述。" },
              model: { type: "string", description: "可选的生图模型名。" },
              size: { type: "string", description: "图片尺寸，例如 1024x1024。" },
              quality: { type: "string", enum: ["low", "medium", "high"], description: "图片质量，默认 high。" },
              n: { type: "integer", minimum: 1, maximum: 4, description: "生成张数，默认 1。" },
            },
            required: ["prompt"],
          },
        }],
      },
    });
  }
  if (request.method === "tools/call") {
    if (request.params?.name !== "generate_image") {
      return send({ jsonrpc: "2.0", id: request.id, error: { code: -32602, message: "未知工具名称。" } });
    }
    try {
      const result = await generateImage(request.params.arguments || {});
      return send({ jsonrpc: "2.0", id: request.id, result });
    } catch (error) {
      return send({
        jsonrpc: "2.0",
        id: request.id,
        result: { isError: true, content: [{ type: "text", text: error.message }] },
      });
    }
  }
  if (request.id !== undefined) {
    send({ jsonrpc: "2.0", id: request.id, error: { code: -32601, message: `不支持的方法：${request.method}` } });
  }
}

let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", async (chunk) => {
  input += chunk;
  const lines = input.split("\n");
  input = lines.pop() || "";
  for (const line of lines) {
    if (line.trim()) await handleLine(line);
  }
});
