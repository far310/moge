import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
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
export function requireThat(
  value: unknown,
  status: number,
  message: string,
  code?: string,
): asserts value {
  if (!value) throw new Problem(status, message, code);
}
export const hash = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export function key() {
  const k = process.env.ENCRYPTION_KEY;
  requireThat(
    k && Buffer.from(k, "hex").length === 32,
    503,
    "服务端加密密钥未配置",
  );
  return Buffer.from(k, "hex");
}
export function encrypt(value: string) {
  if (!value) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    data.toString("hex"),
  ].join(".");
}
export function decrypt(value: string) {
  if (!value) return "";
  const [iv, tag, data] = value.split(".");
  const cipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "hex"));
  cipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([
    cipher.update(Buffer.from(data, "hex")),
    cipher.final(),
  ]).toString("utf8");
}
export const shanghaiDay = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export function isAdmin(wallet: string) {
  return (
    !!process.env.ADMIN_WALLET &&
    wallet.toLowerCase() === process.env.ADMIN_WALLET.toLowerCase()
  );
}
export function platformOrigin() {
  return new URL(process.env.APP_ORIGIN || "http://127.0.0.1:3000").origin;
}
export function assertOrigin(request: Request) {
  requireThat(
    matchesPlatformOrigin(request.headers.get("origin")),
    403,
    "请求来源不匹配",
  );
}
export function matchesPlatformOrigin(origin: string | null) {
  const expected = platformOrigin();
  if (origin === expected) return true;
  if (!origin || process.env.NODE_ENV === "production") return false;
  try {
    const actual = new URL(origin);
    const configured = new URL(expected);
    const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
    return (
      actual.origin === origin &&
      loopback.has(actual.hostname) &&
      loopback.has(configured.hostname) &&
      actual.protocol === configured.protocol &&
      actual.port === configured.port
    );
  } catch {
    return false;
  }
}
export async function body(request: Request, limit = 2_000_000) {
  const txt = await request.text();
  requireThat(Buffer.byteLength(txt) < limit, 413, "请求内容过大");
  try {
    return JSON.parse(txt);
  } catch {
    throw new Problem(400, "请求格式无效");
  }
}
export const bytesOf = (value: unknown) =>
  Buffer.byteLength(JSON.stringify(value));
