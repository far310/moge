import { ApiError } from "@/lib/http/platform-client";
import { readTextLines } from "@/lib/http/text-lines";

export const aiStreamType = "text/event-stream";

/** 浏览器只接收可见的回复片段、完成标识或安全的应用错误。 */
export type AIStreamEvent =
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; message: string; status: number; code: string };

/** 请求行内 AI 并逐步更新预览，仅在收到完整结束标识后返回可应用结果。 */
export async function streamInlineAI(
  value: object,
  signal: AbortSignal,
  onUpdate: (text: string) => void,
) {
  const response = await fetch("/api/platform/ai", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: aiStreamType },
    body: JSON.stringify(value),
    signal,
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes(aiStreamType)
  ) {
    const data = await response.json().catch(() => null);
    if (!response.ok)
      throw new ApiError(
        data?.message || "AI 调用失败。",
        data?.code || "FAILED",
        response.status,
      );
    // 滚动部署时，仍可读取只支持 JSON 的旧服务响应。
    if (typeof data?.text === "string" && data.text.trim()) return data.text;
    throw new Error("AI 没有返回有效内容，请重试。");
  }
  if (!response.body) throw new Error("无法读取 AI 响应，请重试。");

  let text = "";
  for await (const line of readTextLines(response.body)) {
    if (!line.startsWith("data:")) continue;
    const event: AIStreamEvent = JSON.parse(line.slice(5).trim());
    if (event.type === "error")
      throw new ApiError(event.message, event.code, event.status);
    if (event.type === "done" && text.trim()) return text;
    if (event.type === "delta" && typeof event.text === "string") {
      text += event.text;
      onUpdate(text);
    }
  }
  throw new Error("AI 回复未完整接收，请重试。");
}
