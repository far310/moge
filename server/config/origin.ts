/** 返回服务端用于校验请求来源的标准 origin。 */
export function platformOrigin() {
  return new URL(process.env.APP_ORIGIN || "http://127.0.0.1:3000").origin;
}
