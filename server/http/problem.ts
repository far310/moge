/** 统一表示可返回给客户端的业务错误。 */
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "REQUEST_FAILED",
    public detail?: unknown,
  ) {
    super(message);
  }
}
/** 断言请求前置条件；失败时抛出带 HTTP 状态的业务错误。 */
export function requireThat(
  value: unknown,
  status: number,
  message: string,
  code?: string,
): asserts value {
  if (!value) throw new Problem(status, message, code);
}
