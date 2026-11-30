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
    if (data === "[DONE]") {
      done = true;
      break;
    }
    const event = JSON.parse(data);
    requireThat(!event.error, 502, "AI 服务中断，请重试。");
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
    "AI 回复未完整生成，请重试或缩小处理范围。",
  );
  return {
    choices: [{ message: { content: output }, finish_reason: finishReason }],
    usage,
  };
}
