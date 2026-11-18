import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { requireThat } from "@/server/http/problem";
/** 计算 SHA-256 摘要，用于凭据和幂等键。 */
export const hash = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
/** 生成不可预测的会话或分享凭据。 */
export const token = () => randomBytes(32).toString("base64url");
/** 读取并验证服务端 AES-256 密钥。 */
export function key() {
  const k = process.env.ENCRYPTION_KEY;
  requireThat(
    k && Buffer.from(k, "hex").length === 32,
    503,
    "服务端加密密钥未配置",
  );
  return Buffer.from(k, "hex");
}
/** 将敏感配置加密为 IV、认证标签和密文组成的字符串。 */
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
/** 解密 AES-GCM 配置；空值保持为空。 */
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
