import { test, expect as baseExpect, type Locator, type Page } from "@playwright/test";
import { configSchema } from "@/features/admin/settings/schema";
import { recommendedAiPrompts } from "@/features/admin/settings/ai-prompts";
import { defaultAppearance } from "@/features/resume/model/model";
import { collectionTemplates } from "@/server/services/templates/collection/catalog";
import { referenceTemplates } from "@/features/templates/config/reference-templates";
import type { CreditEntry } from "@/types/business/account/credits";

// Visual/interaction fixtures stay inside the browser; no real admin writes.
const expect = baseExpect.configure({ timeout: 30000 });
test.use({ reducedMotion: "reduce" });
test.setTimeout(180000);
const config = configSchema.parse({});
const wallet = "0x1234567890123456789012345678901234567890";
const timestamp = "2026-11-14T08:00:00.000Z";
/** 单份模板载入完整的简历内容和版式。 */
const template = {
  id: "moge",
  position: 1,
  active: true,
  draft: {
    id: "moge",
    name: "墨格 · 专业简历",
    category: "通用",
    style: "经典",
    theme: "moge",
    layout: "classic",
    color: "#4f6ee5",
    // 两个三级标题模拟项目经验中的独立条目，移动时详情应跟随标题。
    markdown: "# 墨格\n\n## 工作经历\n\n带领团队完成项目交付。\n\n## 技能\n\nReact 和 TypeScript\n\n::: left\n项目说明\n:::\n\n::: right\n- 交付记录\n:::\n\n## 项目经验\n\n### 项目甲\n\n- 项目甲的详情\n\n### 项目乙\n\n- 项目乙的详情",
    css: "",
    premium: false,
  },
};
/** 模拟平台接口，允许拖放用例载入独立的模板原稿。 */
async function fixture(
  page: Page,
  role: "admin" | "anonymous" | "peer" = "admin",
  sample = template,
) {
  // 保留本次浏览器会话添加的字典项，模拟服务端重新查询。
  const dictionary = [
    { kind: "category", label: "通用", active: true },
    { kind: "category", label: "设计创意", active: true },
    { kind: "role", label: "产品设计师", active: true },
    { kind: "role", label: "通用", active: true },
  ];
  const dictionaryTree = [
    { id: "root-role", parentId: null, key: "template.role", value: "模板岗位", attributes: {}, active: true, sort: 0 },
    { id: "root-category", parentId: null, key: "template.category", value: "模板分类", attributes: {}, active: true, sort: 1 },
    { id: "root-order", parentId: null, key: "order.status", value: "订单状态", attributes: {}, active: true, sort: 2 },
    { id: "root-user", parentId: null, key: "user.status", value: "用户状态", attributes: {}, active: true, sort: 3 },
    { id: "root-review", parentId: null, key: "review.status", value: "审核状态", attributes: {}, active: true, sort: 4 },
    ...[
      ...dictionary.map((entry) => ({ parentId: entry.kind === "role" ? "root-role" : "root-category", key: entry.label.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase(), value: entry.label, attributes: {}, active: entry.active })),
      { parentId: "root-order", key: "pending", value: "待支付", attributes: {}, active: true },
      { parentId: "root-user", key: "active", value: "正常", attributes: {}, active: true },
      { parentId: "root-review", key: "pending", value: "待审核", attributes: {}, active: true },
    ].map((node, index) => ({ ...node, id: "node-" + index, sort: index })),
  ];
  let nextDictionaryNodeId = 0;
  // 假接口在保存响应和后续读取中返回同一生效配置。
  let savedConfig = config;
  let revision: string | null = null;
  let nextRevision = 0;
  await page.route("**/api/platform/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/platform/", "");
    let data: unknown;
    if (path === "auth/session")
      data = {
        user:
          role === "anonymous"
            ? null
            : { id: "ui", wallet, vip: false, admin: role === "admin" },
      };
    else if (path === "status")
      data = {
        database: true,
        wallet: false,
        storage: true,
        collaboration: true,
        config: savedConfig,
      };
    else if (path === "admin/stats")
      data = {
        today: "2026-11-20",
        account: { users: 1284, vip: 86 },
        traffic: { views: 6542, downloads: 328, visitors: 2100 },
        templates: { total: 12, active: 8 },
        orders: [
          { status: "confirmed", count: 86 },
          { status: "pending", count: 12 },
        ],
        // 使用有峰值和缺日的统计响应，覆盖图表选中状态及日期补零。
        trafficDays: [184, 321, 205, 389, 461, 326, 259].map(
          (views, index) => ({
            day: `2026-11-${14 + index}`,
            views,
            downloads: Math.round(views / 30),
          }),
        ),
        ai: [
          { day: "2026-11-18", calls: 45, tokens: 64300, cost: "0.118" },
          { day: "2026-11-14", calls: 32, tokens: 42680, cost: "0.084" },
        ],
      };
    else if (path === "admin/config") {
      if (route.request().method() === "PATCH") {
        savedConfig = route.request().postDataJSON().config;
        revision = `00000000-0000-4000-8000-${String(++nextRevision).padStart(12, "0")}`;
      }
      data = { revision, current: savedConfig };
    }
    else if (
      path === "admin/payment/token-decimals" &&
      url.searchParams.get("chainId") === "56" &&
      url.searchParams.get("token") === "0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3"
    )
      data = { decimals: 18 };
    else if (path === "admin/users")
      data = {
        rows: [{ id: "user-1", wallet, vip: false, createdAt: timestamp }],
        total: 1,
        page: 1,
        size: 15,
      };
    else if (path === "admin/orders")
      data = { rows: [], total: 0, page: 1, size: 15 };
    else if (path === "admin/audit")
      data = {
        rows: [
          {
            id: "audit-1",
            createdAt: timestamp,
            actor: wallet,
            action: "config.save",
            target: "platform-config",
            detail: { section: "ai" },
          },
        ],
        total: 1,
        page: 1,
        size: 15,
      };
    else if (path === "admin/dictionary/tree") {
      if (route.request().method() === "POST") {
        const payload = route.request().postDataJSON();
        if (payload.ids) payload.ids.forEach((id: string, sort: number) => { const node = dictionaryTree.find((item) => item.id === id); if (node) node.sort = sort; });
        else {
          const node = dictionaryTree.find((item) => item.id === payload.id);
          const next = { id: payload.id ?? "node-created-" + nextDictionaryNodeId++, parentId: payload.parentId ?? null, key: payload.key, value: payload.value, attributes: payload.attributes ?? {}, active: payload.active ?? true, sort: payload.sort ?? 0 };
          if (node) Object.assign(node, next); else dictionaryTree.push(next);
        }
        data = { ok: true };
      } else data = dictionaryTree;
    } else if (path === "admin/template-dictionary" || path === "admin/dictionary" || path === "community/submission-options") {
      if (route.request().method() === "POST") {
        const payload = route.request().postDataJSON();
        const kind = payload.kind ?? (payload.namespace === "template.role" ? "role" : "category");
        const { label, active } = payload;
        if (payload.edit) {
          const previous = dictionary.find((entry) => entry.kind === kind && entry.label === payload.previousLabel);
          if (previous) {
            previous.label = label;
            previous.active = true;
          }
        } else {
        const previous = dictionary.find((entry) => entry.kind === kind && entry.label === label);
        if (previous) previous.active = active;
        else dictionary.push({ kind, label, active: true });
        }
        data = { ok: true };
      } else if (path === "admin/dictionary" || path === "community/submission-options") {
        // 公共发布选项随后台字典树更新，两个工作台读取同一接口。
        const roots = new Map(dictionaryTree.filter((node) => !node.parentId).map((node) => [node.id, node.key]));
        data = dictionaryTree.flatMap((node) => {
          const namespace = roots.get(node.parentId ?? "");
          return namespace && (path !== "community/submission-options" || (namespace.startsWith("template.") && node.active)) ? [{
            namespace,
            code: node.key,
            label: node.value,
            active: node.active,
            metadata: node.attributes,
          }] : [];
        });
      } else data = dictionary;
    } else if (path === "admin/templates" && route.request().method() === "POST")
      data = { ok: true };
    else if (path === "admin/templates")
      data = {
        rows: [sample], total: 1, page: 1, size: 15,
        summary: { all: 1, active: Number(sample.active), inactive: Number(!sample.active) },
      };
    else if (path === `admin/templates/${sample.id}`) data = sample;
    else if (path === "auth/logout") data = {};
    else
      return route.fulfill({
        status: 404,
        json: { message: "UI fixture missing: " + path },
      });
    await route.fulfill({ json: data });
  });
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

