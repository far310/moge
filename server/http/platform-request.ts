import { z } from "zod";

/** 解析后的平台请求；同一请求在各业务路由间共享。 */
export type PlatformRequest = {
  request: Request;
  path: string[];
  route: string;
  method: string;
  url: URL;
  share?: string;
};

/** 平台路由共享的 ID 和文本长度限制。 */
export const uuid = z.string().uuid(),
  str = z.string().max(200000);
/** 生成平台 JSON 响应，禁止中间缓存存储私有数据。 */
export const json = (value: unknown, status = 200, headers?: HeadersInit) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
