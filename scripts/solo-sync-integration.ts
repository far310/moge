/** Uses only its own temporary local database; no collaboration server is started. */
import { config } from "dotenv";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { GET, POST } from "../app/api/platform/[...path]/route";
import { db, closeDatabase } from "../server/db";
import {
  configs,
  documents,
  leases,
  sessions,
  users,
  versions,
} from "../server/db/schema";
import { hash } from "@/server/security/crypto";
import { createCloud, materialize } from "../server/services/resume/documents";
import { hasEditSharing } from "../server/services/resume/document-sync";
import { setShare } from "../server/services/sharing/sharing";
import { createResume } from "../features/resume/model/model";
import { configSchema } from "../features/admin/settings/schema";

config({ path: ".env.local", quiet: true });
const originalURL = new URL(process.env.DATABASE_URL || "");
assert(
  ["127.0.0.1", "localhost"].includes(originalURL.hostname),
  "Solo integration tests require local PostgreSQL",
);
const databaseName = "moge_solo_test_" + randomUUID().replaceAll("-", "");
const control = new Pool({ connectionString: originalURL.toString() });
const origin = "http://127.0.0.1:3000";
let created = false;

async function request(
  path: string,
  method = "GET",
  value?: unknown,
  cookie = "owner",
  expected = 200,
  requestOrigin = origin,
) {
  const response = await (method === "GET" ? GET : POST)(
    new Request(origin + "/api/platform/" + path, {
      method,
      headers: {
        Origin: requestOrigin,
        Cookie: cookie ? "moge_session=" + cookie : "",
        "Content-Type": "application/json",
      },
      body: value === undefined ? undefined : JSON.stringify(value),
    }),
    { params: Promise.resolve({ path: path.split("/") }) },
  );
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data));
  return data;
}
const encode = (value: Uint8Array) => Buffer.from(value).toString("base64");
function payload(doc: Y.Doc, epoch = 1, vector?: Uint8Array) {
  return {
    epoch,
    update: encode(Y.encodeStateAsUpdate(doc, vector)),
    vector: encode(Y.encodeStateVector(doc)),
  };
}
function firstText(doc: Y.Doc) {
  return (doc.getXmlFragment("default").get(0) as Y.XmlElement).get(
    0,
  ) as Y.XmlText;
}

