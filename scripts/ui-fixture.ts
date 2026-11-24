/** Local browser acceptance fixture. Own temporary database, ephemeral real SIWE signatures; no application auth bypass. */
import { config } from "dotenv";
config({ path: ".env.local" });
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { db, closeDatabase } from "../server/db";
import { seedTemplates } from "../server/services/templates/templates";
import { seedThemes } from "../server/services/templates/themes";
import { startCollaboration } from "../server/collaboration/server";
import { createResume } from "../features/resume/model/model";
import { audit } from "../server/db/schema";

const original = new URL(process.env.DATABASE_URL || "");
if (!["127.0.0.1", "localhost"].includes(original.hostname))
  throw Error("UI fixture requires a LOCAL development PostgreSQL server");
const control = new Pool({ connectionString: original.toString() }),
  name = "moge_ui_" + Date.now(),
  webPort = Number(process.env.MOGE_FIXTURE_WEB_PORT || 3002),
  authPort = Number(process.env.MOGE_FIXTURE_AUTH_PORT || 3003),
  collabPort = Number(process.env.MOGE_FIXTURE_COLLAB_PORT || 12349),
  origin = `http://localhost:${webPort}`;
const wallets = {
  owner: privateKeyToAccount(generatePrivateKey()),
  peer: privateKeyToAccount(generatePrivateKey()),
};
let child: ChildProcess | undefined,
  collab: Awaited<ReturnType<typeof startCollaboration>> | undefined;
const sessions = new Map<string, string>();
const bootstrap = createServer((req, res) => {
  const role = new URL(req.url || "/", "http://localhost:3003").pathname.slice(
    1,
  );
  const cookie = sessions.get(role);
  if (!cookie) {
    res.writeHead(404);
    res.end("Local test fixture only");
    return;
  }
  res.writeHead(302, {
    "Set-Cookie": cookie + "; Path=/; HttpOnly; SameSite=Lax",
    Location: origin + (role === "owner" ? "/account" : "/c/" + editToken),
    "Cache-Control": "no-store",
  });
  res.end();
});
let editToken = "";
async function request(
  path: string,
  method = "GET",
  value?: unknown,
  cookie = "",
) {
  const r = await fetch(origin + "/api/platform/" + path, {
    method,
    headers: { origin, cookie, "Content-Type": "application/json" },
    body: value === undefined ? undefined : JSON.stringify(value),
  });
  const data = await r.json();
  if (!r.ok) throw Error(path + ": " + JSON.stringify(data));
  return { r, data };
}
async function main() {
  await control.query("CREATE DATABASE " + name);
  const temp = new URL(original);
  temp.pathname = "/" + name;
  process.env.DATABASE_URL = temp.toString();
  process.env.DATABASE_SSL = "false";
  process.env.APP_ORIGIN = origin;
  process.env.ADMIN_WALLET = wallets.owner.address;
  process.env.COLLAB_SECRET = randomBytes(32).toString("hex");
  process.env.ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.COLLAB_PUBLIC_URL = `ws://localhost:${collabPort}`;
  const pool = new Pool({ connectionString: temp.toString() });
  await migrate(drizzle(pool), { migrationsFolder: "server/db/migrations" });
  await pool.end();
  await seedThemes();
  await seedTemplates();
  collab = await startCollaboration(collabPort);
  child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(webPort),
    ],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_PUBLIC_REOWN_PROJECT_ID: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    },
  );
  child.stdout?.on("data", () => {});
  child.stderr?.on("data", (d) => {
    const text = String(d);
    if (!text.includes("Warning:")) process.stderr.write(text);
  });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(origin + "/api/platform/status");
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!ready) throw Error("Fixture Web server did not start");
  for (const [role, wallet] of Object.entries(wallets)) {
    const { data: c } = await request("auth/challenge", "POST");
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
    const { r } = await request("auth/verify", "POST", {
      id: c.id,
      message,
      signature: await wallet.signMessage({ message }),
    });
    sessions.set(role, r.headers.get("set-cookie")!.split(";")[0]);
  }
  await db()
    .insert(audit)
    .values(
      Array.from({ length: 35 }, (_, i) => ({
        actor: wallets.owner.address,
        action: "acceptance.grid",
        target: `grid-fixture-${String(i).padStart(2, "0")}`,
      })),
    );
  const cookie = sessions.get("owner")!;
  const { data: created } = await request(
    "resumes",
    "POST",
    {
      resume: createResume(
        undefined,
        "# 协作验收示例\n\n## 工作经历\n- **项目成果**：让准备更有条理。\n",
      ),
    },
    cookie,
  );
  const { data: edit } = await request(
    "resumes/" + created.id + "/shares",
    "POST",
    { mode: "edit", enabled: true, pdf: false },
    cookie,
  );
  editToken = edit.token;
  await request(
    "resumes/" + created.id + "/shares",
    "POST",
    { mode: "preview", enabled: true, pdf: true, publish: true },
    cookie,
  );
  await new Promise<void>((r) => bootstrap.listen(authPort, "127.0.0.1", r));
  console.log("LOCAL UI TEST FIXTURE READY");
  console.log(`Owner/admin: http://localhost:${authPort}/owner`);
  console.log(`Peer: http://localhost:${authPort}/peer`);
  // 输出云端原稿的当前编辑地址。
  console.log("Cloud editor: " + origin + "/editor-v2/" + created.id);
  console.log(
    "No real wallet or AI/payment credentials. Stop with Ctrl+C to remove only this temporary database.",
  );
}
let cleaning = false;
async function cleanup() {
  if (cleaning) return;
  cleaning = true;
  bootstrap.closeAllConnections();
  bootstrap.close();
  if (
    child &&
    !child.killed &&
    child.exitCode === null &&
    child.signalCode === null
  ) {
    child.kill("SIGTERM");
    await new Promise<void>((r) => {
      child!.once("exit", () => r());
      setTimeout(r, 3000);
    });
  }
  await collab?.stop();
  await closeDatabase();
  await control.query("DROP DATABASE IF EXISTS " + name + " WITH (FORCE)");
  await control.end();
}
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    void cleanup().then(() => process.exit(0));
  });
main().catch(async (e) => {
  console.error(e instanceof Error ? e.message : "Fixture failed");
  await cleanup();
  process.exit(1);
});