test("Data Grid：示例布局、排序菜单、列显示与分页适配", async ({
  page,
}, testInfo) => {
  test.setTimeout(60000);
  await fixture(page);
  let firstUserVip = true;
  await page.route("**/api/platform/admin/users/user-0", async (route) => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({
      vip: false,
      reason: "撤销测试会员",
    });
    firstUserVip = false;
    await route.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/platform/admin/users?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const current = Number(params.get("page")) || 1;
    const size = Number(params.get("size")) || 15;
    let rows = Array.from({ length: 35 }, (_, index) => ({
      id: `user-${index}`,
      wallet: `0x${String(index).padStart(40, "0")}`,
      nickname: `创作者 ${index + 1}`,
      credits: 100 + index,
      vip: index === 0 ? firstUserVip : index % 3 === 0,
      acquisitionPaused: index === 1,
      createdAt: new Date(Date.UTC(2026, 10, index + 1)).toISOString(),
    }));
    // 模拟昵称检索和社区权限筛选，计数应与筛选后的记录一致。
    const keyword = params.get("q");
    if (keyword)
      rows = rows.filter(
        (row) => row.nickname.includes(keyword) || row.wallet.includes(keyword),
      );
    if (params.get("filter") === "restricted")
      rows = rows.filter((row) => row.acquisitionPaused);
    if (params.get("direction") === "desc") rows = rows.reverse();
    await route.fulfill({
      json: {
        rows: rows.slice((current - 1) * size, current * size),
        total: rows.length,
        page: current,
        size,
      },
    });
  });
  // 模拟记账和权限保存，验证实际写入的字段以及弹窗内的刷新。
  let balance = 100;
  const creditRows: CreditEntry[] = [];
  const expectedAdjustments = [
    { amount: 5, reason: "补发测试积分" },
    { amount: -3, reason: "扣回测试积分" },
  ];
  await page.route("**/api/platform/admin/users/*/credits**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!path.endsWith("/user-0/credits")) {
      await route.fulfill({
        json: { balance: 132, rows: [], total: 0, page: 1, size: 15 },
      });
      return;
    }
    if (route.request().method() === "POST") {
      const { amount, reason } = route.request().postDataJSON();
      expect({ amount, reason }).toEqual(expectedAdjustments[creditRows.length]);
      balance += amount;
      creditRows.unshift({
        id: `adjustment-${creditRows.length + 1}`,
        amount,
        balance,
        reason,
        kind: "adjustment",
        createdAt: timestamp,
      });
      await route.fulfill({ json: { id: "user-0" } });
      return;
    }
    await route.fulfill({
      json: {
        balance,
        rows: creditRows,
        total: creditRows.length,
        page: 1,
        size: 15,
      },
    });
  });
  // 暂扣模拟响应，验证保存中的反馈和保存完成后的状态分别显示。
  let finishPermissionsSave!: () => void;
  const permissionsResponse = new Promise<void>((resolve) => {
    finishPermissionsSave = resolve;
  });
  await page.route(
    "**/api/platform/admin/users/user-0/restrictions",
    async (route) => {
      expect(route.request().method()).toBe("PATCH");
      expect(route.request().postDataJSON()).toEqual({
        acquisitionPaused: true,
        submissionPaused: false,
        reason: "暂停获取测试",
      });
      await permissionsResponse;
      await route.fulfill({ json: { ok: true } });
    },
  );
  await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
  const grid = page.getByRole("grid", { name: "用户与会员", exact: true });
  await expect(grid.locator("tbody tr")).toHaveCount(15);
  const userSearch = page.getByPlaceholder("搜索昵称或钱包地址…");
  await userSearch.fill("创作者 2");
  await userSearch.press("Enter");
  await expect(page.getByText("共 11 位用户", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /筛选会员与社区权限/ }).click();
  await page.getByRole("option", { name: "社区权限受限" }).click();
  await expect(page.getByText("共 1 位用户", { exact: true })).toBeVisible();
  await expect(grid.getByText("获取模板已暂停")).toBeVisible();
  await page.getByRole("button", { name: "清除筛选" }).click();
  await expect(grid.locator("tbody tr")).toHaveCount(15);
  // 通过可访问名称和组件插槽检查布局，避免依赖表格的样式类。
  const toolbar = page.getByRole("group", {
    name: "用户与会员工具",
    exact: true,
  });
  const surface = page.locator('[data-slot="table"]').filter({ has: grid });
  const toolsBox = (await toolbar.boundingBox())!;
  const surfaceBox = (await surface.boundingBox())!;
  expect(toolsBox.y + toolsBox.height).toBeLessThan(surfaceBox.y);
  const pagination = page.getByRole("navigation", {
    name: "用户与会员分页",
    exact: true,
  });
  const pageSize = page.getByRole("button", { name: /每页条数/ });
  expect((await pagination.boundingBox())!.x).toBeLessThan(
    (await pageSize.boundingBox())!.x,
  );
  const sort = page.getByRole("button", { name: "排序列表" });
  await sort.click();
  // 菜单只选列并立即生效，表头箭头切换方向。
  const sortColumns = page.getByRole("menu", { name: "排序列" });
  await expect(
    sortColumns.getByRole("menuitemradio", { name: "注册时间" }),
  ).toBeChecked();
  await sortColumns.getByRole("menuitemradio", { name: "用户 / 钱包" }).click();
  await expect(page).toHaveURL(/sort=wallet/);
  await expect(page).toHaveURL(/direction=desc/);
  await expect(sortColumns).toBeHidden();
  await sort.click();
  await expect(sortColumns.getByRole("menuitemradio", { checked: true })).toHaveCount(1);
  await expect(sortColumns.getByRole("menuitemradio", { name: "用户 / 钱包" })).toBeChecked();
  await page.keyboard.press("Escape");
  const walletHeader = grid.getByRole("columnheader", { name: "用户 / 钱包" });
  await walletHeader
    .locator('[data-slot="table-sortable-column-indicator"]')
    .click();
  await expect(page).toHaveURL(/direction=asc/);
  await expect(grid.locator("tbody tr").first()).toContainText("2026/11/1");
  const columnTrigger = page.getByRole("button", {
    name: "显示列",
    exact: true,
  });
  const columnSettings = page.getByRole("menu", { name: "显示列" });
  const dateCheckbox = columnSettings.getByRole("menuitemcheckbox", {
    name: "注册时间",
    exact: true,
  });
  const vipCheckbox = columnSettings.getByRole("menuitemcheckbox", { name: "会员权益" });
  const dateHeader = grid.getByRole("columnheader", { name: /^注册时间/ });
  // 多列能在同一次打开中切换，按 Escape 关闭后保留设置。
  await columnTrigger.click();
  await dateCheckbox.focus();
  await page.keyboard.press("Space");
  await expect(dateCheckbox).not.toBeChecked();
  await vipCheckbox.click();
  await expect(vipCheckbox).not.toBeChecked();
  await expect(dateCheckbox).not.toBeChecked();
  await vipCheckbox.click();
  await expect(vipCheckbox).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(columnSettings).toBeHidden();
  await expect(dateHeader).toHaveCount(0);

  const accountRow = grid.locator("tbody tr").first();
  // 永久 VIP 调整在提交前明确显示变更方向，并拒绝空白原因。
  await accountRow.getByRole("button", { name: "调整权益" }).click();
  const vipDialog = page.getByRole("dialog", { name: "调整用户会员权益" });
  await expect(vipDialog.getByText("永久 VIP", { exact: true })).toBeVisible();
  await expect(vipDialog.getByText("免费用户", { exact: true })).toBeVisible();
  await vipDialog.getByLabel("处理原因").fill("   ");
  const revokeVip = vipDialog.getByRole("button", { name: "确认撤销 VIP" });
  await expect(revokeVip).toBeDisabled();
  await vipDialog.getByLabel("处理原因").fill(" 撤销测试会员 ");
  await revokeVip.click();
  await expect(vipDialog).toBeHidden();
  await expect(accountRow.getByText("免费用户", { exact: true })).toBeVisible();
  await accountRow.getByRole("button", { name: "流水与社区权限" }).click();
  const creditDialog = page.getByRole("dialog", { name: "流水与社区权限" });
  // 弹窗占据足够操作宽度，同时不会超出桌面视口。
  const desktopDialogBox = await creditDialog.boundingBox();
  expect(desktopDialogBox?.width).toBeGreaterThan(800);
  expect(desktopDialogBox!.x + desktopDialogBox!.width).toBeLessThanOrEqual(
    1440,
  );
  await expect(
    creditDialog.getByRole("tab", { name: "积分流水" }),
  ).toHaveAttribute("aria-selected", "true");
  await creditDialog.getByRole("tab", { name: "积分流水" }).press("ArrowRight");
  const amountField = creditDialog.getByRole("textbox", { name: /变动积分/ });
  // 数字输入尚未失焦时，Escape 关闭也应该保留草稿。
  await amountField.fill("7");
  const discardAmount = page.waitForEvent("dialog", { timeout: 5000 });
  page.once("dialog", (dialog) => dialog.dismiss());
  await amountField.press("Escape");
  expect((await discardAmount).message()).toContain("未保存");
  await expect(amountField).toHaveValue("7");
  await creditDialog.getByLabel("积分调整原因").fill("补发测试积分");
  // 扣减方向与数值单独输入，余额不足时禁止记账。
  await creditDialog.getByRole("button", { name: "扣减积分", exact: true }).click();
  await amountField.fill("101");
  await amountField.press("Tab");
  await expect(
    creditDialog.getByText("余额不足", { exact: true }),
  ).toBeVisible();
  await expect(
    creditDialog.getByRole("button", { name: "扣减并记入流水" }),
  ).toBeDisabled();
  await creditDialog.getByRole("button", { name: "增加积分", exact: true }).click();
  await amountField.fill("5");
  await amountField.press("Tab");
  await expect(creditDialog.getByText("增加 5", { exact: true })).toBeVisible();
  await creditDialog.getByRole("button", { name: "增加并记入流水" }).click();
  await expect(
    creditDialog
      .getByRole("grid", { name: "用户积分流水" })
      .getByText("+5", { exact: true }),
  ).toBeVisible();
  await expect(
    creditDialog.getByText("105 积分", { exact: true }),
  ).toBeVisible();
  const ledger = creditDialog.getByRole("grid", { name: "用户积分流水" });
  await expect(
    ledger.getByRole("columnheader", { name: "变动后余额" }),
  ).toBeVisible();
  await expect(
    ledger.getByRole("gridcell", { name: "105", exact: true }),
  ).toBeVisible();
  // 扣减提交使用负数，历史记录仍保留上一笔的记账后余额。
  await creditDialog.getByRole("tab", { name: "调整积分" }).click();
  await creditDialog.getByRole("button", { name: "扣减积分", exact: true }).click();
  await amountField.fill("3");
  await creditDialog.getByLabel("积分调整原因").fill("扣回测试积分");
  await creditDialog.getByRole("button", { name: "扣减并记入流水" }).click();
  await expect(ledger.getByText("-3", { exact: true })).toBeVisible();
  await expect(
    ledger.getByRole("gridcell", { name: "105", exact: true }),
  ).toBeVisible();
  await expect(creditDialog.getByText("102 积分", { exact: true })).toBeVisible();
  await creditDialog.getByRole("tab", { name: "社区权限" }).click();
  const savedPermissions = creditDialog.getByRole("list", {
    name: "已生效的社区权限",
  });
  const savedAcquisition = savedPermissions
    .getByRole("listitem")
    .filter({ hasText: "模板获取" });
  const templateAccess = creditDialog.getByRole("switch", {
    name: "允许获取模板",
  });
  await expect(templateAccess).toBeChecked();
  await templateAccess.press("Space");
  await expect(templateAccess).not.toBeChecked();
  await expect(creditDialog.getByText("模板获取将暂停")).toBeVisible();
  await expect(savedAcquisition).toContainText("已允许");
  // 放弃关闭时保留现场，也可以显式撤销并恢复已保存值。
  page.once("dialog", (dialog) => dialog.dismiss());
  await creditDialog.getByRole("button", { name: "关闭" }).click();
  await expect(templateAccess).not.toBeChecked();
  await creditDialog.getByRole("button", { name: "撤销更改" }).click();
  await expect(templateAccess).toBeChecked();
  await expect(creditDialog.getByLabel("权限变更原因")).toHaveCount(0);
  await templateAccess.press("Space");
  await creditDialog.getByLabel("权限变更原因").fill("暂停获取测试");
  const savePermissions = creditDialog.getByRole("button", {
    name: "保存社区权限",
  });
  try {
    await savePermissions.click();
    await expect(
      creditDialog.getByRole("button", { name: "正在保存" }),
    ).toBeVisible();
    await expect(
      creditDialog.getByRole("button", { name: "关闭" }),
    ).toBeDisabled();
  } finally {
    finishPermissionsSave();
  }
  await expect(savePermissions).toBeDisabled();
  await expect(savedAcquisition).toContainText("已暂停");
  await expect(creditDialog.getByText("模板获取将暂停")).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("user-credits-desktop.png"),
  });
  await creditDialog.getByRole("button", { name: "关闭" }).click();
  await pageSize.click();
  await page.getByRole("option", { name: "30 条 / 页", exact: true }).click();
  await expect(grid.locator("tbody tr")).toHaveCount(30);
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(grid.locator("tbody tr")).toHaveCount(5);
  await page.screenshot({
    path: "outputs/ui-review/data-grid-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  // 窄屏记录模式仍保留当前分页的五条数据。
  const records = page.getByRole("list", { name: "用户与会员", exact: true });
  await expect(grid).toBeHidden();
  await expect(records.getByRole("listitem")).toHaveCount(5);
  await page.screenshot({
    path: "outputs/ui-review/data-grid-mobile.png",
    fullPage: true,
  });
  // 手机端能查看保留的勾选状态，并恢复全部列。
  await columnTrigger.click();
  await expect(dateCheckbox).not.toBeChecked();
  const restoreColumns = columnSettings.getByRole("menuitem", { name: "恢复全部列" });
  await expect(restoreColumns).toBeInViewport();
  await restoreColumns.click();
  await expect(columnSettings).toBeHidden();
  await columnTrigger.click();
  await expect(dateCheckbox).toBeChecked();
  await page.keyboard.press("Escape");
  // 记录视图没有表头，方向按钮提供等效操作。
  await page.getByRole("button", { name: /切换排序方向/ }).click();
  await expect(page).toHaveURL(/direction=desc/);
  // 小屏通过记录卡的同一操作入口打开弹窗，验证宽度、标签和关闭入口。
  await records
    .getByRole("listitem")
    .first()
    .getByRole("button", { name: "流水与社区权限" })
    .click();
  const mobileCreditDialog = page.getByRole("dialog", {
    name: "流水与社区权限",
  });
  await expect(mobileCreditDialog).toBeVisible();
  await mobileCreditDialog.getByRole("tab", { name: "社区权限" }).click();
  await expect(
    mobileCreditDialog.getByRole("button", { name: "保存社区权限" }),
  ).toBeInViewport();
  const mobileDialogBox = await mobileCreditDialog.boundingBox();
  expect(mobileDialogBox!.x).toBeGreaterThanOrEqual(0);
  expect(mobileDialogBox!.x + mobileDialogBox!.width).toBeLessThanOrEqual(390);
  await fits(page);
  await page.screenshot({
    path: testInfo.outputPath("user-credits-mobile.png"),
  });
  await mobileCreditDialog.getByRole("button", { name: "关闭" }).click();
});

test("后台登录：清晰布局与权限提示，适配手机", async ({ page }) => {
  await fixture(page, "anonymous");
  await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "平台管理登录", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "使用钱包安全登录" }),
  ).toBeVisible();
  await fits(page);
  await page.screenshot({
    path: "outputs/ui-review/admin-login-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.screenshot({
    path: "outputs/ui-review/admin-login-mobile.png",
    fullPage: true,
  });
  await fixture(page, "peer");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("alert").filter({ hasText: "没有平台管理权限" }),
  ).toBeVisible();
});

