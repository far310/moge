import { readTextLines } from "@/lib/http/text-lines";
import { requireThat } from "@/server/http/problem";

/** 读取兼容 OpenAI 的 SSE，只转发正文，不转发推理过程和第三方错误。 */
export async function readAICompletion(
  body: ReadableStream<Uint8Array>,
  onChunk: (text: string) => void,
) {
  let output = "";
  let finishReason: string | undefined;
  let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
  let done = false;
  for await (const line of readTextLines(body)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    // 服务商可能发送空的心跳事件，继续等待正文或结束标记。
    if (!data) continue;
    if (data === "[DONE]") {
      done = true;
      break;
    }
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      requireThat(false, 502, "AI 服务返回了无效的流式数据，本次不扣账户次数。", "AI_RESPONSE_INVALID");
    }
    requireThat(event && typeof event === "object" && !Array.isArray(event), 502,
      "AI 服务返回了无效的流式数据，本次不扣账户次数。", "AI_RESPONSE_INVALID");
    requireThat(!event.error, 502, "AI 服务中断，请重试。", "AI_STREAM_INCOMPLETE");
    const choice = event.choices?.[0];
    if (typeof choice?.finish_reason === "string")
      finishReason = choice.finish_reason;
    if (event.usage) usage = event.usage;
    const delta = choice?.delta?.content;
    if (typeof delta === "string" && delta) {
      output += delta;
      requireThat(
        output.length <= 150_000,
        502,
        "AI 返回内容过长，请缩小处理范围。",
      );
      onChunk(delta);
    }
  }
  requireThat(
    finishReason === "stop" || (done && finishReason === undefined),
    502,
    finishReason === "length"
      ? "AI 输出达到服务配置上限，本次不扣账户次数。请提高后台对应任务的输出 Token 上限。"
      : "AI 回复传输中断，本次不扣账户次数，请重试。",
    finishReason === "length" ? "AI_OUTPUT_LIMIT" : "AI_STREAM_INCOMPLETE",
  );
  return {
    choices: [{ message: { content: output }, finish_reason: finishReason }],
    usage,
  };
}
