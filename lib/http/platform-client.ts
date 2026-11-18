/** 平台 API 请求失败时保留响应状态码和业务错误码。 */
export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
  ) {
    super(message);
  }
}
/** 调用同源平台 API，自动编码 JSON 或直接发送 FormData。 */
export async function api<T = unknown>(
  path: string,
  method = "GET",
  value?: unknown,
): Promise<T> {
  const response = await fetch("/api/platform/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers:
      value instanceof FormData
        ? undefined
        : value === undefined
          ? undefined
          : { "Content-Type": "application/json" },
    body:
      value instanceof FormData
        ? value
        : value === undefined
          ? undefined
          : JSON.stringify(value),
  });
  const data = await response.json();
  if (!response.ok)
    throw new ApiError(
      data.message || "请求失败",
      data.code || "FAILED",
      response.status,
    );
  return data as T;
}