/** 验证深色工作台入口的悬停反馈，以及桌面折叠与手机导航各自的布局。 */
test("后台侧栏：反白标志、工作台悬停与折叠", async ({ page }, testInfo) => {
  await fixture(page);
  await page.goto("/admin");
  const sidebar = page.getByRole("complementary", { name: "管理导航" });
  const mark = sidebar.locator(".adm-brand-mark img");
  const workspace = sidebar.getByRole("link", { name: "返回创作工作台" });
  await expect(mark).toHaveAttribute("src", "/brand/mark-reversed.png");
  await expect
    .poll(() => mark.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(workspace).toHaveAttribute("href", "/resumes");
  await expect(workspace).toHaveCSS("background-color", "rgb(27, 30, 42)");
  await workspace.hover();
  await expect(workspace).toHaveCSS("background-color", "rgb(48, 54, 75)");
  await expect(workspace).toHaveCSS("color", "rgb(248, 248, 251)");
  await page.screenshot({ path: testInfo.outputPath("workspace-hover.png") });

  await sidebar.getByRole("button", { name: "收起导航" }).click();
  const expand = sidebar.getByRole("button", { name: "展开导航" });
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expect(workspace).toHaveAttribute("title", "返回创作工作台");
  await expect(workspace.getByText("返回创作工作台")).toBeHidden();
  await expect(workspace.locator("svg:visible")).toHaveCount(1);
  const linkBox = (await workspace.boundingBox())!;
  const iconBox = (await workspace.locator("svg:visible").boundingBox())!;
  expect(linkBox.width).toBeGreaterThanOrEqual(40);
  expect(linkBox.height).toBeCloseTo(linkBox.width);
  expect(iconBox.x + iconBox.width / 2).toBeCloseTo(
    linkBox.x + linkBox.width / 2,
  );
  await workspace.hover();
  await expect(workspace).toHaveCSS("background-color", "rgb(48, 54, 75)");
  // 从最后一个导航项按 Tab，折叠入口仍有可见焦点。
  await sidebar.getByRole("navigation").getByRole("link").last().focus();
  await page.keyboard.press("Tab");
  await expect(workspace).toBeFocused();
  await expect(workspace).toHaveCSS("outline-width", "2px");
  await page.screenshot({ path: testInfo.outputPath("workspace-collapsed.png") });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "打开管理导航" }).click();
  const drawer = page.getByRole("dialog", { name: "管理导航" });
  await expect(drawer.locator(".adm-brand-mark img")).toHaveAttribute(
    "src",
    "/brand/mark-reversed.png",
  );
  await expect(
    drawer.getByRole("link", { name: "返回创作工作台" }).getByText("返回创作工作台"),
  ).toBeVisible();
  await fits(page);
  await drawer.getByRole("button", { name: "关闭导航" }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expand.click();
  await expect(workspace.getByText("返回创作工作台")).toBeVisible();
});

test("后台管理：HeroUI 表单、表格、弹窗与导航", async ({ page }) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await fixture(page);
  await page.goto("/admin", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("用户总数", { exact: true })).toBeVisible();
  await expect(page.getByText("1,284", { exact: true })).toBeVisible();
  await page.screenshot({
    path: "outputs/ui-review/admin-overview-desktop.png",
    fullPage: true,
  });
  // 切换标签后在对应的面板中验证方向键可移动日期焦点和读数。
  await page.getByRole("tab", { name: "AI 调用", exact: true }).click();
  const chart = page
    .getByRole("tabpanel", { name: "AI 调用", exact: true })
    .getByRole("group", { name: "AI 调用日趋势" });
  const peak = chart.getByRole("button", { name: "2026-11-18：45 次AI 调用" });
  await expect(peak).toHaveAttribute("aria-pressed", "true");
  await peak.focus();
  await page.keyboard.press("ArrowRight");
  const following = chart.getByRole("button", {
    name: "2026-11-19：0 次AI 调用",
  });
  await expect(following).toBeFocused();
  await expect(following).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.getByRole("tab", { name: "访问", exact: true }).click();
  await expect(
    page
      .getByRole("tabpanel", { name: "访问", exact: true })
      .getByRole("group", { name: "访问日趋势" }),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "outputs/ui-review/admin-overview-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "快速跳转", exact: true }).click();
  // 快捷跳转的搜索框与结果列表使用 HeroUI 的语义角色。
  await page.getByRole("searchbox", { name: "搜索管理页面" }).fill("用户");
  await page.getByRole("option").filter({ hasText: "用户与会员" }).click();
  await expect(page.getByRole("grid", { name: "用户与会员" })).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "调整权益" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("处理原因", { exact: true })).toBeVisible();
  await page.screenshot({ path: "outputs/ui-review/admin-dialog-desktop.png" });
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  await page.getByRole("link", { name: "模板管理", exact: true }).click();
  await expect(page.getByRole("grid")).toContainText("墨格 · 专业简历");
  await page.getByRole("button", { name: /筛选模板权益/ }).click();
  await page.getByRole("option", { name: "免费模板", exact: true }).click();
  await expect(page).toHaveURL(/tier=free/);
  await page.screenshot({
    path: "outputs/ui-review/admin-templates-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "系统配置", exact: true })
    .first()
    .click();
  await expect(
    page.getByLabel("服务商显示名称", { exact: true }),
  ).toBeVisible();
  const taskPrompt = page.getByRole("textbox", { name: "任务提示词", exact: true });
  await expect(taskPrompt).toHaveValue(recommendedAiPrompts.diagnose);
  // 仅编辑费用时，第一次点击保存就应提交完整小数。
  const dailyCost = page.getByRole("textbox", {
    name: "估算费用上限",
    exact: true,
  });
  await dailyCost.fill("0.012345");
  const saveConfig = page.getByRole("button", { name: "保存配置" });
  const configRequest = page.waitForRequest(
    (request) =>
      request.method() === "PATCH" && request.url().endsWith("/admin/config"),
  );
  await saveConfig.click();
  expect((await configRequest).postDataJSON().config.budget.cost).toBe(0.012345);
  await expect(saveConfig).toBeDisabled();
  await expect(dailyCost).toHaveValue("0.012345");
  await page.getByRole("tab", { name: "内容润色", exact: true }).click();
  // 启用状态以 Switch 操作，每个任务独立保留表单设置。
  const taskSwitch = page.getByRole("switch", { name: "启用此任务" });
  await expect(taskSwitch).not.toBeChecked();
  await taskSwitch.press("Space");
  await expect(taskSwitch).toBeChecked();
  await page.getByLabel("服务商显示名称", { exact: true }).fill("测试服务商");
  await page.getByRole("tab", { name: "简历诊断", exact: true }).click();
  await expect(taskSwitch).not.toBeChecked();
  await page.getByRole("tab", { name: "内容润色", exact: true }).click();
  await expect(taskSwitch).toBeChecked();
  await expect(page.getByLabel("服务商显示名称", { exact: true })).toHaveValue(
    "测试服务商",
  );
  await page.getByRole("button", { name: "输入输出限制与估算费率" }).click();
  await expect(
    page.getByRole("textbox", { name: "输入字符上限", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "outputs/ui-review/admin-settings-desktop.png",
    fullPage: true,
  });
  // 移动端检查 AI 表单单列布局，切换任务后仍保留共享配额的未保存输入。
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  const taskCard = page.getByRole("region", { name: "任务配置" });
  const quotaCard = page.getByRole("region", { name: "每日用户次数" });
  const taskBounds = (await taskCard.boundingBox())!;
  const quotaBounds = (await quotaCard.boundingBox())!;
  expect(quotaBounds.y).toBeGreaterThan(taskBounds.y + taskBounds.height);
  const freeQuota = quotaCard.getByRole("textbox", {
    name: "免费用户每日次数",
    exact: true,
  });
  await freeQuota.fill("7");
  await freeQuota.press("ArrowUp");
  await page.getByRole("tab", { name: "语言翻译", exact: true }).click();
  // 手机端可恢复当前任务的推荐提示词，切换标签后其他任务的字段仍保留。
  await taskPrompt.fill("自定义翻译要求");
  await page.getByRole("button", { name: "使用推荐提示词", exact: true }).click();
  await expect(taskPrompt).toHaveValue(recommendedAiPrompts.translate);
  await page.getByRole("tab", { name: "内容润色", exact: true }).click();
  await expect(taskPrompt).toHaveValue(recommendedAiPrompts.polish);
  await expect(page.getByLabel("服务商显示名称", { exact: true })).toHaveValue("测试服务商");
  await expect(freeQuota).toHaveValue("8");
  await expect(
    page.getByRole("textbox", { name: "Token 总量上限", exact: true }),
  ).toBeVisible();
  await expect(saveConfig).toBeEnabled();
  await page.setViewportSize({ width: 1440, height: 1000 });
  // 取消切换会保留输入，确认后仅在当前页切换到支付标签。
  const billingTab = page.getByRole("tab", { name: "支付与权益", exact: true });
  page.once("dialog", (dialog) => dialog.dismiss());
  await billingTab.click();
  await expect(freeQuota).toHaveValue("8");
  page.on("dialog", (dialog) => dialog.accept());
  await billingTab.click();
  await expect(page).toHaveURL(/\/admin\/settings\?tab=billing$/);
  await expect(billingTab).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("textbox", { name: "免费用户简历份数", exact: true }),
  ).toHaveValue("3");
  // 网络和代币按链联动；只有保存配置时才提交选中的 RPC、合约与权益。
  const billing = page.getByRole("region", { name: "稳定币收款" });
  await billing.getByRole("button", { name: "使用原生 USDC" }).click();
  await expect(billing.getByText("原生 USDC · 6 位精度")).toBeVisible();
  const networkPicker = billing.getByRole("button", { name: /收款网络/ });
  await expect
    .poll(() =>
      networkPicker.locator("img").evaluate(
        (icon: HTMLImageElement) => icon.naturalWidth,
      ),
    )
    .toBeGreaterThan(0);
  await networkPicker.click();
  const networkIcons = page.getByRole("listbox", { name: "收款网络" }).locator("img");
  await expect
    .poll(() =>
      networkIcons.evaluateAll(
        (icons: HTMLImageElement[]) => icons.filter((icon) => icon.naturalWidth).length,
      ),
    )
    .toBe(7);
  await page.getByRole("option", { name: "BNB Smart Chain · 56" }).click();
  await expect(networkPicker.locator("img")).toHaveAttribute("src", "/chains/bsc.png");
  // BSC 展示 USDT 快捷预设，自定义合约仍可读取链上精度。
  const tokenPicker = billing.getByRole("button", { name: /收款代币/ });
  await tokenPicker.click();
  await expect(page.getByRole("option", { name: "USDC · Circle 原生" })).toHaveCount(0);
  const tokenIcons = page.getByRole("listbox", { name: "收款代币" }).locator("img");
  await expect
    .poll(() =>
      tokenIcons.evaluateAll(
        (icons: HTMLImageElement[]) => icons.filter((icon) => icon.naturalWidth).length,
      ),
    )
    .toBe(5);
  await page.getByRole("option", { name: "DAI · 自定义合约" }).click();
  await expect(tokenPicker.locator("img")).toHaveAttribute("src", "/chains/tokens/dai.png");
  const customContract = billing.getByRole("textbox", { name: "稳定币合约地址" });
  await expect(customContract).toHaveValue("");
  await customContract.fill("0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3");
  await expect(
    billing.getByRole("textbox", { name: "代币精度", exact: true }),
  ).toHaveValue("18");
  await tokenPicker.click();
  await page.getByRole("option", { name: "USDT · Binance-Peg" }).click();
  await expect(billing.getByText("Binance-Peg USDT · 18 位精度")).toBeVisible();
  await expect(billing.getByRole("link", { name: "查看链上合约" })).toHaveAttribute(
    "href",
    "https://bscscan.com/address/0x55d398326f99059fF775485246999027B3197955",
  );
  await networkPicker.click();
  await page.getByRole("option", { name: "X Layer Mainnet · 196" }).click();
  await expect(customContract).toHaveValue("");
  await expect(networkPicker.locator("img")).toHaveAttribute("src", "/chains/xlayer.svg");
  await tokenPicker.click();
  await page.getByRole("option", { name: "USDC · Circle 原生" }).click();
  await expect(tokenPicker.locator("img")).toHaveAttribute("src", "/chains/tokens/usdc.png");
  await billing.getByRole("button", { name: "高级网络设置" }).click();
  await expect(billing.getByRole("textbox", { name: "RPC 地址" })).toHaveValue(
    "https://xlayerrpc.okx.com",
  );
  await billing.getByRole("switch", { name: "启用收款" }).press("Space");
  await billing.getByRole("textbox", { name: "收款钱包地址" }).fill(wallet);
  await billing.getByRole("textbox", { name: "永久 VIP 支付金额" }).fill("1.123456");
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.getByRole("switch", { name: "默认允许 PDF 下载" }).press("Space");
  const billingConfigRequest = page.waitForRequest(
    (request) =>
      request.method() === "PATCH" && request.url().endsWith("/admin/config"),
  );
  await page.getByRole("button", { name: "保存配置" }).click();
  expect((await billingConfigRequest).postDataJSON()).toMatchObject({
    section: "billing",
    config: {
      payment: {
        enabled: true,
        chainId: 196,
        token: "0xB6CEceAB302E2E4948951eE7843FC24E92933061",
        symbol: "USDC",
        decimals: 6,
        recipient: wallet,
        amount: "1.123456",
      },
      sharing: { pdf: true },
    },
  });
  await expect(saveConfig).toBeDisabled();
  await expect(billing.getByRole("switch", { name: "启用收款" })).toBeChecked();
  // 旧支付地址仍直达对应标签，保存结果重新打开后继续生效。
  await page.goto("/admin/billing");
  await expect(page).toHaveURL(/\/admin\/settings\?tab=billing$/);
  await expect(billing.getByRole("switch", { name: "启用收款" })).toBeChecked();

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("link", { name: "订单管理", exact: true }).click();
  await expect(
    page
      .getByRole("grid", { name: "订单管理" })
      .getByText("暂无记录", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.getByRole("button", { name: "打开管理导航" }).click();
  await expect(page.getByRole("dialog", { name: "管理导航" })).toBeVisible();
  await page.screenshot({
    path: "outputs/ui-review/admin-navigation-mobile.png",
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "管理导航" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "打开管理导航" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "打开管理导航" }).click();
  await page
    .getByRole("link", { name: "审计日志", exact: true })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/admin\/audit$/, { timeout: 30000 });
  await expect(page.getByRole("list", { name: "审计日志" })).toContainText(
    "保存系统配置",
  );
  await fits(page);
  await page.screenshot({
    path: "outputs/ui-review/admin-table-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

/** 通过 CodeMirror 的复制事件读取完整源码，包括滚动区域外的行。 */
async function readCssSource(editor: Locator) {
  await editor.press("ControlOrMeta+a");
  return editor.evaluate((content) => {
    const clipboardData = new DataTransfer();
    content.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData }));
    return clipboardData.getData("text/plain");
  });
}

/** 已附带 CSS 的图集模板打开弹窗时直接显示纸面规则，应用后继续保留背景。 */
test("模板管理：默认显示图集模板自带 CSS", async ({ page }) => {
  const pathTemplate = collectionTemplates.find(({ id }) => id === "image-1-010")!;
  const sample = {
    ...template,
    id: pathTemplate.id,
    draft: {
      ...template.draft,
      ...pathTemplate,
      css: "",
      appearance: pathTemplate.publishedAppearance,
    },
    defaultAppearance: pathTemplate.publishedAppearance,
  };
  await fixture(page, "admin", sample);
  await page.goto("/admin/templates");
  await page.getByRole("link", { name: pathTemplate.name }).click();
  const paper = page.getByTestId("resume-paper");
  await expect(paper).toHaveCSS("background-image", /decorations\/1-010\.png/);
  // 图集专属样式使用自定义选项，移动端首屏即可看到选中状态。
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "展开排版设置" }).click();
  await page.locator(".settings-tabs").getByLabel("基础样式", { exact: true }).click();
  await expect(page.getByRole("button", { name: "自定义", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "墨格 · 经典", exact: true })).toHaveAttribute("aria-pressed", "false");
  // 预设会暂时移走图集装饰，恢复默认后重新应用图集随附的 CSS。
  await page.getByRole("button", { name: "留白 · 极简" }).click();
  await expect(paper).toHaveCSS("background-image", "none");
  await page.getByRole("button", { name: "恢复默认排版" }).click();
  await page.getByRole("dialog", { name: "恢复默认排版？" }).getByRole("button", { name: "恢复默认", exact: true }).click();
  await expect(paper).toHaveCSS("background-image", /decorations\/1-010\.png/);
  await page.getByRole("button", { name: "关闭模板排版" }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "模板 CSS", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "模板 CSS", exact: true });
  const baseTab = dialog.getByRole("tab", { name: "基础样式" });
  await expect(baseTab).toHaveAttribute("aria-selected", "true");
  const source = dialog.getByRole("textbox", { name: "当前纸张基础 CSS" });
  const visibleRules = await readCssSource(source);
  expect(visibleRules).toMatch(/^\/\*[^\n]+\*\/\n\.resume-paper \{[^}]*\/templates\/decorations\/1-010\.png/);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(source).toBeVisible();
  await expect(baseTab).toHaveAttribute("aria-selected", "true");
  await dialog.getByRole("tab", { name: "自定义 CSS" }).click();
  await expect(dialog.getByText("模板随附的 CSS 可在「基础样式」查看和编辑。")).toBeVisible();
  await dialog.getByRole("button", { name: "应用 CSS" }).click();
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(paper).toHaveCSS("background-image", /decorations\/1-010\.png/);
});