async function main() {
  await control.query("CREATE DATABASE " + databaseName);
  created = true;
  const temporaryURL = new URL(originalURL);
  temporaryURL.pathname = "/" + databaseName;
  process.env.DATABASE_URL = temporaryURL.toString();
  process.env.DATABASE_SSL = "false";
  process.env.APP_ORIGIN = origin;
  process.env.COLLAB_SECRET = "";
  process.env.COLLAB_PUBLIC_URL = "";
  process.env.NEXT_PUBLIC_COLLAB_URL = "";
  const migrationPool = new Pool({ connectionString: temporaryURL.toString() });
  try {
    await migrate(drizzle(migrationPool), {
      migrationsFolder: "server/db/migrations",
    });
  } finally {
    await migrationPool.end();
  }
  const [owner, stranger] = await db()
    .insert(users)
    .values([
      { wallet: "0x1111111111111111111111111111111111111111" },
      { wallet: "0x2222222222222222222222222222222222222222" },
    ])
    .returning();
  await db()
    .insert(sessions)
    .values([
      {
        id: hash("owner"),
        userId: owner.id,
        expiresAt: new Date(Date.now() + 60000),
      },
      {
        id: hash("stranger"),
        userId: stranger.id,
        expiresAt: new Date(Date.now() + 60000),
      },
    ]);
  const row = await createCloud(
    owner,
    createResume("单人保存", "# 原稿\n\n工作经历。"),
  );
  const path = "resumes/" + row.id;
  const status = await request("status");
  assert.equal(status.collaboration, false);
  const initial = await request(path);
  assert.equal(initial.collaborative, false);
  assert.equal(initial.epoch, 1);
  assert(initial.state);
  const doc = new Y.Doc();
  const other = new Y.Doc();
  try {
    Y.applyUpdate(doc, Buffer.from(initial.state, "base64"));
    Y.applyUpdate(other, Buffer.from(initial.state, "base64"));
    const initialVector = Y.encodeStateVector(doc);
    firstText(doc).insert(0, "已保存");
    const saved = await request(
      path + "/sync",
      "POST",
      payload(doc, 1, initialVector),
    );
    assert.equal(saved.revision, initial.revision + 1);
    let loaded = await materialize(row.id);
    assert.match(loaded.resume.markdown, /已保存原稿/);
    loaded.doc.destroy();
    const unchanged = await request(path + "/sync", "POST", payload(doc));
    assert.equal(unchanged.revision, saved.revision);
    assert.equal((await db().select().from(versions)).length, 1);
    console.log(
      "PASS HTTP load and durable save without collaboration configuration; retries preserve revision",
    );

    firstText(doc).delete(0, 1);
    const deletion = await request(path + "/sync", "POST", payload(doc));
    assert.equal(deletion.revision, saved.revision + 1);
    firstText(doc).insert(0, "设备甲");
    other.getMap("meta").set("title", "设备乙改名");
    await Promise.all([
      request(path + "/sync", "POST", payload(doc)),
      request(path + "/sync", "POST", payload(other)),
    ]);
    const merged = await request(path + "/sync", "POST", payload(doc));
    Y.applyUpdate(doc, Buffer.from(merged.update, "base64"));
    assert.equal(doc.getMap("meta").get("title"), "设备乙改名");
    loaded = await materialize(row.id);
    assert.match(loaded.resume.markdown, /设备甲保存原稿/);
    assert.equal(loaded.resume.title, "设备乙改名");
    loaded.doc.destroy();
    console.log(
      "PASS deletion-only updates and concurrent device changes merge without whole-document replacement",
    );

    await request(path + "/sync", "POST", payload(doc), "", 401);
    await request(path + "/sync", "POST", payload(doc), "stranger", 403);
    await request(
      path + "/sync",
      "POST",
      payload(doc),
      "owner",
      403,
      "https://invalid.example",
    );
    await request(
      path + "/sync",
      "POST",
      { ...payload(doc), update: "AQ==" },
      "owner",
      400,
    );
    await request(
      path + "/sync",
      "POST",
      { ...payload(doc), vector: "AQ==" },
      "owner",
      400,
    );
    const invalid = new Y.Doc();
    Y.applyUpdate(invalid, Y.encodeStateAsUpdate(doc));
    invalid
      .getXmlFragment("default")
      .push([new Y.XmlElement("unsupportedNode")]);
    await request(path + "/sync", "POST", payload(invalid), "owner", 400);
    invalid.destroy();
    const afterInvalid = await request(path);
    assert.equal(afterInvalid.revision, merged.revision);

    await db()
      .insert(leases)
      .values({
        documentId: row.id,
        userId: owner.id,
        token: "test-lease",
        epoch: 1,
        expiresAt: new Date(Date.now() + 60000),
      });
    doc.getMap("meta").set("title", "被锁阻止的改名");
    const locked = await request(
      path + "/sync",
      "POST",
      payload(doc),
      "owner",
      409,
    );
    assert.equal(locked.code, "LEASE");
    await db().delete(leases).where(eq(leases.documentId, row.id));

    const [quota] = await db()
      .insert(configs)
      .values({
        value: configSchema.parse({ quotas: { freeMB: 0.001 } }),
        published: true,
      })
      .returning();
    const adminWallet = "0x9999999999999999999999999999999999999999";
    process.env.ADMIN_WALLET = adminWallet;
    const [admin] = await db()
      .insert(users)
      .values({ wallet: adminWallet })
      .returning();
    const adminRow = await createCloud(
      admin,
      createResume("管理员无限空间", "# 管理员\n\n" + "容量测试".repeat(5000)),
    );
    assert(adminRow.id);
    firstText(doc).insert(0, "容量测试".repeat(100));
    const full = await request(
      path + "/sync",
      "POST",
      payload(doc),
      "owner",
      409,
    );
    assert.equal(full.code, "QUOTA");
    await db().delete(configs).where(eq(configs.id, quota.id));
    const afterRejected = await request(path);
    assert.equal(afterRejected.revision, merged.revision);
    assert.equal(afterRejected.resume.title, "设备乙改名");
    console.log(
      "PASS session, owner, origin, schema, exclusive lease, quota checks and admin unlimited storage",
    );

    await setShare(owner, row.id, "preview", true, false, true);
    assert.equal(await hasEditSharing(row.id), false);
    const previewed = await request(path);
    assert.equal(previewed.collaborative, false);
    assert(previewed.state);
    await setShare(owner, row.id, "edit", true, false, false);
    assert.equal(await hasEditSharing(row.id), true);
    const shared = await request(path);
    assert.equal(shared.collaborative, true);
    assert.equal(shared.state, undefined);
    const stale = await request(
      path + "/sync",
      "POST",
      payload(doc),
      "owner",
      409,
    );
    assert.equal(stale.code, "EPOCH");
    const current = await materialize(row.id);
    const handoff = await request(
      path + "/sync",
      "POST",
      payload(current.doc, shared.epoch),
    );
    current.doc.destroy();
    assert.equal(handoff.collaborative, true);
    await setShare(owner, row.id, "edit", false, false, false);
    const soloAgain = await request(path);
    assert.equal(soloAgain.collaborative, false);
    assert(soloAgain.state);
    assert.equal((await db().select().from(documents)).length, 2);
    console.log(
      "PASS preview sharing stays solo; edit sharing changes transport and rejects stale epochs",
    );
    console.log(
      "ALL SOLO HTTP INTEGRATION CHECKS PASSED (temporary PostgreSQL; no collaboration service)",
    );
  } finally {
    doc.destroy();
    other.destroy();
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
    if (created)
      await control.query("DROP DATABASE " + databaseName + " WITH (FORCE)");
    await control.end();
  });
