/** 按行读取 UTF-8 响应，兼容换行和汉字被分到不同网络分片的情况。 */
export async function* readTextLines(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let finished = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        pending += decoder.decode();
        if (pending) yield pending.replace(/\r$/, "");
        return;
      }
      const lines = (pending + decoder.decode(value, { stream: true })).split(
        "\n",
      );
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (line.length > 1_000_000) throw new Error("流式片段过长。");
        yield line.replace(/\r$/, "");
      }
      if (pending.length > 1_000_000) throw new Error("流式片段过长。");
    }
  } finally {
    if (!finished) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