/** 后台原图模板分页后，整页装饰按原纸张定位绘制，正文切片保持透明。 */
test("模板管理：图片背景按纸张重复到续页", async ({ page }) => {
  const image = collectionTemplates.find(({ id }) => id === "image-1-009")!;
  const markdown = image.markdown + "\n\n" +
    "## 项目经历\n\n负责设计交付和业务验收。\n\n".repeat(45);
  const sample = {
    ...template,
    id: image.id,
    draft: { ...template.draft, ...image, markdown, appearance: image.publishedAppearance },
    defaultAppearance: image.publishedAppearance,
  };
  await fixture(page, "admin", sample);
  await page.goto(`/admin/templates/${image.id}`);
  const sheets = page.locator(".editor-paper-sheet");
  await expect(sheets.nth(1)).toBeVisible();
  for (const sheet of [sheets.first(), sheets.nth(1), sheets.last()]) {
    const background = sheet.locator(".editor-paper-background");
    await expect(background).toHaveCSS("background-image", /\/templates\/decorations\/1-009\.png/);
    await expect(background).toHaveCSS("background-position", "50% 0%");
    await expect(background).toHaveCSS("background-size", "100% auto");
    const content = sheet.locator(".editor-paper-slice > .resume-paper");
    await expect(content).toHaveCSS("background-image", "none");
    await expect(content).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});

/** 旧参考模板只保存版式标记，弹窗应将该版式的可编辑规则放在顶部。 */
test("模板管理：默认显示藏蓝侧栏模板自带 CSS", async ({ page }) => {
  const reference = referenceTemplates.find(({ id }) => id === "reference-navy-sidebar")!;
  const sample = {
    ...template,
    id: reference.id,
    draft: { ...template.draft, ...reference, appearance: reference.publishedAppearance },
    defaultAppearance: reference.publishedAppearance,
  };
  await fixture(page, "admin", sample);
  await page.goto("/admin/templates");
  await page.getByRole("link", { name: reference.name }).click();
  const paper = page.getByTestId("resume-paper");
  const sidebar = paper.locator('[data-column="left"]');
  await expect(sidebar).toHaveCSS("background-color", "rgb(36, 67, 95)");
  await page.getByRole("button", { name: "模板 CSS", exact: true }).click();
  const css = page.getByRole("dialog", { name: "模板 CSS", exact: true });
  const baseTab = css.getByRole("tab", { name: "基础样式" });
  await expect(baseTab).toHaveAttribute("aria-selected", "true");
  const editor = css.getByRole("textbox", { name: "当前纸张基础 CSS" });
  const source = await readCssSource(editor);
  expect(source).toMatch(/^\.resume-paper\[data-paper-variant=[^\]]*navy-sidebar/);
  const edited = source.replace("background-color: rgb(36, 67, 95);", "background-color: #123456;");
  expect(edited).not.toBe(source);
  await editor.fill(edited);
  await expect(css.getByRole("region", { name: "实时纸面预览" }).locator('[data-column="left"]')).toHaveCSS("background-color", "rgb(18, 52, 86)");
  await css.getByRole("button", { name: "应用 CSS" }).click();
  await expect(sidebar).toHaveCSS("background-color", "rgb(18, 52, 86)");

  // 保存预设后重新进工作台，切回自定义仍能恢复编辑过的模板侧栏。
  await page.getByRole("button", { name: "展开排版设置" }).click();
  await page.locator(".settings-tabs").getByLabel("基础样式", { exact: true }).click();
  await page.getByRole("button", { name: "书页 · 雅致" }).click();
  await expect(paper).toHaveClass(/theme-serif/);
  await page.getByRole("button", { name: "关闭模板排版" }).click();
  const draftRequest = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/admin/templates"));
  await page.getByRole("button", { name: "保存草稿" }).click();
  const saved = (await draftRequest).postDataJSON().template;
  expect(saved.customAppearance).toMatchObject({ paperVariant: "navy-sidebar", baseCss: expect.stringContaining("#123456") });
  Object.assign(sample.draft, saved);
  await expect(page.getByRole("button", { name: "保存草稿" })).toBeDisabled();
  await page.reload();
  await expect(paper).toHaveClass(/theme-serif/);
  await page.getByRole("button", { name: "展开排版设置" }).click();
  await page.locator(".settings-tabs").getByLabel("基础样式", { exact: true }).click();
  await page.getByRole("button", { name: "自定义", exact: true }).click();
  await expect(sidebar).toHaveCSS("background-color", "rgb(18, 52, 86)");
  await page.getByRole("button", { name: "恢复默认排版" }).click();
  await page.getByRole("dialog", { name: "恢复默认排版？" }).getByRole("button", { name: "恢复默认", exact: true }).click();
  await expect(sidebar).toHaveCSS("background-color", "rgb(36, 67, 95)");
});

/** 验证双栏基础样式写入可编辑栏位，纸面和基础 CSS 反映同一布局。 */
test("模板管理：双栏基础样式同步正文与纸面", async ({ page }) => {
  await fixture(page, "admin", {
    ...template,
    draft: { ...template.draft, markdown: "# 林墨\n\n产品设计师\n\n## 工作经历\n\n负责项目设计。\n\n::: left\n项目名称\n:::\n\n::: right\n交付时间\n:::\n\n## 项目经验\n\n上线无障碍功能。" },
  });
  await page.goto("/admin/templates");
  await page.getByRole("link", { name: "墨格 · 专业简历" }).click();
  const rich = page.getByLabel("可视化简历编辑区");
  const paper = page.getByTestId("resume-paper");
  await expect(rich).toBeVisible();
  const rowRatio = paper.getByRole("separator", { name: "左右布局比例" });
  await rowRatio.press("Home");
  await expect(rowRatio).toHaveAttribute("aria-valuenow", "20");
  await page.getByRole("button", { name: "展开排版设置" }).click();
  await page.locator(".settings-tabs").getByLabel("基础样式", { exact: true }).click();
  const customStyle = page.getByRole("button", { name: "自定义", exact: true });
  await expect(customStyle).toHaveAttribute("aria-pressed", "true");
  const style = page.getByRole("button", { name: "双栏 · 简约", exact: true });
  // 缩略图用双栏网格显示布局，纸面则使用原稿写入的栏位。
  await expect(style.locator(".theme-mini-columns")).toHaveCSS("display", "grid");
  await style.click();
  await expect(style).toHaveAttribute("aria-pressed", "true");
  await customStyle.click();
  await expect(customStyle).toHaveAttribute("aria-pressed", "true");
  await expect(style).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "关闭模板排版" }).click();

  const richColumns = rich.locator(':scope > [data-columns="true"]');
  const paperColumns = paper.locator(".resume-two-column");
  await expect(rich.locator(":scope > h1")).toHaveText("林墨");
  await expect(richColumns).toHaveCount(1);
  await expect(richColumns.locator('[data-column="left"]')).toContainText("负责项目设计。");
  await expect(richColumns.locator('[data-column="right"]')).toContainText("上线无障碍功能。");
  await expect(paper).toHaveCSS("column-count", "auto");
  await expect(paperColumns.locator('[data-column="left"]')).toContainText("工作经历");
  await expect(paperColumns.locator('[data-column="right"]')).toContainText("项目经验");
  const resize = paperColumns.getByRole("separator", { name: "双栏比例" });
  await expect(resize).toBeVisible();
  const previousRatio = Number(await resize.getAttribute("aria-valuenow"));
  await resize.press("ArrowRight");
  await expect(resize).toHaveAttribute("aria-valuenow", String(previousRatio + 1));
  await expect(rowRatio).toHaveAttribute("aria-valuenow", "20");

  await page.getByRole("button", { name: "模板 CSS", exact: true }).click();
  const css = page.getByRole("dialog", { name: "模板 CSS", exact: true });
  const customCss = css.getByRole("textbox", { name: "自定义 CSS" });
  const livePreview = css.getByRole("region", { name: "实时纸面预览" });
  const liveHeading = livePreview.getByRole("heading", { name: "工作经历" });
  const heading = paper.getByRole("heading", { name: "工作经历" });
  const originalSize = await paper.locator("h2", { hasText: "工作经历" }).evaluate((element) => getComputedStyle(element).fontSize);
  await expect(liveHeading).toHaveCSS("font-size", originalSize);
  // 通用基础规则仍可切换查看，未带专属规则的模板直接进入自定义页签。
  await expect(css.getByRole("tab", { name: "自定义 CSS" })).toHaveAttribute("aria-selected", "true");
  // 自定义编辑器需补全纸张根节点，并把规则应用到预览中的整张纸。
  await customCss.pressSequentially(".resume-pap");
  await css.getByRole("option", { name: /\.resume-paper/ }).click();
  await customCss.pressSequentially(" { background-color: #f1f5f9; }");
  await expect(livePreview.locator(".resume-paper[data-css-preview-match]")).toHaveCSS("background-color", "rgb(241, 245, 249)");
  // 保留闭合花括号，在中间的空行逐字输入短前缀，复现行尾补全。
  await customCss.fill("h2{\n  \n}");
  await customCss.press("ArrowUp");
  await customCss.press("End");
  await customCss.pressSequentially("ba");
  const backgroundColor = css.getByRole("option", { name: "background-color", exact: true });
  await expect(backgroundColor).toBeVisible({ timeout: 5_000 });
  await backgroundColor.click();
  expect(await readCssSource(customCss)).toBe("h2{\n  background-color: \n}");
  // 普通键入应补全多行属性、边框缩写的末尾色值和带引号的字体名。
  await customCss.fill("h2 {\n  ");
  await customCss.pressSequentially("border-bottom-c");
  await css.getByRole("option", { name: "border-bottom-color", exact: true }).click();
  await customCss.pressSequentially("#334");
  await css.getByRole("option", { name: "#334155", exact: true }).click();
  await customCss.pressSequentially(';\n  border: 1px solid #334');
  await css.getByRole("option", { name: "#334155", exact: true }).click();
  await customCss.pressSequentially(';\n  font-family: "Ping');
  await css.getByRole("option", { name: '"PingFang SC"', exact: true }).click();
  await customCss.pressSequentially(";\n}");
  await expect(liveHeading).toHaveCSS("border-bottom-color", "rgb(51, 65, 85)");
  await expect(liveHeading).toHaveCSS("font-family", /PingFang SC/);
  await customCss.fill("");
  await css.getByRole("button", { name: "添加自定义规则" }).click();
  await css.getByRole("option", { name: "font-size", exact: true }).click();
  await expect(css.getByRole("option", { name: "14px", exact: true })).toBeVisible();
  await customCss.pressSequentially("17p");
  await css.getByRole("option", { name: "17px", exact: true }).click();
  await customCss.press("Semicolon");
  await expect(liveHeading).toHaveCSS("font-size", "17px");
  await css.getByRole("button", { name: "添加自定义规则" }).click();
  await expect(customCss).toContainText(/font-size: 17px;[\s\S]*h2/);
  const savedCss = ".resume-paper { background-color: #f1f5f9; }\nh2 { letter-spacing: 3px; }";
  await customCss.fill(savedCss);
  // 桌面将两块操作区并排，扩大编辑区并保留完整的可滚动纸面。
  const editorBox = await customCss.boundingBox({ timeout: 5_000 });
  const previewBox = await livePreview.boundingBox({ timeout: 5_000 });
  expect(editorBox!.height).toBeGreaterThan(400);
  expect(previewBox!.x).toBeGreaterThan(editorBox!.x + editorBox!.width);
  await expect(liveHeading).toHaveCSS("letter-spacing", "3px");
  await css.getByRole("tab", { name: "基础样式" }).click();
  const baseCss = css.getByRole("textbox", { name: "当前纸张基础 CSS" });
  const source = await readCssSource(baseCss);
  expect(source).toContain("编辑器与纸面共用的独立双栏");
  // 基础样式支持直接编辑现有声明，章节标题的可见样式随之更新。
  const edit = source.replace("font-size: 1.16em;", "font-size: 1.5em;");
  expect(edit).not.toBe(source);
  await baseCss.fill(edit);
  await expect(liveHeading).toHaveCSS("font-size", "18px");
  await expect(liveHeading).toHaveCSS("letter-spacing", "3px");
  await css.getByRole("button", { name: "应用 CSS" }).click();
  await expect(heading).toHaveCSS("font-size", "18px");
  await expect(heading).toHaveCSS("letter-spacing", "3px");
  await expect(paper).toHaveCSS("background-color", "rgb(241, 245, 249)");
  await page.getByRole("button", { name: "模板 CSS", exact: true }).click();
  await css.getByRole("tab", { name: "基础样式" }).click();
  expect(await readCssSource(baseCss)).toContain("font-size: 1.5em;");
  await css.getByRole("button", { name: "取消", exact: true }).click();

  // 草稿只保存改动过的基础声明，自定义规则仍保存到原字段。
  const draftRequest = page.waitForRequest((request) =>
    request.method() === "POST" && request.url().endsWith("/admin/templates"),
  );
  await page.getByRole("button", { name: "保存草稿", exact: true }).click();
  expect((await draftRequest).postDataJSON().template.appearance).toMatchObject({
    css: savedCss,
    baseCss: ".resume-paper h2 {\n  font-size: 1.5em;\n}",
    templateBaseStyle: "custom",
  });
});

