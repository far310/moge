/** Real container acceptance against an isolated, temporary LOCAL database. */
import { config } from "dotenv";
config({ path: ".env.local" });
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { createResume } from "../features/resume/model/model";

const original = new URL(process.env.DATABASE_URL || "");
assert(
  ["127.0.0.1", "localhost"].includes(original.hostname),
  "Requires LOCAL PostgreSQL",
);
const name = "moge_deploy_" + Date.now();
const project = name.replaceAll("_", "-");
const control = new Pool({ connectionString: original.toString() });
const wallet = privateKeyToAccount(generatePrivateKey());
const origin = "http://localhost:3004";
let envFile = "",
  tempDir = "",
  created = false;
let provider: HocuspocusProvider | undefined;
let temporaryDatabase: Pool | undefined;

async function command(args: string[], capture = false) {
  return new Promise<string>((resolve, reject) => {
    let output = "";
    const child = spawn("docker", args, {
      stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
    });
    child.stdout?.on("data", (data) => {
      output += String(data);
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve(output) : reject(Error("Docker command failed")),
    );
  });
}
function compose(args: string[]) {
  return command([
    "compose",
    "--project-name",
    project,
    "--env-file",
    envFile,
    "-f",
    "compose.production.yaml",
    ...args,
  ]);
}
async function api(path: string, value?: unknown, cookie = "") {
  const response = await fetch(origin + "/api/platform/" + path, {
    method: value === undefined ? "GET" : "POST",
    headers: { origin, cookie, "Content-Type": "application/json" },
    body: value === undefined ? undefined : JSON.stringify(value),
  });
  assert(response.ok, `API ${path} failed (${response.status})`);
  return { response, value: await response.json() };
}
async function until(predicate: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 15000;
  while (!(await predicate())) {
    assert(Date.now() < deadline, "Timed out waiting for deployment state");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
async function main() {
  try {
    await control.query("CREATE DATABASE " + name);
    created = true;
    const temp = new URL(original);
    temp.pathname = "/" + name;
    temporaryDatabase = new Pool({ connectionString: temp.toString() });
    temp.hostname = "host.docker.internal";
    tempDir = await mkdtemp(join(tmpdir(), "moge-deploy-"));
    envFile = join(tempDir, "smoke.env");
    await writeFile(
      envFile,
      Object.entries({
        DATABASE_URL: temp.toString(),
        DATABASE_SSL: "false",
        APP_ORIGIN: origin,
        NEXT_PUBLIC_APP_ORIGIN: origin,
        NEXT_PUBLIC_REOWN_PROJECT_ID: "",
        ADMIN_WALLET: wallet.address,
        ENCRYPTION_KEY: randomBytes(32).toString("hex"),
        COLLAB_SECRET: randomBytes(32).toString("hex"),
        COLLAB_PUBLIC_URL: "ws://localhost:12350",
        MOGE_ENV_FILE: envFile,
        MOGE_IMAGE_TAG: process.env.MOGE_IMAGE_TAG || "smoke",
        MOGE_WEB_PORT: "3004",
        MOGE_COLLAB_PORT: "12350",
      })
        .map(([key, value]) => `${key}='${value.replaceAll("'", "\\'")}'`)
        .join("\n") + "\n",
      { mode: 0o600 },
    );
    await compose([
      "up",
      "--detach",
      "--no-build",
      "--wait",
      "--wait-timeout",
      "90",
    ]);
    const health = await fetch(origin + "/api/health");
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ready: true });
    await temporaryDatabase.query(
      "ALTER TABLE moge.users RENAME TO temporarily_unavailable_users",
    );
    const unavailable = await fetch(origin + "/api/health");
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { ready: false });
    await temporaryDatabase.query(
      "ALTER TABLE moge.temporarily_unavailable_users RENAME TO users",
    );
    assert.equal((await fetch(origin + "/api/health")).status, 200);
    const { rows: templates } = await temporaryDatabase.query(
      "SELECT id FROM moge.templates ORDER BY id",
    );
    assert(templates.length > 0);
    await temporaryDatabase.query(
      "UPDATE moge.templates SET draft = jsonb_set(draft, '{name}', '\"部署验收保留的草稿\"') WHERE id = $1",
      [templates[0].id],
    );
    await compose(["run", "--rm", "--no-deps", "migrate"]);
    const { rows: preserved } = await temporaryDatabase.query(
      "SELECT draft->>'name' AS name FROM moge.templates WHERE id = $1",
      [templates[0].id],
    );
    assert.equal(preserved[0].name, "部署验收保留的草稿");
    await compose([
      "exec",
      "-T",
      "web",
      "node",
      "-e",
      "if(process.getuid()===0||require('node:fs').existsSync('/app/.env.local'))process.exit(1)",
    ]);
    console.log(
      "PASS migration-gated startup, readiness 200/503/recovery, idempotent seeds, non-root runtime and secret-file exclusion",
    );
    const { value: challenge } = await api("auth/challenge", {});
    const message = createSiweMessage({
      address: wallet.address,
      chainId: 8453,
      domain: challenge.domain,
      uri: challenge.uri,
      nonce: challenge.nonce,
      version: "1",
      issuedAt: new Date(challenge.issuedAt),
      expirationTime: new Date(challenge.expirationTime),
    });
    const { response } = await api("auth/verify", {
      id: challenge.id,
      message,
      signature: await wallet.signMessage({ message }),
    });
    const cookie = response.headers.get("set-cookie")!.split(";")[0];
    const { value: createdResume } = await api(
      "resumes",
      { resume: createResume(undefined, "# 容器简历") },
      cookie,
    );
    const { value: access } = await api(
      "resumes/" + createdResume.id + "/join",
      {},
      cookie,
    );
    const doc = new Y.Doc();
    provider = new HocuspocusProvider({
      url: access.url,
      name: access.room,
      token: access.token,
      document: doc,
    });
    await until(() => !!provider?.synced);
    assert(doc.getXmlFragment("default").length > 0);
    const heading = doc.getXmlFragment("default").get(0) as Y.XmlElement;
    const text = heading.get(0) as Y.XmlText;
    text.insert(0, "容器持久化验证");
    await until(async () =>
      (
        await api("resumes/" + createdResume.id, undefined, cookie)
      ).value.resume.markdown.includes("容器持久化验证"),
    );
    provider.destroy();
    provider = undefined;
    doc.destroy();
    console.log(
      "PASS signed wallet API and actual container WebSocket persistence",
    );
    await compose(["stop", "--timeout", "15", "worker", "collaboration"]);
    for (const service of ["worker", "collaboration"]) {
      const code = await command(
        [
          "inspect",
          "--format",
          "{{.State.ExitCode}}",
          `${project}-${service}-1`,
        ],
        true,
      );
      assert.equal(code.trim(), "0", service + " must stop gracefully");
    }
    console.log("PASS worker and collaboration graceful shutdown");
    console.log("DEPLOYMENT SMOKE PASSED (temporary local resources only)");
  } finally {
    provider?.destroy();
    if (envFile) await compose(["down", "--remove-orphans"]).catch(() => {});
    await temporaryDatabase?.end();
    if (created)
      await control.query("DROP DATABASE IF EXISTS " + name + " WITH (FORCE)");
    await control.end();
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  }
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Deployment test failed",
  );
  process.exitCode = 1;
});
