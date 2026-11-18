import { test, expect as baseExpect, type Page } from "@playwright/test";
import { configSchema } from "@/features/admin/settings/schema";

// Visual/interaction fixtures stay inside the browser; no real admin writes.
const expect = baseExpect.configure({ timeout: 30000 });
test.use({ reducedMotion: "reduce" });
test.setTimeout(180000);
const config = configSchema.parse({});
const wallet = "0x1234567890123456789012345678901234567890";
const timestamp = "2026-11-14T08:00:00.000Z";
async function fixture(
  page: Page,
  role: "admin" | "anonymous" | "peer" = "admin",
) {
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
        account: { users: 1284, vip: 86 },
        traffic: { views: 6542, downloads: 328, visitors: 2100 },
        templates: { total: 12, active: 8 },
        orders: [
          { status: "confirmed", count: 86 },
          { status: "pending", count: 12 },
        ],
        ai: [{ day: "2026-11-14", calls: 32, tokens: 42680, cost: "0.084" }],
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
    else if (path === "admin/themes" && !url.search)
      data = [
        {
          id: "moge",
          position: 1,
          active: true,
          draft: {
            id: "moge",
            name: "墨格",
            style: "classic",
            color: "#4f6ee5",
            css: "",
          },
        },
      ];
    else if (path === "admin/themes/moge")
      data = {
        id: "moge",
        position: 1,
        active: true,
        draft: {
          id: "moge",
          name: "墨格",
          subtitle: "经典简历主题",
          style: "classic",
          color: "#4f6ee5",
          css: "",
        },
      };
    else if (path === "admin/templates" || path === "admin/themes")
      data = {
        rows: [
          {
            id: "moge",
            position: 1,
            active: true,
            draft: {
              name: "墨格 · 专业简历",
              category: "通用",
              style: "classic",
              color: "#4f6ee5",
              premium: false,
            },
            published: { name: "墨格 · 专业简历" },
          },
        ],
        total: 1,
        page: 1,
        size: 15,
      };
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

test("Data Grid：示例布局、排序菜单、列显示与分页适配", async ({ page }) => {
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
    await route.fulfill({ json: { rows: rows.slice((current - 1) * size, current * size), total: 35, page: current, size } });
  });
  await page.goto("/admin/users");
  const grid = page.getByRole("grid", { name: "用户与会员", exact: true });
  await expect(grid.locator("tbody tr")).toHaveCount(15);
  const toolbar = page.locator(".data-grid__toolbar");
  const surface = page.locator(".data-grid__surface");
  const toolsBox = (await toolbar.boundingBox())!;
  const surfaceBox = (await surface.boundingBox())!;
  expect(toolsBox.y + toolsBox.height).toBeLessThan(surfaceBox.y);
  const pagination = page.locator('.data-grid__footer .pagination');
  expect((await pagination.boundingBox())!.x).toBeLessThan((await page.locator(".data-grid__footer-tools").boundingBox())!.x);
  await page.getByRole("button", { name: "排序列表", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "注册时间 · 升序", exact: true }).click();
  await expect(page).toHaveURL(/direction=asc/);
  await expect(grid.locator("tbody tr").first()).toContainText("2026/11/1");
  await page.getByRole("button", { name: "显示列", exact: true }).click();
  await page.getByRole("checkbox", { name: "注册时间", exact: true }).focus();
  await page.keyboard.press("Space");
  await expect(grid.getByRole("columnheader", { name: /^注册时间/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /每页条数/ }).click();
  await page.getByRole("option", { name: "30 条 / 页", exact: true }).click();
  await expect(grid.locator("tbody tr")).toHaveCount(30);
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(grid.locator("tbody tr")).toHaveCount(5);
  await page.screenshot({ path: "outputs/ui-review/data-grid-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await expect(grid).toBeVisible();
  await page.screenshot({ path: "outputs/ui-review/data-grid-mobile.png", fullPage: true });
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
  await page.getByRole("button", { name: "快速跳转", exact: true }).click();
  await page.getByRole("combobox", { name: "搜索管理页面" }).fill("用户");
  await page.getByRole("button", { name: /用户与会员/ }).click();
  await expect(page.getByRole("grid", { name: "用户与会员" })).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole("button", { name: "调整权益" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("处理原因", { exact: true })).toBeVisible();
  await page.screenshot({ path: "outputs/ui-review/admin-dialog-desktop.png" });
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  await page.getByRole("link", { name: "平台精选模板", exact: true }).click();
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
  await expect(page.getByText("暂无记录", { exact: true })).toBeVisible();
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
  await expect(page.getByRole("grid", { name: "审计日志" })).toContainText(
    "保存配置草稿",
  );
  await fits(page);
  await page.screenshot({
    path: "outputs/ui-review/admin-table-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("主题编辑：表单与预览在桌面及手机均可用", async ({ page }) => {
  await fixture(page);
  await page.goto("/admin/themes/moge", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "编辑主题", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await expect(page.getByLabel("主题名称", { exact: true })).toHaveValue(
    "墨格",
  );
  await expect(page.getByText("当前内容预览", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /基础版式/ }).click();
  await page.getByRole("option", { name: "极简", exact: true }).click();
  await page.screenshot({
    path: "outputs/ui-review/admin-theme-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.screenshot({
    path: "outputs/ui-review/admin-theme-mobile.png",
    fullPage: true,
  });
});