/** 验证概况、组合筛选和窄屏发布菜单使用同一份模板数据。 */
test("模板管理：状态概况、组合筛选与手机发布", async ({ page }, testInfo) => {
  await fixture(page);
  const premium = {
    ...template,
    id: "premium-draft",
    position: 2,
    active: false,
    draft: { ...template.draft, name: "设计师模板", premium: true },
    published: null as typeof template.draft | null,
  };
  const catalog = [
    {
      ...template,
      draft: { ...template.draft, customAppearance: { color: "#4f6ee5" } },
      published: template.draft,
    },
    premium,
  ];
  await page.route("**/api/platform/admin/templates?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const status = params.get("filter");
    const tier = params.get("tier");
    const q = params.get("q") ?? "";
    const rows = catalog.filter(
      (entry) =>
        (entry.id.includes(q) || entry.draft.name.includes(q)) &&
        (status === "all" || entry.active === (status === "active")) &&
        (tier === "all" || entry.draft.premium === (tier === "premium")),
    );
    const active = catalog.filter((entry) => entry.active).length;
    await route.fulfill({
      json: { rows, total: rows.length, page: 1, size: 15, summary: { all: catalog.length, active, inactive: catalog.length - active } },
    });
  });
  await page.route("**/api/platform/admin/templates/premium-draft", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ active: !premium.active });
    premium.active = !premium.active;
    premium.published = premium.draft;
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto("/admin/templates?filter=free");
  const states = page.getByRole("region", { name: "按发布状态筛选" });
  await expect(states.getByRole("button", { name: /全部模板/ })).toContainText("2");
  await expect(page.getByRole("grid")).toContainText("墨格 · 专业简历");
  await expect(page.getByRole("grid")).not.toContainText("有未发布修改");
  await page.screenshot({ path: testInfo.outputPath("template-catalog-desktop.png") });
  await states.getByRole("button", { name: /未上架/ }).click();
  await expect(page).toHaveURL(/tier=free/);
  await expect(page).toHaveURL(/filter=inactive/);
  const emptyResults = page.getByText("没有符合条件的记录").filter({ visible: true });
  await expect(emptyResults).toBeVisible();
  await page.getByRole("button", { name: /筛选模板权益/ }).click();
  await page.getByRole("option", { name: "高级模板", exact: true }).click();
  await expect(page).toHaveURL(/tier=premium/);
  const search = page.getByPlaceholder("搜索模板名称或编号…");
  await search.fill("premium-draft");
  await search.press("Enter");
  await expect(page).toHaveURL(/q=premium-draft/);
  await expect(page.getByRole("grid")).toContainText("设计师模板");

  await page.setViewportSize({ width: 390, height: 844 });
  const record = page.getByRole("list", { name: "模板管理", exact: true });
  await expect(record.getByRole("link", { name: "编辑", exact: true }))
    .toHaveAttribute("href", "/admin/templates/premium-draft");
  await fits(page);
  await record.getByRole("button", { name: "设计师模板的发布操作" }).click();
  await page.getByRole("menuitem", { name: "发布已保存草稿" }).click();
  const confirmation = page.getByRole("dialog", { name: "发布已保存草稿" });
  await confirmation.getByRole("button", { name: "发布已保存草稿" }).click();
  await expect(confirmation).toBeHidden();
  await expect(states.getByRole("button", { name: /已发布/ })).toContainText("2");
  await expect(emptyResults).toBeVisible();
  await page.getByRole("button", { name: "清除筛选" }).click();
  await expect(record.getByRole("listitem")).toHaveCount(2);
  // 下架仍经过确认，已发布过的模板与新草稿使用不同状态。
  await record.getByRole("button", { name: "设计师模板的发布操作" }).click();
  await page.getByRole("menuitem", { name: "下架模板" }).click();
  const unpublish = page.getByRole("dialog", { name: "下架模板" });
  await unpublish.getByRole("button", { name: "下架模板" }).click();
  await expect(unpublish).toBeHidden();
  await expect(record.getByText("已下架", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("template-catalog-mobile.png") });
});

