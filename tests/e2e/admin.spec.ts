import {
  test,
  expect,
  type Browser,
  type BrowserContext,
} from "@playwright/test";
test.skip(
  process.env.MOGE_CLOUD_FIXTURE !== "1",
  "Requires isolated local SIWE fixture",
);
async function authenticated(browser: Browser, role = "owner") {
  const context = await browser.newContext({
    baseURL: process.env.MOGE_BASE_URL,
  });
  const response = await context.request.get(
    `http://host.docker.internal:${process.env.MOGE_FIXTURE_AUTH_PORT || 3003}/` +
      role,
    { maxRedirects: 0 },
  );
  expect(response.status()).toBe(302);
  const pair = response.headers()["set-cookie"].split(";")[0],
    at = pair.indexOf("=");
  await context.addCookies([
    {
      name: pair.slice(0, at),
      value: pair.slice(at + 1),
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  return context;
}
test("独立后台：路由、服务端筛选、统一草稿、冲突保护与发布", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const context = await authenticated(browser),
    page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "平台概览", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "平台管理导航" }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "工作台导航" }),
    ).toHaveCount(0);
    await page
      .getByRole("link", { name: "AI 设置", exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/admin\/ai$/);
    await page
      .getByLabel("服务商显示名称", { exact: true })
      .fill("隔离验收 AI 服务");
    await page.getByRole("tab", { name: "内容润色", exact: true }).click();
    await page
      .getByLabel("服务商显示名称", { exact: true })
      .fill("润色验收服务");
    await page
      .getByLabel("任务提示词", { exact: true })
      .fill("仅优化语言，保留事实。");
    const enabled = page.getByRole("checkbox", {
      name: "启用此任务",
      exact: true,
    });
    await enabled.focus();
    await page.keyboard.press("Space");
    await expect(enabled).toBeChecked();
    await page.getByRole("tab", { name: "语言翻译", exact: true }).click();
    await page.getByRole("tab", { name: "内容润色", exact: true }).click();
    await expect(enabled).toBeChecked();
    await enabled.focus();
    await page.keyboard.press("Space");
    await expect(enabled).not.toBeChecked();
    await page.getByRole("tab", { name: "简历诊断", exact: true }).click();
    await expect(
      page.getByLabel("服务商显示名称", { exact: true }),
    ).toHaveValue("隔离验收 AI 服务");
    await page.getByRole("button", { name: "保存到平台草稿" }).click();
    await expect(
      page.getByRole("button", { name: "保存到平台草稿" }),
    ).toBeDisabled();
    const stale = await context.newPage();
    await stale.goto("/admin/ai");
    await expect(
      stale.getByLabel("服务商显示名称", { exact: true }),
    ).toHaveValue("隔离验收 AI 服务");
    await stale.getByRole("tab", { name: "内容润色", exact: true }).click();
    await expect(
      stale.getByLabel("服务商显示名称", { exact: true }),
    ).toHaveValue("润色验收服务");
    await expect(stale.getByLabel("任务提示词", { exact: true })).toHaveValue(
      "仅优化语言，保留事实。",
    );
    await expect(
      stale.getByRole("checkbox", { name: "启用此任务", exact: true }),
    ).not.toBeChecked();
    await stale.getByRole("tab", { name: "简历诊断", exact: true }).click();
    await page.getByRole("link", { name: "支付与权益", exact: true }).click();
    await page.getByLabel("免费用户简历份数", { exact: true }).fill("4");
    await page.getByRole("button", { name: "保存到平台草稿" }).click();
    await expect(
      page.getByRole("button", { name: "保存到平台草稿" }),
    ).toBeDisabled();
    await page.reload();
    await expect(
      page.getByLabel("免费用户简历份数", { exact: true }),
    ).toHaveValue("4");
    const publicBefore = await (
      await context.request.get("/api/platform/status")
    ).json();
    expect(publicBefore.config.quotas.freeCount).toBe(3);
    await stale
      .getByLabel("服务商显示名称", { exact: true })
      .fill("旧标签页不应覆盖");
    const rejected = stale.waitForResponse(
      (r) =>
        r.url().endsWith("/admin/workspace") &&
        r.request().method() === "PATCH",
    );
    await stale.getByRole("button", { name: "保存到平台草稿" }).click();
    expect((await rejected).status()).toBe(409);
    await expect(
      stale.getByLabel("服务商显示名称", { exact: true }),
    ).toHaveValue("旧标签页不应覆盖");
    await stale.close();
    await page
      .getByRole("link", { name: "配置发布", exact: true })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { name: "配置发布", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("grid").first()).toContainText(
      "隔离验收 AI 服务",
    );
    await expect(page.getByRole("grid").first()).toContainText("免费简历份数");
    await expect(
      page.getByRole("button", { name: "确认发布", exact: true }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "测试当前草稿" }).click();
    await expect(
      page.getByRole("button", { name: "确认发布", exact: true }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "确认发布", exact: true }).click();
    await page.getByRole("button", { name: "确认操作", exact: true }).click();
    await expect(
      page.getByText("当前没有待发布变更", { exact: true }),
    ).toBeVisible();
    const publicAfter = await (
      await context.request.get("/api/platform/status")
    ).json();
    expect(publicAfter.config.quotas.freeCount).toBe(4);
    await page.getByRole("link", { name: "模板管理", exact: true }).click();
    await page.getByLabel("搜索列表", { exact: true }).fill("全栈");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await expect(page).toHaveURL(/q=/);
    await expect(page.getByRole("grid")).toContainText("全栈工程师");
    await expect(page.getByRole("grid").locator("tbody tr")).toHaveCount(1);
    await page.reload();
    await expect(page.getByLabel("搜索列表")).toHaveValue("全栈");
    await page.getByRole("link", { name: "全栈工程师", exact: true }).click();
    await expect(page.getByLabel("可视化简历编辑区")).toBeVisible();
    const openSettings = page.getByRole("button", { name: "发布设置", exact: true });
    const settings = page.getByRole("dialog", { name: "发布设置" });
    await openSettings.click();
    await settings.getByLabel("模板名称", { exact: true }).fill("全栈工程师 · 后台验收");
    await settings.getByRole("button", { name: "保存草稿", exact: true }).click();
    await expect(settings).toHaveCount(0);
    await page.getByRole("button", { name: "发布模板", exact: true }).click();
    await page.getByRole("dialog", { name: "发布模板" }).getByRole("button", { name: "发布模板", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const published = await (
      await context.request.get("/api/templates")
    ).json();
    expect(JSON.stringify(published)).toContain("全栈工程师 · 后台验收");
    // 编辑模板时，离开页面前仍提示未保存的更改。
    await openSettings.click();
    await settings.getByLabel("模板名称", { exact: true }).fill("未保存测试");
    await page.keyboard.press("Escape");
    page.once("dialog", (d) => d.dismiss());
    await page.getByRole("link", { name: "用户与会员", exact: true }).click();
    await expect(page).toHaveURL(/\/templates\/fullstack$/);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("link", { name: "用户与会员", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "用户与会员" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "调整权益" }).last().click();
    await page
      .getByLabel("处理原因", { exact: true })
      .fill("隔离测试：验证会员调整审计");
    await page.getByRole("button", { name: "确认调整并记录审计" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("link", { name: "审计日志", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "审计日志", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: /筛选列表/ }).click();
    await page.getByRole("option", { name: "会员调整", exact: true }).click();
    await expect(page.getByRole("grid")).toContainText("调整会员权益");
    await page.goto("/admin");
    await expect(page.getByText("用户总数", { exact: true })).toBeVisible();
    await page.screenshot({
      path: "test-results/admin-desktop.jpg",
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "打开管理导航" }).click();
    await expect(page.getByRole("dialog", { name: "管理导航" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "打开管理导航" }),
    ).toBeFocused();
    await expect(
      page.getByRole("navigation", { name: "平台管理导航" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "打开管理导航" }).click();
    await page.getByRole("link", { name: "支付与权益", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "支付与权益" }),
    ).toBeVisible();
    await expect(
      page.getByLabel("免费用户简历份数", { exact: true }),
    ).toHaveValue("4");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect
      .poll(async () => {
        const b = await page.locator(".adm-sidebar").boundingBox();
        return b ? b.x + b.width : 0;
      })
      .toBeLessThanOrEqual(0);
    await page.screenshot({
      path: "test-results/admin-mobile.jpg",
      fullPage: true,
    });
    await page.goto("/resumes");
    await expect(
      page.getByRole("navigation", { name: "工作台导航" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "平台管理", exact: true }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
test("后台登录与普通钱包权限隔离", async ({ browser }) => {
  const anonymous = await browser.newContext({
      baseURL: process.env.MOGE_BASE_URL,
    }),
    peer = await authenticated(browser, "peer");
  try {
    const page = await anonymous.newPage();
    await page.goto("/admin/billing");
    await expect(page).toHaveURL(/\/admin\/login\?next=/);
    await expect(
      page.getByRole("heading", { name: "平台管理登录" }),
    ).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect(
      (await anonymous.request.get("/api/platform/admin/workspace")).status(),
    ).toBe(401);
    const other = await peer.newPage();
    await other.goto("/admin/orders");
    await expect(
      other.getByRole("alert").filter({ hasText: "没有平台管理权限" }),
    ).toBeVisible();
    expect(
      (await peer.request.get("/api/platform/admin/users?page=1")).status(),
    ).toBe(403);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await anonymous.close();
    await peer.close();
  }
});

test("Data Grid：服务端排序分页、列显示、密度、键盘与错误恢复", async ({
  browser,
}) => {
  const context = await authenticated(browser),
    page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto("/admin/audit?q=grid-fixture-&sort=target&direction=asc");
    const grid = page.getByRole("grid", { name: "审计日志" });
    await expect(grid).toContainText("grid-fixture-00");
    await expect(grid.locator("tbody tr")).toHaveCount(15);
    const targetColumn = grid.getByRole("columnheader", { name: /^操作对象/ });
    const initialWidth = (await targetColumn.boundingBox())!.width;
    await grid.focus();
    await expect(grid.locator("tbody tr").first()).toBeFocused();
    const resizer = grid.getByRole("slider", { name: /^调整操作对象列宽/ });
    await resizer.focus();
    await expect(resizer).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      targetColumn.locator("[data-slot=table-column-resizer]"),
    ).toHaveAttribute("data-resizing", "true");
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => (await targetColumn.boundingBox())!.width)
      .toBeGreaterThan(initialWidth);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "显示列", exact: true }).click();
    await page.getByRole("checkbox", { name: "管理员", exact: true }).focus();
    await page.keyboard.press("Space");
    // 显示列即时生效，关闭设置后验证表头。
    await page
      .getByRole("dialog", { name: "显示列" })
      .getByRole("button", { name: "取消", exact: true })
      .click();
    await expect(
      grid.getByRole("columnheader", { name: /^管理员/ }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "切换为紧凑密度" }).click();
    await expect(page.locator(".adm-grid")).toHaveClass(/is-compact/);
    await grid.getByRole("columnheader", { name: /^操作对象/ }).click();
    await expect(page).toHaveURL(/direction=desc/);
    await expect(grid).toContainText("grid-fixture-34");
    await page.getByRole("button", { name: /每页条数/ }).click();
    await page.getByRole("option", { name: "30 条 / 页", exact: true }).click();
    await expect(grid.locator("tbody tr")).toHaveCount(30);
    await page.getByRole("button", { name: "下一页", exact: true }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(grid.locator("tbody tr")).toHaveCount(5);
    await page.reload();
    await expect(grid.locator("tbody tr")).toHaveCount(5);
    await expect(page.getByRole("button", { name: /每页条数/ })).toContainText(
      "30 条",
    );
    await page.screenshot({
      path: "test-results/admin-data-grid.jpg",
      fullPage: true,
    });
    await page.route("**/api/platform/admin/audit?**", (r) =>
      r.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "列表测试故障", code: "TEST_FAILURE" }),
      }),
    );
    await page.getByRole("button", { name: "刷新列表", exact: true }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "列表测试故障" }),
    ).toBeVisible();
    await page.unroute("**/api/platform/admin/audit?**");
    await page.getByRole("button", { name: "重新加载", exact: true }).click();
    await expect(grid).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(async () => {
        const sidebar = await page.locator(".adm-sidebar").boundingBox();
        return sidebar ? sidebar.x + sidebar.width : 0;
      })
      .toBeLessThanOrEqual(0);
    await page.locator(".table__resizable-container").evaluate((el) => {
      el.scrollLeft = 0;
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "test-results/admin-data-grid-mobile.jpg",
      fullPage: true,
    });
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
