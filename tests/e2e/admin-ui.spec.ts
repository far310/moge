import { test, expect as baseExpect, type Locator, type Page } from "@playwright/test";
import { configSchema } from "@/features/admin/settings/schema";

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
        config,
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
    else if (path === "admin/workspace")
      data = {
        headId: null,
        publishedId: null,
        current: config,
        draft: null,
        versions: [],
        secretChanges: {},
      };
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
            action: "config.draft",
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
    } else if (path === "admin/template-dictionary" || path === "admin/dictionary") {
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
      } else if (path === "admin/dictionary") {
        // 发布表单也能读到树接口中刚维护的词条，模拟真实的兼容读取。
        const roots = new Map(dictionaryTree.filter((node) => !node.parentId).map((node) => [node.id, node.key]));
        data = dictionaryTree.flatMap((node) => {
          const namespace = roots.get(node.parentId ?? "");
          return namespace ? [{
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
      data = { rows: [sample], total: 1, page: 1, size: 15 };
    else if (path === "admin/templates/moge") data = sample;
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
  await page.route("**/api/platform/admin/users?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const current = Number(params.get("page")) || 1;
    const size = Number(params.get("size")) || 15;
    let rows = Array.from({ length: 35 }, (_, index) => ({
      id: `user-${index}`,
      wallet: `0x${String(index).padStart(40, "0")}`,
      nickname: `创作者 ${index + 1}`,
      credits: 100 + index,
      vip: index % 3 === 0,
      createdAt: new Date(Date.UTC(2026, 10, index + 1)).toISOString(),
    }));
    if (params.get("direction") === "desc") rows = rows.reverse();
    await route.fulfill({
      json: {
        rows: rows.slice((current - 1) * size, current * size),
        total: 35,
        page: current,
        size,
      },
    });
  });
  // 模拟记账和权限保存，验证实际写入的字段以及弹窗内的刷新。
  let balance = 100;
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
      expect({ amount, reason }).toEqual({
        amount: 5,
        reason: "补发测试积分",
      });
      balance += amount;
      await route.fulfill({ json: { id: "user-0" } });
      return;
    }
    await route.fulfill({
      json: {
        balance,
        rows:
          balance === 100
            ? []
            : [
                {
                  id: "adjustment-1",
                  amount: 5,
                  balance,
                  reason: "补发测试积分",
                  kind: "adjustment",
                  createdAt: timestamp,
                },
              ],
        total: balance === 100 ? 0 : 1,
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
  await creditDialog.getByLabel("积分调整原因").fill("补发测试积分");
  await amountField.fill("-101");
  await amountField.press("Tab");
  await expect(
    creditDialog.getByText("余额不足", { exact: true }),
  ).toBeVisible();
  await expect(
    creditDialog.getByRole("button", { name: "扣减并记入流水" }),
  ).toBeDisabled();
  await amountField.fill("5");
  await amountField.press("Tab");
  await expect(creditDialog.getByText("增加 5", { exact: true })).toBeVisible();
  await creditDialog.getByRole("button", { name: "调整并记入流水" }).click();
  await expect(
    creditDialog
      .getByRole("grid", { name: "用户积分流水" })
      .getByText("+5", { exact: true }),
  ).toBeVisible();
  await expect(
    creditDialog.getByText("105 积分", { exact: true }),
  ).toBeVisible();
  await creditDialog.getByRole("tab", { name: "社区权限" }).click();
  await creditDialog.getByRole("button", { name: /模板获取权限/ }).click();
  await page.getByRole("option", { name: "暂停获取模板" }).click();
  await expect(creditDialog.getByText("有未保存的变更")).toBeVisible();
  await expect(
    creditDialog.getByText("社区权限正常", { exact: true }),
  ).toBeVisible();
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
  await expect(
    creditDialog.getByText("社区权限受限", { exact: true }),
  ).toBeVisible();
  await expect(creditDialog.getByText("有未保存的变更")).toHaveCount(0);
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
  await page.getByRole("button", { name: /筛选列表/ }).click();
  await page.getByRole("option", { name: "免费模板", exact: true }).click();
  await expect(page).toHaveURL(/filter=free/);
  await page.screenshot({
    path: "outputs/ui-review/admin-templates-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "AI 设置", exact: true })
    .first()
    .click();
  await expect(
    page.getByLabel("服务商显示名称", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "内容润色", exact: true }).click();
  await page.getByLabel("服务商显示名称", { exact: true }).fill("测试服务商");
  await page.getByRole("tab", { name: "简历诊断", exact: true }).click();
  await page.getByRole("tab", { name: "内容润色", exact: true }).click();
  await expect(page.getByLabel("服务商显示名称", { exact: true })).toHaveValue(
    "测试服务商",
  );
  await page.getByRole("button", { name: "输入输出限制与估算费率" }).click();
  await expect(page.getByLabel("输入字符上限", { exact: true })).toBeVisible();
  await page.screenshot({
    path: "outputs/ui-review/admin-settings-desktop.png",
    fullPage: true,
  });
  // Discard only mocked in-browser form inputs.
  page.on("dialog", (d) => d.accept());
  await page.getByRole("link", { name: "支付与权益", exact: true }).click();
  await expect(
    page.getByLabel("免费用户简历份数", { exact: true }),
  ).toHaveValue("3");
  await page.getByRole("link", { name: "订单管理", exact: true }).click();
  await expect(
    page
      .getByRole("grid", { name: "订单管理" })
      .getByText("暂无记录", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "配置发布", exact: true })
    .first()
    .click();
  await expect(
    page.getByText("当前没有待发布变更", { exact: true }),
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
    "保存配置草稿",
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
  const style = page.getByRole("button", { name: "双栏 · 简约", exact: true });
  // 缩略图用双栏网格显示布局，纸面则使用原稿写入的栏位。
  await expect(style.locator(".theme-mini-columns")).toHaveCSS("display", "grid");
  await style.click();
  await expect(style).toHaveAttribute("aria-pressed", "true");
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
  // 桌面将两块操作区并排，扩大编辑区并保留完整的可滚动纸面。
  const editorBox = await customCss.boundingBox();
  const previewBox = await livePreview.boundingBox();
  expect(editorBox!.height).toBeGreaterThan(400);
  expect(previewBox!.x).toBeGreaterThan(editorBox!.x + editorBox!.width);
  await customCss.fill("h2 { letter-spacing: 3px; }");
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
    css: "h2 { letter-spacing: 3px; }",
    baseCss: ".resume-paper h2 {\n  font-size: 1.5em;\n}",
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

/** 验证发布设置可从完整字典选择，并把两项与发布动作一起提交。 */
test("模板发布：提交选中的岗位和分类", async ({ page }) => {
  await fixture(page);
  await page.goto("/admin/templates/moge");
  await page.getByRole("button", { name: "发布设置" }).click();
  const settings = page.getByRole("dialog", { name: "发布设置" });
  await settings.getByRole("button", { name: /^查看全部岗位/ }).click();
  await page.getByRole("option", { name: "产品设计师" }).click();
  await settings.getByRole("button", { name: /^查看全部分类/ }).click();
  await expect(page.getByRole("option", { name: "通用", exact: true })).toBeVisible();
  await page.getByRole("option", { name: "设计创意", exact: true }).click();
  const submitted = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/admin/templates"));
  await settings.getByRole("button", { name: "保存并发布" }).click();
  expect((await submitted).postDataJSON()).toMatchObject({
    publish: true,
    template: { role: "产品设计师", category: "设计创意" },
  });
});

/** 确认模板直接使用 V2 工作区，且分栏、排版和发布资料均可保存。 */
test("模板管理：V2 设计工作区直接分栏并保存", async ({ page }) => {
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
