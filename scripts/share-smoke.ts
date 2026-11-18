/** Exercise the running local Next server with a disposable signed wallet. */
import { config } from "dotenv";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { createResume } from "../features/resume/model/model";
config({ path: ".env.local", quiet: true });
const origin = process.env.MOGE_BASE_URL || "http://127.0.0.1:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
  throw Error("Local server only");
const wallet = privateKeyToAccount(generatePrivateKey());
let cookie = "",
  documentId = "";
async function request(
  path: string,
  method = "GET",
  body?: unknown,
  expectedStatus = 200,
  anonymous = false,
) {
  const response = await fetch(origin + "/api/platform/" + path, {
    method,
    headers: {
      origin,
      cookie: anonymous ? "" : cookie,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = await response.json();
  console.log(
    method,
    path.replace(/share\/[\w-]+/, "share/[token]"),
    response.status,
    response.ok ? "OK" : value.message,
  );
  if (response.status !== expectedStatus)
    throw Error("Request failed: " + path.split("/")[0]);
  return { response, value };
}
async function main() {
  try {
    const { value: c } = await request("auth/challenge", "POST");
    const message = createSiweMessage({
      address: wallet.address,
      chainId: 8453,
      domain: c.domain,
      uri: c.uri,
      nonce: c.nonce,
      version: "1",
      issuedAt: new Date(c.issuedAt),
      expirationTime: new Date(c.expirationTime),
    });
    const login = await request("auth/verify", "POST", {
      id: c.id,
      message,
      signature: await wallet.signMessage({ message }),
    });
    cookie = login.response.headers.get("set-cookie")!.split(";")[0];
    const resume = createResume(
      "本地分享自动验收",
      "# 自动验收\n\nicon:email 只包含测试内容",
    );
    const claim = await request("claims", "POST", { resume, choice: "copy" });
    documentId = claim.value.id;
    const shared = await request("resumes/" + documentId + "/shares", "POST", {
      mode: "preview",
      enabled: true,
      publish: true,
      pdf: false,
      snapshot: resume,
    });
    if (!/^[A-Za-z0-9]{5}$/.test(shared.value.shortCode))
      throw Error("Invalid short code");
    const sharePath = "share/" + shared.value.shortCode;
    const legacyPath = "share/" + shared.value.token;
    await request(legacyPath, "GET", undefined, 200, true);
    const published = await request(sharePath, "GET", undefined, 200, true);
    if (published.value.resume.markdown !== resume.markdown)
      throw Error("Snapshot differs");
    const updated = {
      ...resume,
      markdown: resume.markdown + "\n\n更新后的公开版本",
    };
    const changed = await request("resumes/" + documentId + "/shares", "POST", {
      mode: "preview",
      enabled: true,
      publish: true,
      pdf: true,
      snapshot: updated,
    });
    if (
      changed.value.token !== shared.value.token ||
      changed.value.shortCode !== shared.value.shortCode
    )
      throw Error("Share URL changed");
    const republished = await request(sharePath, "GET", undefined, 200, true);
    if (
      republished.value.resume.markdown !== updated.markdown ||
      !republished.value.pdf
    )
      throw Error("Updated snapshot differs");
    await request("resumes/" + documentId + "/shares", "POST", {
      mode: "preview",
      enabled: false,
    });
    await request(sharePath, "GET", undefined, 404, true);
    await request(legacyPath, "GET", undefined, 404, true);
    const reopened = await request(
      "resumes/" + documentId + "/shares",
      "POST",
      { mode: "preview", enabled: true },
    );
    if (
      reopened.value.token !== shared.value.token ||
      reopened.value.shortCode !== shared.value.shortCode
    )
      throw Error("Reopened URL changed");
    await request(sharePath, "GET", undefined, 200, true);
    console.log("PASS running Next server local sharing");
  } finally {
    if (documentId) await request("resumes/" + documentId, "DELETE");
    if (cookie) await request("auth/logout", "POST");
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
