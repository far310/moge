import { decrypt } from "@/server/security/crypto";
/** Destructive only to its own randomly named, temporary LOCAL database. No production auth bypass. */
import { config } from "dotenv";
config({ path: ".env.local" });
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { eq, and } from "drizzle-orm";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { encodeEventTopics, encodeAbiParameters, erc20Abi, toHex } from "viem";
import * as Y from "yjs";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { GET, POST, PATCH, DELETE } from "../app/api/platform/[...path]/route";
import { GET as getTemplateCover } from "../app/api/templates/[id]/cover/route";
import { db, closeDatabase } from "../server/db";
import {
  users,
  documents,
  orders,
  shares,
  aiJobs,
  templateRows,
  configs,
  events,
  eventTotals,
  audit,
} from "../server/db/schema";
import { appearanceSchema, createResume } from "../features/resume/model/model";
import { startCollaboration } from "../server/collaboration/server";
import { materialize } from "../server/services/resume/documents";
import { publishedTemplates, seedTemplates } from "../server/services/templates/templates";
import { seedThemes } from "../server/services/templates/themes";
import { readTextLines } from "@/lib/http/text-lines";

const origin = "http://127.0.0.1:3000";
const originalURL = new URL(process.env.DATABASE_URL || "");
assert(
  ["127.0.0.1", "localhost"].includes(originalURL.hostname),
  "Integration tests require a local PostgreSQL instance",
);
const dbName = "moge_test_" + Date.now();
const control = new Pool({ connectionString: originalURL.toString() });
const account = privateKeyToAccount(generatePrivateKey()),
  peer = privateKeyToAccount(generatePrivateKey()),
  stranger = privateKeyToAccount(generatePrivateKey());
let service: Awaited<ReturnType<typeof startCollaboration>> | undefined;
const providers: HocuspocusProvider[] = [];
let aiFailure = false,
  aiCalls = 0,
  receiptAmount = 1000000n,
  receiptWallet = account.address;
const recipient = "0x2222222222222222222222222222222222222222",
  coin = "0x1111111111111111111111111111111111111111",
  initialTxHash = ("0x" + "ab".repeat(32)) as "0x";
