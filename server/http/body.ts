import { requireThat, Problem } from "./problem";
/** 解析请求 JSON，对字节数超限或内容无效的请求返回业务错误。 */
export async function body(request: Request, limit = 2_000_000) {
  const txt = await request.text();
  requireThat(Buffer.byteLength(txt) < limit, 413, "请求内容过大");
  try {
    return JSON.parse(txt);
  } catch {
    throw new Problem(400, "请求格式无效");
  }
}