/** 验证模板入口收敛后，单页仍可从预览页脚切换并保存章节布局。 */
test("模板编辑：单页切换和自由布局", async ({ page }) => {
  test.setTimeout(60_000);
  await fixture(page);
  await page.goto("/admin/templates");
  // 列表只保留常规入口；流式响应通过页面内容确认旧地址已失效。
  await expect(page.getByRole("link", { name: "新增模板", exact: true }))
    .toHaveAttribute("href", "/admin/templates/new");
  await expect(page.locator('a[href$="/design-v2"]')).toHaveCount(0);
  for (const id of ["new", "moge"]) {
    await page.goto(`/admin/templates/${id}/design-v2`);
    await expect(page.getByRole("heading", { name: "404", exact: true })).toBeVisible();
  }
  await page.goto("/admin/templates");
  await page.getByRole("link", { name: "编辑", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/templates\/moge$/);

  const preview = page.locator(".preview-panel");
  const footer = preview.locator(".editor-pane-footer");
  const paged = footer.getByRole("button", { name: "分页预览", exact: true });
  await expect(paged).toHaveText("连续", { timeout: 8000 });
  const visual = page.getByLabel("可视化简历编辑区");
  await visual.getByText("React 和 TypeScript", { exact: true }).click();
  const marker = preview.locator(".paper-edit-highlight");
  await expect(marker).toBeVisible();
  await footer.getByText("自由布局", { exact: true }).click();
  await expect(marker).toBeVisible();
  await paged.click();
  const sheets = preview.locator(".editor-paper-sheet");
  await expect(sheets).toHaveCount(1);
  // 切到分页后覆盖层对齐可见的副本，连续纸面仅供排版测量。
  await expect.poll(async () => {
    const block = await sheets.getByText("React 和 TypeScript", { exact: true }).boundingBox();
    const highlight = await marker.boundingBox();
    return block && highlight ? Math.abs(highlight.y - block.y) : Infinity;
  }).toBeLessThan(2);
  const move = { name: "自由移动工作经历", exact: true };
  await sheets.getByRole("button", move).press("Shift+ArrowDown");
  const positioned = sheets.locator("[data-section-position]");
  await expect(positioned).toContainText("工作经历");
  await expect(positioned).toHaveCSS("padding", "6px");
  await sheets.getByRole("button", { name: "固定工作经历", exact: true }).click();
  await expect(sheets.getByRole("button", move)).toBeDisabled();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(footer.getByText("自由布局", { exact: true })).toBeInViewport();
  await footer.getByRole("button", { name: "连续排版", exact: true }).click();
  await expect(sheets).toHaveCount(0);
  await expect(preview.getByRole("button", move)).toBeDisabled();

  const saved = page.waitForRequest((request) =>
    request.method() === "POST" && request.url().endsWith("/admin/templates"),
  );
  await page.getByRole("button", { name: "保存草稿", exact: true }).click();
  expect((await saved).postDataJSON().template.appearance.sectionPositions).toMatchObject({
    '["工作经历",0]': { x: expect.any(Number), y: expect.any(Number), locked: true },
  });
});

/** 窄屏可从索引切换分组，在词条卡片中搜索和编辑。 */
test("字典管理：手机索引、搜索和词条编辑", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto("/admin/dictionary");

  const indexToggle = page.getByRole("button", { name: "字典索引", exact: true });
  await expect(indexToggle).toHaveAttribute("aria-expanded", "false");
  await indexToggle.click();
  const index = page.getByRole("navigation", { name: "字典索引" });
  await index.getByRole("button", { name: "订单状态 order.status" }).click();
  await expect(indexToggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("heading", { name: "订单状态" })).toBeFocused();

  const search = page.getByRole("searchbox", { name: "搜索子节点" });
  await search.fill("missing");
  await expect(page.getByText("没有符合条件的结果").filter({ visible: true })).toBeVisible();
  await search.fill("pending");
  const records = page.getByRole("list", { name: "订单状态字典节点" });
  await expect(records.getByText("待支付")).toBeVisible();
  await records.getByRole("button", { name: "编辑待支付" }).click();
  await expect(page.getByRole("dialog", { name: "编辑字典节点" }).getByLabel("Value")).toHaveValue("待支付");
  await page.getByRole("button", { name: "取消", exact: true }).click();

  // 手机可以使用显式移动按钮保存顺序。
  await indexToggle.click();
  await index.getByRole("button", { name: "模板分类 template.category" }).click();
  await page.getByRole("button", { name: "调整顺序" }).click();
  await page.getByRole("button", { name: "下移通用" }).click();
  await expect(page.getByRole("button", { name: "上移通用" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

/** 验证发布设置免填封面地址，并随字典选项提交自动生成的封面。 */
test("模板发布：提交选中的岗位和分类", async ({ page }) => {
  await fixture(page);
  await page.goto("/admin/templates/moge");
  await page.getByRole("button", { name: "发布设置" }).click();
  const settings = page.getByRole("dialog", { name: "发布设置" });
  await expect(settings.getByLabel("封面地址")).toHaveCount(0);
  await expect(settings.getByText("保存时会自动用模板第一页生成封面。")).toBeVisible();
  await expect(settings.getByText(/基础样式.*用于平台精选筛选/)).toBeVisible();
  await settings.getByRole("button", { name: /^查看全部岗位/ }).click();
  await expect(page.getByRole("option", { name: "通用", exact: true })).toBeVisible();
  await page.getByRole("option", { name: "产品设计师" }).click();
  await settings.getByRole("button", { name: /^查看全部分类/ }).click();
  await expect(page.getByRole("option", { name: "通用", exact: true })).toBeVisible();
  await page.getByRole("option", { name: "设计创意", exact: true }).click();
  const submitted = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/admin/templates"));
  await settings.getByRole("button", { name: "保存并发布" }).click();
  expect((await submitted).postDataJSON()).toMatchObject({
    publish: true,
    template: { role: "产品设计师", category: "设计创意" },
    coverImage: expect.stringMatching(/^\/9j\//),
  });
});

/** 验证模板可在共享编辑工作区分栏、排版并保存发布资料。 */
test("模板管理：设计工作区直接分栏并保存", async ({ page }) => {
  test.setTimeout(60_000);
  await fixture(page);
  await page.goto("/admin/templates");
  await page.locator("#admin-content").getByRole("link", { name: "字典管理", exact: true }).click();
  await page.getByRole("button", { name: /^模板分类 template\.category/ }).click();
  // 桌面字典工具栏保留同一行布局，搜索使用可访问的搜索控件。
  const dictionaryToolbar = page.getByRole("group", { name: "模板分类字典节点工具" });
  const dictionaryStatus = dictionaryToolbar.getByRole("button", { name: /筛选状态/ });
  const toolbarControls = [
    dictionaryToolbar.getByRole("searchbox", { name: "搜索子节点" }),
    dictionaryStatus,
    dictionaryToolbar.getByRole("button", { name: "显示列" }),
    dictionaryToolbar.getByRole("button", { name: "刷新列表" }),
  ];
  const toolbarPositions = await Promise.all(toolbarControls.map(async (control) => {
    const bounds = await control.boundingBox();
    if (!bounds) throw new Error("字典工具栏控件未显示");
    return bounds.y + bounds.height / 2;
  }));
  expect(Math.max(...toolbarPositions) - Math.min(...toolbarPositions)).toBeLessThan(8);
  await dictionaryStatus.click();
  await expect(page.getByRole("listbox", { name: "筛选状态" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "新增子节点", exact: true }).click();
  const addCategory = page.getByRole("dialog", { name: "新增字典节点" });
  await addCategory.getByLabel("Key", { exact: true }).fill("recruiting-acceptance");
  await addCategory.getByLabel("Value", { exact: true }).fill("招聘验收分类");
  await addCategory.getByLabel("其他属性 JSON", { exact: true }).fill('{"source":"e2e"}');
  await addCategory.getByRole("button", { name: "创建节点" }).click();
  await expect(page.getByRole("button", { name: "停用招聘验收分类" })).toBeVisible();
  await page.getByRole("button", { name: "编辑招聘验收分类" }).click();
  const editCategory = page.getByRole("dialog", { name: "编辑字典节点" });
  // 数字输入即使在桌面双栏表单中也应保持在弹窗边界内。
  const sortBounds = await editCategory.getByRole("spinbutton", { name: "排序" }).boundingBox();
  const dialogBounds = await editCategory.boundingBox();
  expect(sortBounds!.x + sortBounds!.width).toBeLessThanOrEqual(dialogBounds!.x + dialogBounds!.width);
  await editCategory.getByLabel("Value", { exact: true }).fill("招聘验收分类已修改");
  await editCategory.getByRole("button", { name: "保存修改" }).click();
  await expect(page.getByRole("button", { name: "停用招聘验收分类已修改" })).toBeVisible();
  await page.getByRole("link", { name: "返回平台管理", exact: true }).click();
  await page.getByRole("link", { name: "模板管理", exact: true }).click();
  await page.getByRole("link", { name: "新增模板", exact: true }).click();
  await expect(page.getByLabel("可视化简历编辑区")).toBeVisible();
  await page.getByRole("button", { name: "发布设置" }).click();
  const settings = page.getByRole("dialog", { name: "发布设置" });
  await expect(settings.getByRole("textbox", { name: "模板名称" })).toBeVisible();
  await expect(settings.getByLabel("风格名称", { exact: true })).toHaveCount(0);
  await expect(settings.getByLabel("目录排序", { exact: true })).toHaveCount(0);
  const category = settings.getByRole("combobox", { name: /^分类/ });
  await category.fill("招聘");
  await page.getByRole("option", { name: "招聘验收分类已修改", exact: true }).click();
  await expect(category).toHaveValue("招聘验收分类已修改");
  await settings.getByRole("button", { name: "关闭", exact: true }).last().click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("link", { name: "返回模板列表" }).click();
  await page.getByRole("link", { name: "墨格 · 专业简历" }).click();
  await expect(page.locator(".adm-heading")).toHaveCount(0);
  await expect(page.getByRole("separator", { name: "调整编辑区和预览区宽度" })).toBeVisible();

  // 实际点按跟随开关，关闭后可重新开启，模板草稿不会因此变脏。
  const sync = page.getByRole("switch", { name: "滚动跟随", exact: true });
  const syncControl = page.locator(".preview-sync .switch__control");
  await expect(sync).toBeChecked();
  await syncControl.click();
  await expect(sync).not.toBeChecked();
  await syncControl.click();
  await expect(sync).toBeChecked();
  const save = page.getByRole("button", { name: "保存草稿", exact: true });
  await expect(save).toBeDisabled();

  // 智能一页是纸张设置，开启后标记为待保存，恢复原值后草稿回到干净状态。
  const fit = page.getByRole("switch", { name: "智能一页", exact: true });
  await expect(fit).not.toBeChecked();
  await fit.press("Space");
  await expect(fit).toBeChecked();
  await expect(save).toBeEnabled();
  await fit.press("Space");
  await expect(fit).not.toBeChecked();
  await expect(save).toBeDisabled();

  const paper = page.getByTestId("resume-paper");
  const sidebar = paper.locator('[data-resume-column="sidebar"]');
  const main = paper.locator('[data-resume-column="main"]');
  /** 真实指针移动驱动捕获，过程中检查拖影和落点。 */
  async function drag(from: { x: number; y: number }, to: { x: number; y: number }, check?: () => Promise<void>) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await check?.();
    await page.mouse.up();
  }
  const handle = paper.getByRole("button", { name: "拖动技能", exact: true });
  await expect(handle).toBeVisible();
  const handleBox = await handle.boundingBox();
  const sourceBox = await main.boundingBox();
  if (!handleBox || !sourceBox) throw new Error("纸面内容把手未显示");
  await drag(
    { x: handleBox.x + handleBox.width / 2, y: handleBox.y + handleBox.height / 2 },
    { x: sourceBox.x + sourceBox.width * 0.84, y: handleBox.y + 7 },
    async () => {
      await expect(page.locator(".resume-design-ghost")).toHaveText("技能");
      await expect(paper.locator("[data-drop-highlight=column]")).toBeVisible();
    },
  );
  await expect(page.locator(".resume-design-ghost")).toHaveCount(0);
  await expect(sidebar.getByRole("heading", { name: "技能" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "工作经历" })).toBeVisible();

  // 在纸面用鼠标拖动项目乙，确认标题与详情一起移动且父章节仍在原位。
  const projectHandle = main.getByRole("button", { name: "拖动项目乙", exact: true });
  const projectBlocks = main.locator('[data-paper-drop="subsection"]');
  const firstProject = projectBlocks.filter({ has: page.getByRole("heading", { name: "项目甲", exact: true }) });
  await projectHandle.scrollIntoViewIfNeeded();
  const projectStart = await projectHandle.boundingBox();
  const projectTarget = await firstProject.boundingBox();
  if (!projectStart || !projectTarget) throw new Error("项目条目或拖动把手未显示");
  await drag(
    { x: projectStart.x + projectStart.width / 2, y: projectStart.y + projectStart.height / 2 },
    { x: projectTarget.x + projectTarget.width / 2, y: projectTarget.y + projectTarget.height / 4 },
    async () => {
      await expect(page.locator(".resume-design-ghost")).toHaveText("项目乙");
      await expect(firstProject).toHaveAttribute("data-drop-highlight", "before");
    },
  );
  await expect(main.locator("h3")).toHaveText(["项目乙", "项目甲"]);
  await expect(projectBlocks.first()).toContainText("项目乙的详情");
  await expect(main.getByRole("heading", { name: "项目经验", exact: true })).toBeVisible();
  // 键盘移动同一个条目后，焦点应跟随把手，便于连续调整。
  await projectHandle.press("ArrowDown");
  await expect(main.locator("h3")).toHaveText(["项目甲", "项目乙"]);
  await expect(projectHandle).toBeFocused();
  await projectHandle.press("ArrowUp");
  await expect(main.locator("h3")).toHaveText(["项目乙", "项目甲"]);
  const separator = page.getByRole("separator", { name: "双栏比例", exact: true });
  const initialWidth = await sidebar.evaluate((column) => column.clientWidth);
  const initialRatio = Number(await separator.getAttribute("aria-valuenow"));
  const rowSeparator = paper.locator(".resume-row .resume-column-resizer");
  await expect(rowSeparator).toHaveCount(1);
  const rowInitialRatio = Number(await rowSeparator.getAttribute("aria-valuenow"));
  const rowContainer = paper.locator(".resume-row");
  const readRowLeftRatio = () => rowContainer.evaluate((row) => {
    const left = row.querySelector(":scope > div:first-child")!;
    const gap = Number.parseFloat(getComputedStyle(row).columnGap);
    return Math.round(left.getBoundingClientRect().width * 100 / (row.clientWidth - gap));
  });
  // 左右布局尚未单独调宽时，修改双栏默认比例也只改变双栏。
  const layoutTrigger = page.getByRole("button", { name: "内容布局", exact: true });
  const width = page.getByRole("slider", { name: "双栏比例", exact: true });
  const beforeDefaultChange = await readRowLeftRatio();
  await layoutTrigger.click();
  await width.press("ArrowRight");
  await expect(separator).toHaveAttribute("aria-valuenow", String(initialRatio + 1));
  await expect(rowSeparator).toHaveAttribute("aria-valuenow", String(rowInitialRatio));
  await expect.poll(async () => Math.abs(await readRowLeftRatio() - beforeDefaultChange)).toBeLessThanOrEqual(1);
  await width.press("ArrowLeft");
  await expect(separator).toHaveAttribute("aria-valuenow", String(initialRatio));
  await page.keyboard.press("Escape");
  const rowSeparatorBox = await rowSeparator.boundingBox();
  if (!rowSeparatorBox) throw new Error("左右布局栏宽分隔条未显示");
  const rowSeparatorPoint = { x: rowSeparatorBox.x + rowSeparatorBox.width / 2, y: rowSeparatorBox.y + rowSeparatorBox.height / 2 };
  await drag(rowSeparatorPoint, { ...rowSeparatorPoint, x: rowSeparatorPoint.x - 18 });
  await expect.poll(async () => Number(await rowSeparator.getAttribute("aria-valuenow"))).toBeLessThan(rowInitialRatio);
  await expect.poll(readRowLeftRatio).toBeLessThan(rowInitialRatio);
  const rowIndependentRatio = Number(await rowSeparator.getAttribute("aria-valuenow"));
  const rowRenderedRatio = await readRowLeftRatio();
  const separatorBox = await separator.boundingBox();
  if (!separatorBox) throw new Error("纸面栏宽分隔条未显示");
  const separatorPoint = { x: separatorBox.x + separatorBox.width / 2, y: separatorBox.y + separatorBox.height / 2 };
  await drag(separatorPoint, { ...separatorPoint, x: separatorPoint.x - 24 });
  await expect.poll(async () => Number(await separator.getAttribute("aria-valuenow"))).toBeLessThan(initialRatio);
  await expect.poll(() => sidebar.evaluate((column) => column.clientWidth)).toBeGreaterThan(initialWidth);
  const independentRatio = Number(await separator.getAttribute("aria-valuenow"));
  const independentWidth = await sidebar.evaluate((column) => column.clientWidth);

  // 桌面工具栏只显示图标，弹出后仍能用键盘调节两栏比例。
  await expect(layoutTrigger).toHaveText("");
  await layoutTrigger.hover();
  await expect(page.getByRole("tooltip")).toHaveText("内容布局");
  await layoutTrigger.click();
  await width.focus();
  await width.press("Home");
  await width.press("ArrowRight");
  await page.keyboard.press("Escape");
  // 滑块覆盖此前单独调过的双栏，纸面实际宽度随之改变。
  await expect(separator).toHaveAttribute("aria-valuenow", "21");
  await expect(separator).toHaveAttribute("aria-valuetext", "左 21% · 右 79%");
  expect(independentRatio).not.toBe(21);
  await expect.poll(() => sidebar.evaluate((column) => column.clientWidth)).not.toBe(independentWidth);
  // 左右布局的独立设置仍保留。
  await expect(rowSeparator).toHaveAttribute("aria-valuenow", String(rowIndependentRatio));
  await expect.poll(async () => Math.abs(await readRowLeftRatio() - rowRenderedRatio)).toBeLessThanOrEqual(1);

  // 局部双栏也支持直接换位，触控拖动时显示同一套反馈。
  const rowLeft = paper.locator('[data-paper-drop="row"][data-drop-side="left"]');
  const rowRight = paper.locator('[data-paper-drop="row"][data-drop-side="right"]');
  const rowHandle = rowLeft.getByRole("button", { name: "拖动局部左栏内容" });
  await expect(rowHandle).toBeVisible();
  const rowStart = await rowHandle.boundingBox();
  const rowEnd = await rowRight.boundingBox();
  if (!rowStart || !rowEnd) throw new Error("局部双栏内容未显示");
  await drag(
    { x: rowStart.x + rowStart.width / 2, y: rowStart.y + rowStart.height / 2 },
    { x: rowEnd.x + rowEnd.width / 2, y: rowEnd.y + rowEnd.height / 2 },
  );
  await expect(rowLeft).toContainText("交付记录");

  // 验证 CSS 语法高亮及跨页签的撤销历史，再应用并保存覆盖规则。
  const css = "h2 {\n  letter-spacing: 3px;\n}";
  const cssTrigger = page.getByRole("button", { name: "模板 CSS", exact: true });
  await cssTrigger.click();
  const cssDialog = page.getByRole("dialog", { name: "模板 CSS", exact: true });
  await cssDialog.getByRole("tab", { name: "自定义 CSS" }).click();
  const cssSource = cssDialog.getByRole("textbox", { name: "自定义 CSS" });
  await cssSource.fill(css);
  await expect(cssSource.locator(".cm-line span").getByText("h2", { exact: true })).toBeVisible();
  await expect(cssDialog.getByRole("tabpanel", { name: "自定义 CSS" }).locator(".cm-lineNumbers")).toBeVisible();
  await cssDialog.getByRole("tab", { name: "基础样式" }).click();
  await expect(cssSource).toBeHidden();
  // 检查中文注释是否紧贴对应的纸张变量和基础规则。
  const baseCss = cssDialog.getByLabel("当前纸张基础 CSS");
  const source = await readCssSource(baseCss);
  expect(source).toMatch(/\/\* 左栏占[^\n]+\n\s*--resume-left-ratio:/);
  expect(source).toMatch(/\/\* 章节标题[^\n]+\n\.resume-paper h2/);
  await cssDialog.getByRole("tab", { name: "自定义 CSS" }).click();
  await cssSource.press("ControlOrMeta+z");
  await expect(cssSource).not.toContainText("letter-spacing: 3px;");
  await cssSource.press("ControlOrMeta+Shift+z");
  await expect(cssSource).toContainText("letter-spacing: 3px;");
  await cssDialog.getByRole("button", { name: "应用 CSS" }).click();
  await expect(sidebar.getByRole("heading", { name: "技能" })).toHaveCSS("letter-spacing", "3px");

  // 通过 V2 自带排版工具改字号，并确认纸张实时使用新字号。
  await page.getByRole("button", { name: "展开排版设置" }).click();
  const fontSize = page.getByRole("slider", { name: "正文大小", exact: true });
  await fontSize.focus();
  await fontSize.press("ArrowRight");
  await fontSize.press("ArrowRight");
  await expect(paper).toHaveCSS("font-size", "13px");
  await page.getByRole("button", { name: "关闭模板排版" }).click();

  const body = page.getByLabel("可视化简历编辑区");
  await body.focus();
  await body.getByRole("heading", { name: "技能", exact: true }).evaluate((heading) =>
    getSelection()?.collapse(heading, 0),
  );
  await page.keyboard.insertText("专业");
  await expect(sidebar.getByRole("heading", { name: "专业技能" })).toBeVisible();
  const draftRequest = page.waitForRequest((request) =>
    request.method() === "POST" && request.url().endsWith("/admin/templates"),
  );
  await page.getByRole("button", { name: "保存草稿", exact: true }).click();
  const { template: saved, position } = (await draftRequest).postDataJSON();
  expect(position).toBeUndefined();
  expect(saved.style).toBeUndefined();
  expect(saved).toMatchObject({ id: "moge", sidebarWidth: 79, css, appearance: { sidebarWidth: 79, fontSize: 13, css } });
  // 纸面换栏直接保存为可视化编辑器使用的独立双栏。
  expect(saved.markdown).toMatch(/::: column-right\n## 专业技能\n/);
  expect(saved.markdown).toMatch(/## 项目经验\s+### 项目乙\s+[-*] 项目乙的详情\s+### 项目甲/);
  await expect(page.getByRole("button", { name: "发布模板", exact: true })).toBeEnabled();
  await fits(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(sidebar.getByRole("heading", { name: "专业技能" })).toBeInViewport();
  // 窄屏预览仍可通过图标打开布局设置。
  await layoutTrigger.click();
  await expect(width).toBeVisible();
  await page.keyboard.press("Escape");
  await fits(page);

  // 用窄屏触控拖动三级条目后取消，验证清理反馈并保持项目顺序。
  const touch = await page.context().newCDPSession(page);
  await projectHandle.scrollIntoViewIfNeeded();
  const mobileHandle = await projectHandle.boundingBox();
  const mobileTarget = await firstProject.boundingBox();
  if (!mobileHandle || !mobileTarget) throw new Error("窄屏项目条目或把手未显示");
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x: mobileHandle.x + mobileHandle.width / 2, y: mobileHandle.y + mobileHandle.height / 2 }],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove", touchPoints: [{ x: mobileTarget.x + mobileTarget.width / 2, y: mobileTarget.y + mobileTarget.height * 0.75 }],
  });
  await expect(page.locator(".resume-design-ghost")).toHaveText("项目乙");
  await expect(firstProject).toHaveAttribute("data-drop-highlight", "after");
  await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await touch.detach();
  await expect(page.locator(".resume-design-ghost")).toHaveCount(0);
  await expect(main.locator("h3")).toHaveText(["项目乙", "项目甲"]);
  await expect(page.getByRole("button", { name: "保存草稿" })).toBeDisabled();

  // 窄屏打开时恢复已应用的 CSS，取消编写不会修改草稿。
  await cssTrigger.click();
  await cssDialog.getByRole("tab", { name: "自定义 CSS" }).click();
  await expect(cssSource).toBeEditable();
  await expect(cssSource).toContainText("letter-spacing: 3px;");
  await cssSource.fill("h2 { letter-spacing: 8px; }");
  await cssDialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(sidebar.getByRole("heading", { name: "专业技能" })).toHaveCSS("letter-spacing", "3px");
  await expect(page.getByRole("button", { name: "保存草稿" })).toBeDisabled();
  await fits(page);

  // 窄屏下可以通过名称定位并停用刚新增的词条。
  await page.goto("/admin/dictionary");
  await page.getByRole("button", { name: "字典索引", exact: true }).click();
  await page.getByRole("button", { name: /^模板分类 template\.category/ }).click();
  await page.getByRole("searchbox", { name: "搜索子节点" }).fill("招聘");
  const dictionaryRecords = page.getByRole("list", { name: "模板分类字典节点" });
  await expect(dictionaryRecords.getByText("设计创意")).toHaveCount(0);
  await page.getByRole("button", { name: "停用招聘验收分类已修改" }).click();
  await expect(page.getByRole("button", { name: "启用招聘验收分类已修改" })).toBeVisible();
  await fits(page);
});

/** 复现只有一个项目条目和页眉双栏中按单项拖放的场景。 */
/** 左侧正文的六点手柄与右侧纸面的左右落点都能修改同一份草稿。 */
test("正文块可拖入布局且纸面顶部可放到左右空白", async ({ page }) => {
  await fixture(page, "admin", {
    ...template,
    draft: {
      ...template.draft,
      markdown: "# 墨格\n\n**全栈工程师**\n\n::: left\nicon:email moge@example.com\n:::\n\n::: right\nicon:github github.com/moge\n:::\n\n## 工作经历\n负责工程交付。",
    },
  });
  await page.goto("/admin/templates");
  await page.getByRole("link", { name: "墨格 · 专业简历" }).click();
  const editor = page.getByLabel("可视化简历编辑区");
  const paper = page.getByTestId("resume-paper");
  const handle = page.getByRole("button", { name: "块操作", exact: true });
  const job = editor.getByText("全栈工程师", { exact: true });
  const left = editor.locator('[data-layout="left"]');
  const right = editor.locator('[data-layout="right"]');

  // 拖入右栏边框的留白，再从右栏把整段移到左栏。
  await job.hover();
  await expect(handle).toBeVisible();
  await drag(handle, right, 0.5, 0.12, page.locator('[data-editor-layout-drop="right"]'));
  await expect(right.locator("strong")).toHaveText("全栈工程师");
  await job.hover();
  await drag(handle, left, 0.5, 0.12, page.locator('[data-editor-layout-drop="left"]'));
  await expect(left.locator("strong")).toHaveText("全栈工程师");
  const paperLeft = paper.locator('[data-paper-drop="row"][data-drop-side="left"]');
  const paperRight = paper.locator('[data-paper-drop="row"][data-drop-side="right"]');
  await expect(paperLeft.locator("strong")).toHaveText("全栈工程师");

  // 左侧编辑器也可以把姓名拖进栏里，右侧继续显示一级标题。
  await editor.getByRole("heading", { name: "墨格", level: 1 }).hover();
  await drag(handle, right, 0.5, 0.12, page.locator('[data-editor-layout-drop="right"]'));
  await expect(paperRight.getByRole("heading", { name: "墨格", level: 1 })).toBeVisible();
  await paper.getByRole("button", { name: "拖动墨格", exact: true }).press("ArrowUp");
  const name = paper.getByRole("heading", { name: "墨格", level: 1 });
  await expect(paper.locator('[data-drop-top="true"] h1')).toHaveText("墨格");

  // 直接抓住姓名，落在纸张页边距的任意一侧也能完成换栏。
  await drag(name, paper, 0.025, 0.14, paperLeft.locator('xpath=self::*[@data-drop-highlight="column"]'));
  await expect(paperLeft.getByRole("heading", { name: "墨格", level: 1 })).toBeVisible();
  await paper.getByRole("button", { name: "拖动墨格", exact: true }).press("ArrowUp");
  await drag(name, paper, 0.975, 0.14, paperRight.locator('xpath=self::*[@data-drop-highlight="column"]'));
  await expect(right.getByRole("heading", { name: "墨格", level: 1 })).toBeVisible();
  await expect(name).toHaveCount(1);

  /** 使用 DOM 实际位置拖动，松手前等待布局落点高亮。 */
  async function drag(source: ReturnType<Page["locator"]>, target: ReturnType<Page["locator"]>, x: number, y: number, feedback: ReturnType<Page["locator"]>) {
    await expect(source).toBeVisible();
    const from = await source.boundingBox();
    const to = await target.boundingBox();
    if (!from || !to) throw new Error("内容块或拖放区域未显示");
    await page.mouse.move(from.x + Math.min(12, from.width / 2), from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width * x, to.y + to.height * y, { steps: 12 });
    await expect(feedback).toBeVisible({ timeout: 4000 });
    await page.mouse.up();
  }
});

/** 从旧模板的通栏直接生成左右栏，保存时保留一级标题和编辑后的正文。 */
test("纸面页眉可将姓名与职位拖进左右栏并返回顶部", async ({ page }) => {
  await fixture(page, "admin", {
    ...template,
    draft: { ...template.draft, markdown: "# 墨格\n全栈工程师\n\n## 工作经历\n负责工程交付。" },
  });
  await page.goto("/admin/templates");
  await page.getByRole("link", { name: "墨格 · 专业简历" }).click();
  const paper = page.getByTestId("resume-paper");
  const heading = paper.getByRole("heading", { name: "墨格", level: 1 });
  const title = paper.getByRole("button", { name: "拖动墨格", exact: true });
  const job = paper.getByRole("button", { name: "拖动全栈工程师", exact: true });
  const top = paper.locator('[data-paper-drop="header-lane"][data-drop-top]');
  const left = paper.locator('[data-paper-drop="row"][data-drop-side="left"]');
  const right = paper.locator('[data-paper-drop="row"][data-drop-side="right"]');

  // 拾取时临时左右落点才显示，松手后用实际双栏替换。
  const virtualRight = paper.locator('[data-header-lane-virtual][data-drop-side="right"]');
  await expect(page.getByLabel("可视化简历编辑区")).toBeVisible();
  await expect(title).toBeVisible();
  await expect(virtualRight).toBeHidden();
  const origin = await title.boundingBox();
  if (!origin) throw new Error("姓名把手未显示");
  const x = origin.x + origin.width / 2;
  const y = origin.y + origin.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 8, y + 4);
  await expect(virtualRight).toBeVisible();
  await moveTo(virtualRight);
  await expect(right.getByRole("heading", { name: "墨格", level: 1 })).toBeVisible();

  // 职位移进左栏后，顶部空白仍可接收姓名。
  await drop(job, left);
  await expect(left).toContainText("全栈工程师");
  await drop(title, top);
  await expect(top.getByRole("heading", { name: "墨格", level: 1 })).toBeVisible();
  await expect(heading).toHaveCount(1);

  // 键盘也能选择另一栏，再通过草稿请求确认保存的是实际布局。
  await title.press("ArrowRight");
  await expect(right.getByRole("button", { name: "拖动墨格", exact: true })).toBeFocused();
  const draftRequest = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/admin/templates"));
  await page.getByRole("button", { name: "保存草稿", exact: true }).click();
  const { template: saved } = (await draftRequest).postDataJSON();
  expect(saved.markdown).toMatch(/::: left\n全栈工程师\n:::\n+::: right\n# 墨格\n:::/);
  expect(saved.markdown).toContain("## 工作经历");
  await expect(paper).not.toContainText("<!--resume:header-->");
  await expect(page.getByLabel("可视化简历编辑区")).not.toContainText("<!--resume:header-->", { useInnerText: true });

  /** 松手前确认目标栏高亮，拖动坐标取落点内部。 */
  async function moveTo(destination: ReturnType<Page["locator"]>) {
    const rect = await destination.boundingBox();
    if (!rect) throw new Error("页眉落点未显示");
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2, { steps: 8 });
    await expect(destination).toHaveAttribute("data-drop-highlight", "column");
    await page.mouse.up();
  }

  /** 从可见的把手发起真实指针拖动，复用落点检查。 */
  async function drop(handle: ReturnType<Page["locator"]>, destination: ReturnType<Page["locator"]>) {
    const rect = await handle.boundingBox();
    if (!rect) throw new Error("页眉把手未显示");
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y + 4);
    await moveTo(destination);
  }
});

/** 验收项目跨章节、联系方式换栏和清空后可恢复的纸面操作。 */
test("纸面可将单个项目放入空章节，并逐项移动联系方式", async ({ page }) => {
  await fixture(page, "admin", {
    ...template,
    draft: {
      ...template.draft,
      markdown: "# 墨格\n\n全栈工程师\n\n::: left\nicon:email moge@example.com\n\nicon:phone 138 0000 0000\n:::\n\n::: right\nicon:location 上海 · 5 年工作经验\n\nicon:github github.com/moge\n:::\n\n## 项目经验\n\n### 视觉系统\n\n- 项目详情\n\n## 工作经历\n\n负责工程交付。",
    },
  });
  await page.goto("/admin/templates");
  await page.getByRole("link", { name: "墨格 · 专业简历" }).click();
  const paper = page.getByTestId("resume-paper");
  /** 通过真实指针拖放，并确认松手前显示可提交的落点。 */
  async function drop(name: string, target: ReturnType<Page["locator"]>, highlight = target) {
    const handle = paper.getByRole("button", { name: `拖动${name}`, exact: true });
    await handle.scrollIntoViewIfNeeded({ timeout: 4000 });
    const source = (await handle.boundingBox())!;
    const dest = (await target.boundingBox())!;
    await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(dest.x + dest.width / 2, dest.y + dest.height * 0.75, { steps: 8 });
    await expect(highlight).toHaveAttribute("data-drop-highlight", /^(after|column)$/, { timeout: 4000 });
    await page.mouse.up();
  }
  const work = paper.locator('[data-paper-drop="section"][data-drop-start]').filter({ has: page.getByRole("heading", { name: "工作经历", exact: true }) });
  await drop("视觉系统", work);
  await expect(work.locator("h3")).toHaveText("视觉系统");
  await expect(work).toContainText("项目详情");
  await expect(paper.getByRole("heading", { name: "视觉系统", exact: true })).toHaveCount(1);

  const left = paper.locator('[data-paper-drop="row"][data-drop-side="left"]');
  const right = paper.locator('[data-paper-drop="row"][data-drop-side="right"]');
  const github = right.locator('[data-paper-drop="row-item"]').filter({ hasText: "github.com/moge" });
  // 旧模板已有联系方式双栏，姓名可直接插入其中，再返回顶部通栏。
  await drop("墨格", github);
  await expect(right.locator('[data-paper-drop="row-item"]').last().locator("h1")).toHaveText("墨格");
  await paper.getByRole("button", { name: "拖动墨格", exact: true }).press("ArrowUp");
  await expect(paper.locator('[data-paper-drop="header-lane"][data-drop-top] h1')).toHaveText("墨格");
  await drop("邮箱", github);
  await expect(right.getByRole("link", { name: "moge@example.com" })).toHaveAttribute("href", "mailto:moge@example.com");
  await expect(left).toContainText("138 0000 0000");
  await drop("电话", github);
  const items = '[data-paper-drop="row-item"]';
  await expect(left).toBeVisible();
  await expect(left.locator(items)).toHaveCount(0);
  await expect(right).toContainText("138 0000 0000");
  const email = right.locator(items).filter({ hasText: "moge@example.com" });
  await drop("电话", email);
  await expect(right.locator(items).last()).toContainText("138 0000 0000");
  await drop("地点", left);
  await expect(left).toContainText("上海 · 5 年工作经验");
  await expect(right).toContainText("github.com/moge");

  // 键盘换栏后把手保持焦点，可继续反向换栏。
  const githubHandle = paper.getByRole("button", { name: "拖动GitHub", exact: true });
  await githubHandle.press("Enter");
  await expect(left.getByRole("button", { name: "拖动GitHub", exact: true })).toBeFocused();
  await githubHandle.press("Enter");
  await expect(right.locator(items).last()).toContainText("github.com/moge");

  // 窄屏切到预览后，从右向左触控拖动邮箱并提交草稿。
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  const emailHandle = right.getByRole("button", { name: "拖动邮箱", exact: true });
  await emailHandle.scrollIntoViewIfNeeded();
  const emailPoint = await emailHandle.boundingBox();
  const location = left.locator(items).filter({ hasText: "上海 · 5 年工作经验" });
  const locationPoint = await location.boundingBox();
  if (!emailPoint || !locationPoint) throw new Error("窄屏联系方式未显示");
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x: emailPoint.x + emailPoint.width / 2, y: emailPoint.y + emailPoint.height / 2 }],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove", touchPoints: [{ x: locationPoint.x + locationPoint.width / 2, y: locationPoint.y + locationPoint.height * 0.75 }],
  });
  await expect(location).toHaveAttribute("data-drop-highlight", "after");
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.detach();
  await expect(left.getByRole("link", { name: "moge@example.com" })).toHaveAttribute("href", "mailto:moge@example.com");
  const draftRequest = page.waitForRequest((request) =>
    request.method() === "POST" && request.url().endsWith("/admin/templates"),
  );
  await page.getByRole("button", { name: "保存草稿", exact: true }).click();
  const { template: saved } = (await draftRequest).postDataJSON();
  expect(saved.markdown).toMatch(/::: left\n[^]*?上海 · 5 年工作经验[^]*?mailto:moge@example\.com[^]*?\n:::/);
  expect(saved.markdown).toMatch(/## 工作经历[^]*?### 视觉系统[^]*?项目详情/);
});