let txHash = initialTxHash;
let finishAIStream: (() => void) | undefined;
// 记录本地测试模型收到的消息，核对操作键实际选中的 Skill。
let aiExpansionOutput: string | undefined;
/** 记录模板真实请求的输出额度，验证独立配置进入服务调用。 */
let aiOutputLimit = 0;
let aiMessages: { role: string; content: string }[] = [];
const fixture = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/models") {
    res.end(JSON.stringify({ data: [{ id: "test-model" }] }));
    return;
  }
  if (req.url === "/chat/completions") {
    aiCalls++;
    const completionRequest = JSON.parse(raw);
    aiOutputLimit = completionRequest.max_tokens;
    aiMessages = completionRequest.messages;
    await new Promise((r) => setTimeout(r, 60));
    if (aiFailure) {
      res.statusCode = 503;
      res.end("{}");
      return;
    }
    // 等首段抵达调用方再完成，验证路由没有缓冲正文或转发推理内容。
    if (completionRequest.stream) {
      res.setHeader("Content-Type", "text/event-stream");
      // 模板请求在服务端收集 SSE，完整结构通过真实 Agent 编译后才返回前端。
      if (aiExpansionOutput !== undefined) {
        res.end("data: " + JSON.stringify({ choices: [{ delta: { content: aiExpansionOutput }, finish_reason: "stop" }], usage: { prompt_tokens: 30, completion_tokens: 10 } }) + "\n\ndata: [DONE]\n\n");
        return;
      }
      res.write('data: {"choices":[{"delta":{"reasoning_content":"private","content":"第一段"}}]}\r\n\r\n');
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 1500);
        finishAIStream = () => { clearTimeout(timeout); resolve(); };
      });
      finishAIStream = undefined;
      res.end('data: {"choices":[{"delta":{"content":"第二段"},"finish_reason":"stop"}],"usage":{"prompt_tokens":30,"completion_tokens":10}}\n\ndata: [DONE]\n\n');
      return;
    }
    res.end(
      JSON.stringify({
        choices: [{ message: { content: aiExpansionOutput ?? "TEST FIXTURE: suggestion" } }],
        usage: { prompt_tokens: 30, completion_tokens: 10 },
      }),
    );
    return;
  }
  const b = JSON.parse(raw),
    blockHash = "0x" + "cd".repeat(32);
  let result: unknown;
  switch (b.method) {
    case "eth_chainId":
      result = "0x2105";
      break;
    case "eth_blockNumber":
      result = "0x80";
      break;
    case "eth_call":
      result = b.params[0].data.startsWith("0x313ce567")
        ? encodeAbiParameters([{ type: "uint8" }], [6])
        : encodeAbiParameters([{ type: "string" }], ["USDC"]);
      break;
    case "eth_getBlockByNumber":
      result = {
        number: "0x64",
        hash: blockHash,
        timestamp: toHex(Math.floor(Date.now() / 1000) + 5),
        transactions: [],
        parentHash: blockHash,
        nonce: "0x0000000000000000",
        sha3Uncles: blockHash,
        logsBloom: "0x" + "00".repeat(256),
        transactionsRoot: blockHash,
        stateRoot: blockHash,
        receiptsRoot: blockHash,
        miner: recipient,
        difficulty: "0x0",
        totalDifficulty: "0x0",
        extraData: "0x",
        size: "0x1",
        gasLimit: "0x1000000",
        gasUsed: "0x1",
        uncles: [],
      };
      break;
    case "eth_getTransactionByHash":
      result = {
        hash: txHash,
        from: receiptWallet,
        to: coin,
        value: "0x0",
        gas: "0x100000",
        gasPrice: "0x1",
        input: "0x",
        nonce: "0x0",
        blockHash,
        blockNumber: "0x64",
        transactionIndex: "0x0",
        v: "0x1b",
        r: txHash,
        s: txHash,
        type: "0x0",
      };
      break;
    case "eth_getTransactionReceipt":
      result = {
        transactionHash: txHash,
        blockHash,
        blockNumber: "0x64",
        transactionIndex: "0x0",
        from: receiptWallet,
        to: coin,
        cumulativeGasUsed: "0x1",
        gasUsed: "0x1",
        contractAddress: null,
        status: "0x1",
        logsBloom: "0x" + "00".repeat(256),
        effectiveGasPrice: "0x1",
        type: "0x0",
        logs: [
          {
            address: coin,
            data: encodeAbiParameters([{ type: "uint256" }], [receiptAmount]),
            topics: encodeEventTopics({
              abi: erc20Abi,
              eventName: "Transfer",
              args: { from: receiptWallet, to: recipient },
            }),
            blockHash,
            blockNumber: "0x64",
            transactionHash: txHash,
            transactionIndex: "0x0",
            logIndex: "0x0",
            removed: false,
          },
        ],
      };
      break;
    default:
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: b.id,
          error: { code: -32601, message: "Unsupported test method" },
        }),
      );
      return;
  }
  res.end(JSON.stringify({ jsonrpc: "2.0", id: b.id, result }));
});
async function request(
  path: string,
  method = "GET",
  value?: unknown,
  cookie = "",
  expected = 200,
) {
  const req = new Request(origin + "/api/platform/" + path, {
    method,
    headers: { origin, cookie, "Content-Type": "application/json" },
    body: value === undefined ? undefined : JSON.stringify(value),
  });
  const handlers = { GET, POST, PATCH, DELETE };
  const handler = handlers[method as keyof typeof handlers];
  const response = await handler(req, {
    params: Promise.resolve({ path: path.split("?")[0].split("/") }),
  });
  const data = await response.json();
  assert.equal(
    response.status,
    expected,
    method + " " + path + ": " + JSON.stringify(data),
  );
  return { response, data };
}
async function login(a: typeof account) {
  const { data: c } = await request("auth/challenge", "POST");
  const message = createSiweMessage({
    address: a.address,
    chainId: 8453,
    domain: c.domain,
    uri: c.uri,
    nonce: c.nonce,
    version: "1",
    issuedAt: new Date(c.issuedAt),
    expirationTime: new Date(c.expirationTime),
  });
  const signature = await a.signMessage({ message });
  const result = await request("auth/verify", "POST", {
    id: c.id,
    message,
    signature,
  });
  await request(
    "auth/verify",
    "POST",
    { id: c.id, message, signature },
    "",
    401,
  );
  return {
    cookie: result.response.headers.get("set-cookie")!.split(";")[0],
    user: result.data.user,
  };
}
async function until(
  predicate: () => boolean | Promise<boolean>,
  label: string,
  timeout = 15000,
) {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeout) throw Error("Timed out: " + label);
    await new Promise((r) => setTimeout(r, 50));
  }
}
async function connect(cookie: string, id: string, share?: string) {
  const { data: j } = await request(
    "resumes/" + id + "/join" + (share ? "?share=" + share : ""),
    "POST",
    undefined,
    cookie,
  );
  const y = new Y.Doc();
  const p = new HocuspocusProvider({
    url: "ws://127.0.0.1:12347",
    name: j.room,
    document: y,
    token: j.token,
  });
  providers.push(p);
  await until(() => p.synced, "provider sync");
  return { doc: y, provider: p, join: j };
}
function firstText(doc: Y.Doc): Y.XmlText {
  const heading = doc.getXmlFragment("default").toArray()[0] as Y.XmlElement;
  return heading.toArray()[0] as Y.XmlText;
}
async function main() {
  await control.query("CREATE DATABASE " + dbName);
  const temp = new URL(originalURL);
  temp.pathname = "/" + dbName;
  process.env.DATABASE_URL = temp.toString();
  process.env.DATABASE_SSL = "false";
  process.env.ADMIN_WALLET = account.address;
  process.env.NEXT_PUBLIC_COLLAB_URL = "ws://127.0.0.1:12347";
  const migrationPool = new Pool({ connectionString: temp.toString() });
  await migrate(drizzle(migrationPool), {
    migrationsFolder: "server/db/migrations",
  });
  await migrationPool.end();
  await seedTemplates();
  await seedThemes();
  await new Promise<void>((r) => fixture.listen(12348, "127.0.0.1", r));
  await request("resumes", "GET", undefined, "", 401);
  const a = await login(account),
    b = await login(peer),
    c = await login(stranger);
  console.log(
    "PASS signed wallet sessions, nonce replay and anonymous rejection",
  );
  // 旧模板的详情会补齐关联版式，统一列表只返回真正的简历模板。
  const existingTemplate = (
    await request("admin/templates/fullstack", "GET", undefined, a.cookie)
  ).data;
  assert.equal(existingTemplate.draft.layout, "classic");
  const catalog = (
    await request("admin/templates?page=1&size=50", "GET", undefined, a.cookie)
  ).data;
  assert(catalog.rows.some((row: { id: string }) => row.id === "fullstack"));
  assert(!catalog.rows.some((row: { id: string }) => row.id === "moge"));
  console.log("PASS unified template list and legacy appearance fallback");
  const r = createResume(undefined, "# 张三\n\n## 工作经历\n- **真实成果**\n");
  const { title: _, ...untitled } = r;
  const { data: created } = await request(
    "resumes",
    "POST",
    { resume: untitled },
    a.cookie,
    201,
  );
  const id = created.id;
  const live = await request("resumes/" + id, "GET", undefined, a.cookie);
  assert.equal(live.data.resume.title, "张三");
  await request("resumes/" + id, "GET", undefined, b.cookie, 403);
  const local = createResume(undefined, "# 本地简历\n\n内容\n");
  assert.equal(
    (
      await request(
        "claims",
        "POST",
        { resume: local, choice: "inspect" },
        a.cookie,
      )
    ).data.status,
    "ready",
  );
  assert.deepEqual(
    (await request("claims", "GET", undefined, b.cookie)).data,
    [],
  );
  const claimed = await request(
    "claims",
    "POST",
    { resume: local, choice: "copy" },
    a.cookie,
  );
  assert.equal(
    (
      await request(
        "claims",
        "POST",
        { resume: local, choice: "copy" },
        a.cookie,
      )
    ).data.status,
    "skipped",
  );
  assert.equal(
    (await request("claims", "GET", undefined, a.cookie)).data[0].localId,
    local.id,
  );
  assert.deepEqual(
    (await request("claims", "GET", undefined, b.cookie)).data,
    [],
  );
  const changed = { ...local, markdown: "# 新的本地标题\n\n新内容" };
  assert.equal(
    (
      await request(
        "claims",
        "POST",
        { resume: changed, choice: "inspect" },
        a.cookie,
      )
    ).data.status,
    "conflict",
  );
  await request(
    "claims",
    "POST",
    { resume: changed, choice: "replace" },
    a.cookie,
  );
  assert.equal(
    (
      await request(
        "claims",
        "POST",
        { resume: changed, choice: "copy" },
        a.cookie,
      )
    ).data.status,
    "skipped",
  );
  assert(
    (
      await request(
        "resumes/" + claimed.data.id + "/history",
        "GET",
        undefined,
        a.cookie,
      )
    ).data.length > 0,
  );
  console.log(
    "PASS derived titles, private access, selected claims, conflict backup and retry idempotency",
  );
  const template = {
    id: "premium-test",
    name: "Test",
    role: "AI 应用工程师",
    category: "开发工程",
    // 发布和预览直接取模板版式，兼容旧字段但不依赖对应的样式记录。
    theme: "removed-preset",
    layout: "columns",
    css: "h2 { letter-spacing: 1px; }",
    sidebarWidth: 37,
    color: "#4f5ee8",
    description: "",
    markdown: "# 高级模板\n\n## 工作经历\n\n工作内容\n\n## 技能<!--resume:sidebar-->\n\n技能内容",
    premium: true,
    cover: "",
  };
  const appearance = appearanceSchema.parse({
    theme: template.theme, layout: template.layout, sidebarWidth: template.sidebarWidth,
    color: template.color, css: template.css, fontSize: 15, pagePadding: 52,
  });
  // 字典新增可用于草稿，停用只限制新用法，已经使用的模板照常保存。
  const roleEntry = { kind: "role", label: template.role };
  const categoryEntry = { kind: "category", label: "平台设计验收" };
  const initialDictionary = (await request("admin/template-dictionary", "GET", undefined, a.cookie)).data;
  assert(initialDictionary.some((entry: { kind: string; label: string }) => entry.kind === roleEntry.kind && entry.label === roleEntry.label));
  await request("admin/template-dictionary", "GET", undefined, b.cookie, 403);
  // 升级后，旧字典中的订单状态应出现在后台树的对应父节点下。
  const migratedDictionaryTree = (
    await request("admin/dictionary/tree", "GET", undefined, a.cookie)
  ).data;
  // 模板下拉框和后台字典树共用同一条可编辑词条，停用后不会回退到内置选项。
  const roleRoot = migratedDictionaryTree.find(
    (node: { key: string; parentId: string | null }) => node.key === "template.role" && node.parentId === null,
  );
  assert(roleRoot);
  const migratedRole = migratedDictionaryTree.find(
    (node: { parentId: string | null; value: string }) => node.parentId === roleRoot.id && node.value === roleEntry.label,
  );
  assert(migratedRole);
  await request("admin/dictionary/tree", "POST", { ...migratedRole, active: false }, a.cookie);
  const inactiveRole = (await request("admin/template-dictionary", "GET", undefined, a.cookie)).data;
  assert(!inactiveRole.some((entry: { kind: string; label: string; active: boolean }) =>
    entry.kind === "role" && entry.label === roleEntry.label && entry.active));
  await request("admin/dictionary/tree", "POST", migratedRole, a.cookie);
  const orderStatusRoot = migratedDictionaryTree.find(
    (node: { id: string; parentId: string | null; key: string }) =>
      node.parentId === null && node.key === "order.status",
  );
  assert(orderStatusRoot, "迁移后缺少订单状态字典");
  assert(
    migratedDictionaryTree.some(
      (node: { parentId: string | null; key: string; value: string }) =>
        node.parentId === orderStatusRoot.id &&
        node.key === "pending" &&
        node.value === "待支付",
    ),
    "旧字典词条未迁入树",
  );
  // 通用字典允许中文名称编码，并为仅由内置数据提供的分类创建停用覆盖记录。
  const systemDictionary = (await request("admin/dictionary", "GET", undefined, a.cookie)).data;
  const builtInCategory = systemDictionary.find((entry: { namespace: string; label: string }) => entry.namespace === "template.category" && entry.label === "销售与客户服务");
  assert(builtInCategory);
  await request("admin/dictionary", "POST", { namespace: "template.category", code: "销售与客户服务", label: "销售与客户服务", active: false }, a.cookie);
  const disabledBuiltIn = (await request("admin/dictionary", "GET", undefined, a.cookie)).data;
  assert.equal(disabledBuiltIn.find((entry: { namespace: string; code: string }) => entry.namespace === "template.category" && entry.code === "销售与客户服务")?.active, false);
  await request("admin/dictionary", "POST", { namespace: "template.category", code: "销售与客户服务", label: "销售与客户服务", active: true }, a.cookie);
  await request("admin/dictionary", "POST", { namespace: "template.category", code: "集成验证分类", label: "集成验证分类" }, a.cookie);
  await request("admin/dictionary", "POST", { namespace: "template.category", code: "集成验证分类已修改", label: "集成验证分类已修改", edit: true, previousCode: "集成验证分类" }, a.cookie);
  const addedSystemDictionary = (await request("admin/dictionary", "GET", undefined, a.cookie)).data;
  assert.equal(addedSystemDictionary.find((entry: { namespace: string; code: string }) => entry.namespace === "template.category" && entry.code === "集成验证分类")?.active, false);
  assert(addedSystemDictionary.some((entry: { namespace: string; code: string; label: string; active: boolean }) => entry.namespace === "template.category" && entry.code === "集成验证分类已修改" && entry.label === "集成验证分类已修改" && entry.active));
  // 统一树接口支持建根、建子项、编辑 JSON 属性和持久化同级排序。
  await request("admin/dictionary/tree", "POST", {
    parentId: null,
    key: "integration.dictionary",
    value: "集成验证字典",
    attributes: { scope: "integration" },
    active: true,
    sort: 90,
  }, a.cookie);
  let dictionaryTree = (await request("admin/dictionary/tree", "GET", undefined, a.cookie)).data;
  const dictionaryRoot = dictionaryTree.find((node: { key: string; parentId: string | null }) => node.key === "integration.dictionary" && node.parentId === null);
  assert(dictionaryRoot);
  await request("admin/dictionary/tree", "POST", {
    parentId: dictionaryRoot.id,
    key: "first",
    value: "第一项",
    attributes: { source: "before-edit" },
    active: true,
    sort: 0,
  }, a.cookie);
  await request("admin/dictionary/tree", "POST", {
    parentId: dictionaryRoot.id,
    key: "second",
    value: "第二项",
    attributes: {},
    active: true,
    sort: 1,
  }, a.cookie);
  dictionaryTree = (await request("admin/dictionary/tree", "GET", undefined, a.cookie)).data;
  const dictionaryChild = dictionaryTree.find((node: { key: string; parentId: string }) => node.key === "first" && node.parentId === dictionaryRoot.id);
  assert(dictionaryChild);
  await request("admin/dictionary/tree", "POST", {
    id: dictionaryChild.id,
    parentId: dictionaryRoot.id,
    key: "first",
    value: "修改后的第一项",
    attributes: { source: "after-edit" },
    active: true,
    sort: 0,
  }, a.cookie);
  const siblingIds = dictionaryTree.filter((node: { parentId: string | null }) => node.parentId === dictionaryRoot.id).map((node: { id: string }) => node.id).reverse();
  await request("admin/dictionary/tree", "POST", { parentId: dictionaryRoot.id, ids: siblingIds }, a.cookie);
  dictionaryTree = (await request("admin/dictionary/tree", "GET", undefined, a.cookie)).data;
  assert.deepEqual(dictionaryTree.filter((node: { parentId: string | null }) => node.parentId === dictionaryRoot.id).sort((x: { sort: number }, y: { sort: number }) => x.sort - y.sort).map((node: { id: string }) => node.id), siblingIds);
  assert((await request("admin/dictionary", "GET", undefined, a.cookie)).data.some((node: { namespace: string; code: string; label: string; metadata: Record<string, unknown> }) => node.namespace === "integration.dictionary" && node.code === "first" && node.label === "修改后的第一项" && node.metadata.source === "after-edit"));
  await request("admin/template-dictionary", "POST", categoryEntry, a.cookie);
  await request("admin/template-dictionary", "POST", categoryEntry, a.cookie, 409);
  template.category = categoryEntry.label;
  const legacyPosition = (await request("admin/templates/fullstack", "GET", undefined, a.cookie)).data.position;
  assert.equal(legacyPosition, 0);
  // 用仓库中的 JPEG 验证封面随草稿保存，并在发布后按原字节返回。
  const coverBytes = await readFile(new URL("../public/templates/sample-portrait.jpg", import.meta.url));
  const coverImage = coverBytes.toString("base64");
  await request(
    "admin/templates",
    "POST",
    { template: { ...template, appearance }, coverImage },
    a.cookie,
  );
  const savedTemplate = (await request("admin/templates/premium-test", "GET", undefined, a.cookie)).data;
  assert(savedTemplate.position > legacyPosition);
  // 旧主题已不存在时，双栏自定义外观仍统一展示为「自定义」。
  assert.equal(savedTemplate.draft.style, "自定义");
  assert.equal(savedTemplate.draft.coverImage, undefined);
  const coverRequest = new Request(origin + savedTemplate.draft.cover);
  const coverContext = { params: Promise.resolve({ id: template.id }) };
  assert.equal((await getTemplateCover(coverRequest, coverContext)).status, 404);
  await request("admin/template-dictionary", "POST", { ...categoryEntry, active: false }, a.cookie);
  await request("admin/templates", "POST", { template: { ...template, id: "disabled-category", appearance } }, a.cookie, 400);
  await request("admin/templates", "POST", { template: { ...template, appearance, cover: savedTemplate.draft.cover } }, a.cookie);
  const resavedTemplate = (await request("admin/templates/premium-test", "GET", undefined, a.cookie)).data;
  assert.equal(resavedTemplate.position, savedTemplate.position);
  await request("admin/templates/" + template.id, "POST", { active: true }, a.cookie);
  const coverResponse = await getTemplateCover(coverRequest, coverContext);
  assert.equal(coverResponse.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual(Buffer.from(await coverResponse.arrayBuffer()), coverBytes);
  console.log("PASS template dictionary rejects duplicates, preserves existing labels and appends new templates");
  // 直接发布要使用本次提交的两项字典值，而不是上一版草稿的值。
  await request("admin/templates", "POST", {
    template: { ...template, role: "产品设计师", category: "设计创意", appearance },
    publish: true,
    coverImage,
  }, a.cookie);
  const catalogEntry = (await publishedTemplates()).find((entry) => entry.id === template.id);
  assert(catalogEntry && "publishedTheme" in catalogEntry);
  assert.equal(catalogEntry.role, "产品设计师");
  assert.equal(catalogEntry.category, "设计创意");
  assert.deepEqual(catalogEntry.publishedTheme, { style: template.layout, css: template.css });
  assert.equal(catalogEntry.sidebarWidth, template.sidebarWidth);
  assert.equal(catalogEntry.markdown, template.markdown);
  assert.equal(catalogEntry.cover, savedTemplate.draft.cover);
  assert.equal("coverImage" in catalogEntry, false);
  assert.deepEqual(catalogEntry.publishedAppearance, appearance);
  await request(
    "resumes",
    "POST",
    { templateId: template.id },
    b.cookie,
    403,
  );
  // 使用独立测试账号核对新建简历的实际样式，再清理这次创建的简历。
  const strangerWallet = stranger.address.toLowerCase();
  await db().update(users).set({ vip: true }).where(eq(users.wallet, strangerWallet));
  const { data: sourced } = await request(
    "resumes",
    "POST",
    { templateId: template.id, title: "用发布模板创建的简历" },
    c.cookie,
    201,
  );
  const { resume: sourcedResume } = await materialize(sourced.id);
  // 从实际协作文档投影确认正文、完整 V2 外观以及模板选择标记已进入原稿。
  assert.equal(sourcedResume.title, "用发布模板创建的简历");
  assert.deepEqual(sourcedResume.appearance, {
    ...appearance, appliedTemplate: { id: template.id, name: template.name },
  });
  assert.equal(sourcedResume.markdown, template.markdown);
  await request("resumes/" + sourced.id, "DELETE", undefined, c.cookie);
  await db().update(users).set({ vip: false }).where(eq(users.wallet, strangerWallet));
  console.log("PASS template publishes and applies content and appearance without a separate preset");
  await request("admin/users", "GET", undefined, b.cookie, 403);
  const { data: edit } = await request(
    "resumes/" + id + "/shares",
    "POST",
    { mode: "edit", enabled: true, pdf: false },
    a.cookie,
  );
  const { data: view } = await request(
    "resumes/" + id + "/shares",
    "POST",
    { mode: "preview", enabled: true, pdf: false, publish: true },
    a.cookie,
  );
  assert.match(view.shortCode, /^[A-Za-z0-9]{5}$/);
  assert.equal(edit.shortCode, null);
  await request("share/" + view.shortCode);
  // Simulate a link created before short codes existed. Listing upgrades it once.
  await db()
    .update(shares)
    .set({ shortCode: null })
    .where(eq(shares.id, view.id));
  const upgraded = (
    await request("resumes/" + id + "/shares", "GET", undefined, a.cookie)
  ).data.find((s: { mode: string }) => s.mode === "preview");
  assert.match(upgraded.shortCode, /^[A-Za-z0-9]{5}$/);
  assert.equal(upgraded.token, view.token);
  view.shortCode = upgraded.shortCode;
  const listedAgain = (
    await request("resumes/" + id + "/shares", "GET", undefined, a.cookie)
  ).data.find((s: { mode: string }) => s.mode === "preview");
  assert.equal(listedAgain.shortCode, view.shortCode);
  await request("share/" + view.token);
  await request("share/" + view.shortCode);
  const localSnapshot = {
    ...local,
    markdown: "# 本地发布专用版本\n\n保留当前本地内容。",
    appearance: {
      ...local.appearance,
      photoScale: 12,
      photoScaleY: 8,
      photoPosition: { x: 80, y: 45, unit: "px" },
    },
  };
  const localSharePath = "resumes/" + claimed.data.id + "/shares";
  const localPublication = (
    await request(
      localSharePath,
      "POST",
      {
        mode: "preview",
        enabled: true,
        publish: true,
        pdf: false,
        snapshot: localSnapshot,
      },
      a.cookie,
    )
  ).data;
  const published = (await request("share/" + localPublication.token)).data
    .resume;
  assert.match(localPublication.shortCode, /^[A-Za-z0-9]{5}$/);
  assert.equal(
    (await request("share/" + localPublication.shortCode)).data.resume.markdown,
    localSnapshot.markdown,
  );
  assert.equal(published.markdown, localSnapshot.markdown);
  assert.deepEqual(published.appearance, localSnapshot.appearance);
  assert.equal(published.id, claimed.data.id);
  assert.notEqual(
    (await materialize(claimed.data.id)).resume.markdown,
    localSnapshot.markdown,
  );
  await request(
    localSharePath,
    "POST",
    { mode: "preview", enabled: true, snapshot: localSnapshot },
    a.cookie,
    400,
  );
  await request(
    localSharePath,
    "POST",
    { mode: "edit", enabled: true, publish: true, snapshot: localSnapshot },
    a.cookie,
    400,
  );
  await request(
    localSharePath,
    "POST",
    { mode: "preview", enabled: true, publish: true, snapshot: localSnapshot },
    b.cookie,
    403,
  );
  await request(
    localSharePath,
    "POST",
    { mode: "preview", enabled: false },
    a.cookie,
  );
  await request("share/" + localPublication.token, "GET", undefined, "", 404);
  await request(
    "share/" + localPublication.shortCode,
    "GET",
    undefined,
    "",
    404,
  );
  const republished = (
    await request(
      localSharePath,
      "POST",
      {
        mode: "preview",
        enabled: true,
        publish: true,
        snapshot: { ...localSnapshot, markdown: "# 更新后的本地版本" },
      },
      a.cookie,
    )
  ).data;
  assert.equal(republished.token, localPublication.token);
  assert.equal(republished.shortCode, localPublication.shortCode);
  await request("share/" + republished.shortCode);
  assert.equal(
    (await request("share/" + republished.token)).data.resume.markdown,
    "# 更新后的本地版本",
  );
  console.log(
    "PASS local snapshot publication, independent cloud original, owner-only controls and stable revoked/reopened links",
  );
  await request("share/" + view.token + "/pdf", "POST", undefined, "", 403);
  await request("share/" + view.shortCode + "/pdf", "POST", undefined, "", 403);
  await request(
    "resumes/" + id + "/shares?share=" + edit.token,
    "POST",
    { mode: "preview", enabled: true, pdf: true },
    b.cookie,
    403,
  );
  console.log(
    "PASS premium template and fixed-admin gates, owner-only share controls",
  );
  await request("share/" + view.token + "/view", "POST", {
    source: "https://jobs.example.org/list?private=excluded",
  });
  await request("share/" + view.token + "/view", "POST", {
    source: "https://jobs.example.org/another",
  });
  const [visit] = await db()
    .select()
    .from(events)
    .where(eq(events.documentId, id));
  const [total] = await db()
    .select()
    .from(eventTotals)
    .where(eq(eventTotals.documentId, id));
  assert.equal(visit.source, "jobs.example.org");
  assert.equal(total.views, 1);
  assert.equal(total.visitors, 1);
  console.log(
    "PASS deduplicated anonymous analytics stores referrer hostname only",
  );

  const draftBase = (await materialize(id)).resume;
  await request(
    "resumes/" + id + "/draft-apply",
    "POST",
    {
      expected: draftBase,
      resume: { ...draftBase, markdown: "# 草稿应用\n\n**真实成果**" },
    },
    a.cookie,
  );
  await request(
    "resumes/" + id + "/draft-apply",
    "POST",
    { expected: draftBase, resume: draftBase },
    a.cookie,
    409,
  );
  assert((await materialize(id)).resume.markdown.includes("草稿应用"));
  console.log(
    "PASS account-scoped claim records and draft compare-and-apply rejects concurrent changes",
  );
  service = await startCollaboration(12347);
  const one = await connect(a.cookie, id),
    two = await connect(b.cookie, id, edit.token);
  one.provider.awareness!.setLocalStateField("user", {
    name: "spoofed identity",
  });
  await until(
    () =>
      [...two.provider.awareness!.getStates().values()].some(
        (s) =>
          s.user?.name ===
          account.address.toLowerCase().slice(0, 6) +
            "…" +
            account.address.toLowerCase().slice(-4),
      ),
    "server-normalized realtime presence",
  );
  const original = firstText(one.doc).toString();
  one.provider.disconnect();
  two.provider.disconnect();
  await until(
    () =>
      one.provider.configuration.websocketProvider.status === "disconnected" &&
      two.provider.configuration.websocketProvider.status === "disconnected",
    "offline clients",
  );
  firstText(one.doc).insert(original.length, "甲");
  firstText(two.doc).insert(original.length, "乙");
  await one.provider.connect();
  await two.provider.connect();
  await until(
    () => one.provider.synced && two.provider.synced,
    "reconnect synchronized",
  );
  await until(async () => {
    const m = await materialize(id);
    return m.resume.markdown.includes("甲") && m.resume.markdown.includes("乙");
  }, "concurrent CRDT content merge");
  await until(
    () => firstText(one.doc).toString() === firstText(two.doc).toString(),
    "peer merged content",
  );
  one.doc.getMap("appearance").set("color", "#1688ff");
  two.doc.getMap("appearance").set("font", "serif");
  await until(async () => {
    const m = await materialize(id);
    return (
      m.resume.appearance.color === "#1688ff" &&
      m.resume.appearance.font === "serif"
    );
  }, "independent appearance fields");
  assert(
    !(
      await request("share/" + view.token, "GET")
    ).data.resume.markdown.includes("甲"),
  );
  console.log(
    "PASS two live clients, concurrent text and appearance merge, published-snapshot isolation",
  );
  const { data: lease } = await request(
    "resumes/" + id + "/lease",
    "POST",
    undefined,
    a.cookie,
  );
  await until(
    () => !one.provider.synced && !two.provider.synced,
    "lease disconnects old sockets",
  );
  firstText(two.doc).insert(0, "STALE");
  await request(
    "resumes/" + id + "/lease",
    "PATCH",
    { token: lease.token },
    a.cookie,
  );
  await request(
    "resumes/" + id + "/source",
    "POST",
    { token: "bad", resume: lease.resume },
    a.cookie,
    409,
  );
  const readOnly = await connect(b.cookie, id, edit.token);
  assert.equal(readOnly.join.readonly, true);
  await request(
    "resumes/" + id + "/source",
    "POST",
    {
      token: lease.token,
      resume: { ...lease.resume, markdown: "# 源码新版本\n\n保护并发成果" },
    },
    a.cookie,
  );
  assert(!(await materialize(id)).resume.markdown.includes("STALE"));
  const after = await connect(b.cookie, id, edit.token);
  await request(
    "resumes/" + id + "/shares",
    "POST",
    { mode: "edit", enabled: false, pdf: false },
    a.cookie,
  );
  await until(
    () => !after.provider.synced,
    "closed share disconnects existing client",
  );
  await request(
    "resumes/" + id + "?share=" + edit.token,
    "GET",
    undefined,
    b.cookie,
    403,
  );
  const reopen = await request(
    "resumes/" + id + "/shares",
    "POST",
    { mode: "edit", enabled: true, pdf: false },
    a.cookie,
  );
  assert.equal(reopen.data.token, edit.token);
  console.log(
    "PASS source lease fencing, stale-write rejection and live share revocation/reopen",
  );
  for (const p of providers) p.destroy();
  providers.length = 0;
  const beforeRestart = (await materialize(id)).resume.markdown;
  await service.stop();
  service = await startCollaboration(12347);
  const restored = await connect(a.cookie, id);
  assert.equal(firstText(restored.doc).toString(), "源码新版本");
  assert.equal((await materialize(id)).resume.markdown, beforeRestart);
  console.log(
    "PASS collaborative service restart restores authoritative Yjs content without duplication",
  );
  // 系统配置按分区并发保存，响应直接返回生效版本。
  async function patchConfig(section: "ai" | "billing", config: unknown) {
    const { data } = await request("admin/config", "GET", undefined, a.cookie);
    return (await request("admin/config", "PATCH", {
      section,
      config,
      expectedRevision: data.revision,
    }, a.cookie)).data;
  }
  const conf = (await request("admin/config", "GET", undefined, a.cookie)).data.current;
  const tight = structuredClone(conf);
  tight.quotas.freeMB = 0.0001;
  const tightened = await patchConfig("billing", tight);
  assert.equal(tightened.current.quotas.freeMB, 0.0001);
  const beforeRejected = (await materialize(id)).resume.markdown;
  // 本地验收账号兼任管理员，容量测试临时以普通用户规则处理其协作写入。
  delete process.env.ADMIN_WALLET;
  try {
    firstText(restored.doc).insert(0, "QUOTA_REJECTED_" + "x".repeat(1000));
    await until(
      () => !restored.provider.synced,
      "over-quota client disconnected",
    );
  } finally {
    process.env.ADMIN_WALLET = account.address;
  }
  assert.equal((await materialize(id)).resume.markdown, beforeRejected);
  assert(firstText(restored.doc).toString().includes("QUOTA_REJECTED_"));
  restored.provider.destroy();
  console.log(
    "PASS capacity rejection preserves authoritative cloud state and client draft",
  );
  conf.ai.polish = {
    ...conf.ai.polish,
    enabled: true,
    name: "LOCAL TEST FIXTURE",
    endpoint: "http://127.0.0.1:12348",
    apiKey: "test-key",
    model: "test-model",
  };
  conf.sharing.pdf = true;
  conf.payment = {
    ...conf.payment,
    enabled: true,
    rpc: "http://127.0.0.1:12348",
    chainId: 8453,
    token: coin,
    recipient,
    symbol: "USDC",
    decimals: 6,
    amount: "1",
    confirmations: 2,
  };
  await patchConfig("ai", conf);
  await patchConfig("billing", conf);
  const sharePath = "resumes/" + id + "/shares";
  // A new share uses the published default; existing choices survive toggles.
  await db().delete(shares).where(eq(shares.token, view.token));
  const defaultShare = (
    await request(
      sharePath,
      "POST",
      {
        mode: "preview",
        enabled: true,
      },
      a.cookie,
    )
  ).data;
  assert.equal(defaultShare.pdf, true);
  await request(
    sharePath,
    "POST",
    {
      mode: "preview",
      enabled: true,
      pdf: false,
    },
    a.cookie,
  );
  await request(
    sharePath,
    "POST",
    {
      mode: "preview",
      enabled: false,
    },
    a.cookie,
  );
  const reopenedPreview = (
    await request(
      sharePath,
      "POST",
      {
        mode: "preview",
        enabled: true,
      },
      a.cookie,
    )
  ).data;
  assert.equal(reopenedPreview.token, defaultShare.token);
  assert.equal(reopenedPreview.pdf, false);
  await request(
    "share/" + defaultShare.token + "/pdf",
    "POST",
    undefined,
    "",
    403,
  );
  console.log(
    "PASS new-share PDF default and explicit owner choice across close/reopen",
  );
  // 验证旧草稿不会被自动应用，跨分区保存保留生效版本的遮罩密钥。
  const liveConfig = (await request("admin/config", "GET", undefined, a.cookie)).data;
  const legacyDraft = structuredClone(liveConfig.current);
  legacyDraft.quotas.freeCount = 99;
  await db().insert(configs).values({ value: legacyDraft });
  await request("admin/config", "GET", undefined, b.cookie, 403);
  const aiSection = structuredClone(liveConfig.current);
  aiSection.ai.diagnose.name = "系统 AI 配置";
  aiSection.quotas.freeAI = 7;
  const afterAI = (await request("admin/config", "PATCH", {
    section: "ai",
    config: aiSection,
    expectedRevision: liveConfig.revision,
  }, a.cookie)).data;
  assert.equal(afterAI.current.quotas.freeCount, liveConfig.current.quotas.freeCount);
  await request("admin/config", "PATCH", {
    section: "billing",
    config: aiSection,
    expectedRevision: liveConfig.revision,
  }, a.cookie, 409);

  const billingSection = structuredClone(afterAI.current);
  billingSection.quotas.freeCount = 4;
  // 越过分区边界传入的字段不应覆盖已保存的 AI 设置。
  billingSection.ai.diagnose.name = "must be ignored";
  billingSection.quotas.freeAI = 999;
  const afterBilling = (await request("admin/config", "PATCH", {
    section: "billing",
    config: billingSection,
    expectedRevision: afterAI.revision,
  }, a.cookie)).data;
  assert.equal(afterBilling.current.ai.diagnose.name, "系统 AI 配置");
  assert.equal(afterBilling.current.quotas.freeAI, 7);
  assert.equal(afterBilling.current.quotas.freeCount, 4);
  const [sectionStored] = await db()
    .select()
    .from(configs)
    .where(eq(configs.id, afterBilling.revision));
  assert.equal(decrypt((sectionStored.value as typeof conf).ai.polish.apiKey), "test-key");
  assert(!JSON.stringify(afterBilling).includes("test-key"));
  const effective = (await request("status")).data.config;
  assert.equal(effective.quotas.freeCount, 4);
  assert.equal(effective.quotas.freeAI, 7);

  // 收款校验拒绝精度不符的合约配置，拒绝后仍读取同一版本。
  const invalidPayment = structuredClone(afterBilling.current);
  invalidPayment.payment.decimals = 18;
  await request("admin/config", "PATCH", {
    section: "billing",
    config: invalidPayment,
    expectedRevision: afterBilling.revision,
  }, a.cookie, 400);
  assert.equal((await request("admin/config", "GET", undefined, a.cookie)).data.revision, afterBilling.revision);
  const pageOne = (
    await request(
      "admin/templates?page=1&q=工程&filter=all",
      "GET",
      undefined,
      a.cookie,
    )
  ).data;
  assert(pageOne.total >= pageOne.rows.length);
  assert(pageOne.rows.every((r: any) => r.draft.name.includes("工程")));
  const vipPage = (
    await request("admin/users?page=1&filter=vip", "GET", undefined, a.cookie)
  ).data;
  assert(vipPage.rows.every((r: any) => r.vip));
  await request("admin/templates/fullstack", "GET", undefined, a.cookie);
  await request("admin/templates/fullstack", "GET", undefined, b.cookie, 403);
  console.log("PASS 系统配置立即生效、分区隔离、旧草稿隔离、密钥保留和服务端筛选");
  const { saveConfigSection, systemConfig } = await import("../server/services/settings/config");
  const concurrentConfig = await Promise.allSettled([
    saveConfigSection("ai", afterBilling.current, afterBilling.revision, account.address),
    saveConfigSection("billing", afterBilling.current, afterBilling.revision, account.address),
  ]);
  assert.equal(concurrentConfig.filter((r) => r.status === "fulfilled").length, 1);
  const rejectedConfig = concurrentConfig.find((r) => r.status === "rejected");
  assert.equal(rejectedConfig?.reason.status, 409);
  const concurrentWinner = concurrentConfig.find((r) => r.status === "fulfilled");
  assert.equal((await systemConfig()).revision, concurrentWinner?.value.revision);
  await db()
    .insert(audit)
    .values(
      Array.from({ length: 17 }, (_, i) => ({
        actor: account.address,
        action: "acceptance.pagination",
        target: "pagination-fixture-" + i,
      })),
    );
  const auditOne = (
    await request(
      "admin/audit?page=1&q=pagination-fixture-",
      "GET",
      undefined,
      a.cookie,
    )
  ).data;
  const auditTwo = (
    await request(
      "admin/audit?page=2&q=pagination-fixture-",
      "GET",
      undefined,
      a.cookie,
    )
  ).data;
  assert.equal(auditOne.total, 17);
  assert.equal(auditOne.rows.length, 15);
  assert.equal(auditTwo.rows.length, 2);
  const sizedAudit = (
    await request(
      "admin/audit?page=1&size=30&q=pagination-fixture-&sort=target&direction=asc",
      "GET",
      undefined,
      a.cookie,
    )
  ).data;
  assert.equal(sizedAudit.size, 30);
  assert.equal(sizedAudit.rows.length, 17);
  assert.deepEqual(
    sizedAudit.rows.map((r: any) => r.target),
    [...sizedAudit.rows.map((r: any) => r.target)].sort(),
  );
  const reverseAudit = (
    await request(
      "admin/audit?page=1&size=30&q=pagination-fixture-&sort=target&direction=desc",
      "GET",
      undefined,
      a.cookie,
    )
  ).data;
  assert.deepEqual(
    reverseAudit.rows.map((r: any) => r.target),
    [...sizedAudit.rows.map((r: any) => r.target)].reverse(),
  );
  const invalidSort = (
    await request(
      "admin/audit?page=1&size=999&sort=invalid",
      "GET",
      undefined,
      a.cookie,
    )
  ).data;
  assert.equal(invalidSort.size, 15);
  for (const sort of ["__proto__", "constructor", "toString"]) {
    const fallbackSort = await request(
      `admin/audit?page=1&sort=${sort}`,
      "GET",
      undefined,
      a.cookie,
    );
    assert.equal(fallbackSort.response.status, 200);
    assert.deepEqual(fallbackSort.data.rows, invalidSort.rows);
  }

  assert(
    auditTwo.rows.every(
      (r: any) => !auditOne.rows.some((x: any) => x.id === r.id),
    ),
  );
  assert.equal(
    (await request("admin/audit?page=1.5", "GET", undefined, a.cookie)).data
      .page,
    1,
  );
  console.log(
    "PASS 配置并发仅一个保存成功，审计分页完整",
  );
  // 恢复 AI 用量用例的原始额度，该用例接下来从三个可用次数开始验证。
  await patchConfig("ai", {
    ...afterBilling.current,
    quotas: { ...afterBilling.current.quotas, freeAI: conf.quotas.freeAI },
  });
  const publicSettings = (await request("status")).data;
  const templateRequest = {
    role: "前端架构师", brief: "强调治理与交付", layout: "auto", language: "zh-CN",
    designStyle: "bold", length: "multi",
    revision: publicSettings.config.ai.polish.revision, consent: true,
  };
  assert(!JSON.stringify(publicSettings).includes("test-key"));
  assert(!JSON.stringify(publicSettings).includes("apiKey"));
  assert.equal(publicSettings.config.payment.rpc, undefined);
  await request(
    "ai",
    "POST",
    { task: "polish", text: "test", consent: true, revision: "0".repeat(64) },
    c.cookie,
    409,
  );
  const requests = await Promise.all(
    Array.from({ length: 5 }, () =>
      request(
        "ai",
        "POST",
        {
          task: "polish",
          text: "测试内容",
          consent: true,
          revision: publicSettings.config.ai.polish.revision,
        },
        b.cookie,
      ).catch((e) => e),
    ),
  );
  assert.equal(requests.filter((r) => !(r instanceof Error)).length, 3);
  const failedJobs = await db()
    .select()
    .from(aiJobs)
    .where(eq(aiJobs.userId, b.user.id));
  assert.equal(failedJobs.filter((j) => j.status === "success").length, 3);
  // 润色耗尽额度后，模板生成须共享同一限制，直接调用接口也会被拒绝。
  assert.deepEqual((await request("ai/quota", "GET", undefined, b.cookie)).data, { limit: 3, remaining: 0 });
  assert.equal(
    (await request("ai/generate-template", "POST", templateRequest, b.cookie, 429)).data.code,
    "AI_DAILY_QUOTA",
  );
  aiFailure = true;
  await request(
    "ai",
    "POST",
    {
      task: "polish",
      text: "test",
      consent: true,
      revision: publicSettings.config.ai.polish.revision,
    },
    c.cookie,
    502,
  );
  aiFailure = false;
  await request(
    "ai",
    "POST",
    {
      task: "polish",
      text: "test",
      consent: true,
      revision: publicSettings.config.ai.polish.revision,
    },
    c.cookie,
  );
  // 个人额度设为 0 时，普通账号被限制，管理员仍可发送并消耗平台预算。
  const quotaBefore = (
    await request("admin/config", "GET", undefined, a.cookie)
  ).data.current;
  const zeroQuota = {
    ...quotaBefore,
    quotas: { ...quotaBefore.quotas, freeAI: 0, vipAI: 0 },
  };
  await patchConfig("ai", zeroQuota);
  const quotaProbe = {
    task: "polish",
    text: "管理员额度验收",
    consent: true,
    revision: publicSettings.config.ai.polish.revision,
  };
  assert.equal(
    (await request("ai", "POST", quotaProbe, c.cookie, 429)).data.message,
    "今日 AI 次数已用完",
  );
  await request("ai", "POST", quotaProbe, a.cookie);
  await patchConfig("ai", {
    ...zeroQuota,
    budget: { ...zeroQuota.budget, calls: 1 },
  });
  assert.equal(
    (await request("ai", "POST", quotaProbe, a.cookie, 429)).data.message,
    "平台今日 AI 预算已达上限",
  );
  await patchConfig("ai", quotaBefore);
  // 通过真实路由读取逐行事件；额度和数据库使用专用测试库。
  const streamed = await POST(new Request(origin + "/api/platform/ai", {
    method: "POST",
    headers: { origin, cookie: a.cookie, "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(quotaProbe),
  }), { params: Promise.resolve({ path: ["ai"] }) });
  assert.match(streamed.headers.get("content-type") ?? "", /text\/event-stream/);
  assert(streamed.body);
  const stream = readTextLines(streamed.body);
  assert.deepEqual(JSON.parse((await stream.next()).value?.slice(6) ?? ""), { type: "delta", text: "第一段" });
  assert(finishAIStream);
  finishAIStream();
  const remaining = [];
  for await (const line of stream) {
    if (line.startsWith("data: ")) remaining.push(JSON.parse(line.slice(6)));
  }
  assert.deepEqual(remaining, [{ type: "delta", text: "第二段" }, { type: "done" }]);
  // 多页自动选版恢复双栏摘要，并在下方保留通栏案例及完整正文。
  aiExpansionOutput = "```json\n" + JSON.stringify({
    name: "前端架构简历",
    heading: "[姓名]",
    subtitle: "前端架构师 · [邮箱]",
    layout: "auto",
    appearance: { theme: "minimal" },
    sections: [
      { title: "架构项目", blocks: [{ type: "entry", title: "[项目名称]", bullets: ["[填写技术取舍和交付结果]"] }] },
      { title: "技术专长", column: "left", blocks: [{ type: "list", items: ["[填写擅长的技术领域]"] }] },
      { title: "教育背景", blocks: [{ type: "paragraph", text: "[学校与专业]" }] },
      { title: "技术领域", blocks: [{ type: "list", items: ["React", "Vue", "TypeScript", "Node.js", "性能优化", "工程化", "测试"] }] },
      { title: "协作能力", blocks: [{ type: "parallel", columns: 3, items: ["设计", "研发", "测试", "产品", "交付", "运营"] }] },
    ],
  }) + "\n```";
  // 普通账号生成一次也要扣减共享余额，失败的请求不占用个人次数。
  const beforeGeneration = (await request("ai/quota", "GET", undefined, c.cookie)).data;
  const generated = await request("ai/generate-template", "POST", templateRequest, c.cookie);
  const afterGeneration = (await request("ai/quota", "GET", undefined, c.cookie)).data;
  assert.deepEqual(afterGeneration, { limit: beforeGeneration.limit, remaining: beforeGeneration.remaining - 1 });
  assert.equal(generated.data.template.name, "前端架构简历");
  assert.equal(aiOutputLimit, conf.ai.polish.templateOutputLimit);
  assert.match(generated.data.template.markdown, /::: column-left\n## 技术专长[\s\S]*::: column-right\n## 教育背景[\s\S]*::: end-columns\n\n## 架构项目/);
  // 新增设计方向和篇幅必须穿过真实路由，展开多页时关闭强制一页适配。
  assert.equal(generated.data.template.appearance.fit, false);
  assert.match(aiMessages[0].content, /本次采用大胆设计/);
  assert.equal((generated.data.template.markdown.match(/^## /gm) ?? []).length, 5);
  assert.match(generated.data.template.markdown, /- React\n- Vue\n- TypeScript\n- Node\.js\n- 性能优化\n- 工程化\n- 测试/);
  assert.match(generated.data.template.markdown, /moge-parallel-v1/);
  // AI 生成的模板使用固定示例照片，便于预览和导出读取同源资源。
  assert.equal(generated.data.template.appearance.photo, "/templates/sample-portrait.jpg");
  assert.match(aiMessages[0].content, /按当前岗位|为当前岗位/);
  assert.deepEqual(JSON.parse(aiMessages[1].content), {
    role: "前端架构师", brief: "强调治理与交付", layout: "auto", language: "zh-CN",
    designStyle: "bold", length: "multi",
  });
  aiExpansionOutput = undefined;
  console.log("PASS AI 模板共享每日额度，自动多页保留双栏摘要、通栏案例和完整组件");

  // 使用真实路由验证两种 Skill 的规则、完整简历上下文以及截断结果的处理。
  const selectedText = "参与官网改版，更新了 20 篇文章。";
  const context = "## 职业简介\n内容运营\n\n" + "官网项目内容。".repeat(200) + "\n\n## 官网改版\n负责维护帮助中心。";
  const selectionBlocks = [[{ id: 0, text: "参与官网改版" }, { id: 1, text: "更新了 20 篇文章" }]];
  aiExpansionOutput = JSON.stringify(["维护帮助中心内容，持续更新改版后的使用说明。"]);
  const expanded = await request("ai", "POST", {
    ...quotaProbe, text: selectedText, context, selectionBlocks, inline: { improvement: "expand" },
  }, a.cookie);
  assert.equal(expanded.data.text, aiExpansionOutput);
  assert.match(aiMessages[0].content, /本次选区操作为「扩写」.*\n.*职业、岗位职责及所属项目/);
  assert.deepEqual(JSON.parse(aiMessages[1].content), { selection: selectionBlocks, context });

  aiExpansionOutput = '["建议未完成"';
  const invalidExpansion = await request("ai", "POST", {
    ...quotaProbe, text: selectedText, inline: { improvement: "expand" },
  }, a.cookie, 502);
  assert.equal(invalidExpansion.data.message, "AI 未返回完整的扩写内容，请重试。");
  aiExpansionOutput = undefined;

  await request("ai", "POST", {
    ...quotaProbe, text: selectedText, inline: { improvement: "shorten" },
  }, a.cookie);
  assert.match(aiMessages[0].content, /本次选区操作为「缩写」.*\n.*删除重复表达/);
  assert.deepEqual(aiMessages[1], { role: "user", content: selectedText });

  // 多片段润色要求完整编号，不接收未对应原稿文字的输出。
  const invalidSelection = await request("ai", "POST", {
    ...quotaProbe, text: selectedText, selectionBlocks, inline: { improvement: "polish" },
  }, a.cookie, 502);
  assert.equal(invalidSelection.data.message, "AI 返回的文字片段不完整，请重试。");
  assert.deepEqual(aiMessages[1], { role: "user", content: JSON.stringify(selectionBlocks) });
  await request(
    "resumes/" + id + "/ai-apply",
    "POST",
    {
      expected: "old",
      original: "old",
      replacement: "overwrite",
      scope: "all",
    },
    a.cookie,
    409,
  );
  assert.equal((await materialize(id)).resume.markdown, beforeRestart);
  console.log(
    "PASS 配置密钥加密、连接校验、AI 并发预留、失败释放和管理员额度",
  );
  const order = (await request("orders", "POST", undefined, a.cookie, 201))
    .data;
  assert.equal(
    (await request("orders", "POST", undefined, a.cookie, 201)).data.id,
    order.id,
  );
  const altered = {
    ...conf,
    payment: { ...conf.payment, recipient: stranger.address },
  };
  await patchConfig("billing", altered);
  const [locked] = await db()
    .select()
    .from(orders)
    .where(eq(orders.id, order.id));
  assert.equal((locked.payment as typeof conf.payment).recipient, recipient);
  const paid = await request(
    "orders/" + order.id,
    "POST",
    { hash: txHash },
    a.cookie,
  );
  assert.equal(paid.data.status, "confirmed");
  assert.equal(
    (await request("orders/" + order.id, "POST", { hash: txHash }, a.cookie))
      .data.status,
    "confirmed",
  );
  assert.equal(
    (await request("auth/session", "GET", undefined, a.cookie)).data.user.vip,
    true,
  );
  const second = (await request("orders", "POST", undefined, b.cookie, 201))
    .data;
  receiptWallet = peer.address;
  receiptAmount = 999999n;
  await request("orders/" + second.id, "POST", { hash: txHash }, b.cookie, 409);
  txHash = ("0x" + "ef".repeat(32)) as "0x";
  const mismatch = await request(
    "orders/" + second.id,
    "POST",
    { hash: txHash },
    b.cookie,
  );
  assert.equal(mismatch.data.status, "review");
  await request("orders/" + second.id, "DELETE", undefined, b.cookie, 409);
  const cancellable = (
    await request("orders", "POST", undefined, c.cookie, 201)
  ).data;
  await request("orders/" + cancellable.id, "DELETE", undefined, c.cookie);
  assert.equal(
    (await request("auth/session", "GET", undefined, b.cookie)).data.user.vip,
    false,
  );
  console.log(
    "PASS permanent VIP, one pending order, immutable payment snapshot, single-use transaction and cancellation",
  );
  const shutdownClient = await connect(a.cookie, id);
  await service.stop();
  service = undefined;
  await until(
    () => !shutdownClient.provider.synced,
    "graceful shutdown with active client",
  );
  shutdownClient.provider.destroy();
  console.log(
    "PASS graceful shutdown rejects reconnects and drains active clients",
  );
  console.log(
    "ALL INTEGRATION CHECKS PASSED (local PostgreSQL + actual WebSockets; RPC/AI are explicit local fixtures)",
  );
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const p of providers) p.destroy();
    await service?.stop();
    fixture.closeAllConnections();
    await new Promise<void>((r) => fixture.close(() => r()));
    await closeDatabase();
    await control.query("DROP DATABASE IF EXISTS " + dbName + " WITH (FORCE)");
    await control.end();
    process.exit(process.exitCode || 0);
  });