/** 审核纸面默认可读，当前稿和发布稿可切换，决议绑定当前修订。 */
test("社区模板审核可比较纸面并确认决议", async ({ page }, testInfo) => {
  await fixture(page);
  const draft = {
    name: "社区设计稿", category: "设计创意", price: 10, description: "产品设计师的项目经历。",
    markdown: "# 当前示例\n\n## 项目经历\n\n负责产品交付。",
    appearance: { ...defaultAppearance, paperSize: "a5" },
  };
  const published = { ...draft, markdown: "# 已发布示例", appearance: { ...draft.appearance, paperSize: "letter" } };
  let status = "pending";
  let rejectFirst = true;
  const decisions: unknown[] = [];
  await page.route("**/api/platform/admin/community?*", route => route.fulfill({ json: {
    rows: status === "pending" ? [{ id: "review-id", draft, status, draftRevision: 2, active: true,
      author: wallet, nickname: "示例作者" }] : [],
    total: status === "pending" ? 1 : 0, page: 1, size: 15,
  } }));
  await page.route("**/api/platform/admin/community/review-id", route => route.fulfill({ json: {
    id: "review-id", status, draft, published, revision: 2, publishedRevision: 1, active: true,
  } }));
  await page.route("**/api/platform/admin/community/review-id/review", route => {
    const decision = route.request().postDataJSON();
    decisions.push(decision);
    if (rejectFirst) {
      rejectFirst = false;
      return route.fulfill({ status: 503, json: { message: "审核服务暂不可用" } });
    }
    status = decision.approve ? "draft" : "returned";
    return route.fulfill({ json: { ok: true } });
  });

  await page.goto("/admin/community");
  await page.getByRole("button", { name: "查看稿件" }).click();
  const review = page.getByRole("region", { name: draft.name });
  await expect(review).toBeFocused();
  await expect(review.getByText("示例作者")).toBeVisible();
  // 默认打开当前稿，能以原尺寸阅读并在一处同时看到两个版本。
  const appearance = review.getByRole("region", { name: "纸面设置" });
  const currentPaper = review.getByRole("region", { name: "当前稿纸面" });
  await expect(currentPaper.getByRole("heading", { name: "当前示例" })).toBeVisible();
  await expect(appearance).toBeHidden();
  const zoom = review.getByRole("button", { name: "原尺寸" });
  await zoom.click();
  await expect(currentPaper.locator(".resume-paper")).toHaveCSS("zoom", "1");
  await zoom.click();
  await review.getByRole("radio", { name: "对照版本" }).click();
  await expect(currentPaper.getByRole("heading", { name: "当前示例" })).toBeVisible();
  await expect(review.getByRole("region", { name: "已发布版纸面" }).getByRole("heading", { name: "已发布示例" })).toBeVisible();
  await review.screenshot({ path: testInfo.outputPath("community-review-comparison.png") });
  await review.getByRole("radio", { name: "模板封面" }).click();
  await expect(review.getByText("当前稿件未附封面。")).toBeVisible();
  await review.getByRole("radio", { name: "查看源码" }).click();
  await expect(review.locator("pre").filter({ hasText: "# 当前示例" })).toBeVisible();
  await review.getByRole("radio", { name: "当前纸面" }).click();
  await review.screenshot({ path: testInfo.outputPath("community-review-desktop.png") });

  await page.setViewportSize({ width: 390, height: 844 });
  await zoom.click();
  await expect.poll(() => currentPaper.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await fits(page);
  await zoom.click();
  await review.getByText("当前稿的纸面设置", { exact: true }).click();
  await expect(review.getByRole("region", { name: "稿件概况" }).getByText("A5", { exact: true })).toBeVisible();
  await expect(appearance.getByText("证件照", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("community-review-details-mobile.png") });
  await review.getByRole("button", { name: "审核决议" }).click();
  await expect(review.getByRole("button", { name: "退回修改" })).toBeInViewport();
  await review.getByRole("button", { name: "退回修改" }).click();
  await expect(review.getByRole("textbox", { name: "退回原因" })).toBeFocused();
  await expect(review.getByRole("button", { name: "确认退回" })).toBeDisabled();
  await review.getByRole("textbox", { name: "退回原因" }).fill("请删除项目中的私人号码");
  await page.screenshot({ path: testInfo.outputPath("community-review-mobile.png") });
  await fits(page);
  await review.getByRole("button", { name: "确认退回" }).click();
  await expect(review.getByText("审核服务暂不可用")).toBeVisible();
  await expect(review.getByRole("textbox", { name: "退回原因" })).toHaveValue("请删除项目中的私人号码");
  await review.getByRole("button", { name: "确认退回" }).click();
  await expect(review).toBeHidden();
  await expect(page.getByRole("heading", { name: "社区模板与审核" })).toBeVisible();
  expect(decisions).toEqual(Array.from({ length: 2 }, () => ({ revision: 2, approve: false, reason: "请删除项目中的私人号码" })));

  // 再次打开待审稿，核对通过只在确认时请求。
  status = "pending";
  await page.reload();
  await page.getByRole("button", { name: "查看稿件" }).click();
  await review.getByRole("button", { name: "通过并上架", exact: true }).click();
  expect(decisions).toHaveLength(2);
  await review.getByRole("button", { name: "确认通过并上架" }).click();
  await expect(review).toBeHidden();
  await expect(page.getByRole("heading", { name: "社区模板与审核" })).toBeVisible();
  expect(decisions[2]).toEqual({ revision: 2, approve: true, reason: "" });
});
