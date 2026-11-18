import { test, expect, type Page } from "@playwright/test";
import { configSchema } from "@/features/admin/settings/schema";
import { createResume } from "@/features/resume/model/model";

const wallet = "0x1234567890123456789012345678901234567890";
const config = configSchema.parse({ payment: { enabled: true } });
async function fixture(page: Page, vip = false) {
  let nickname = "林间的墨";
  let orders: Record<string, unknown>[] = [];
  let creations = 0;
  await page.route("**/api/platform/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      "/api/platform/",
      "",
    );
    let data: unknown;
    if (path === "auth/session")
      data = {
        user: {
          id: "design-user",
          wallet,
          nickname,
          vip,
          credits: 1280,
          admin: false,
        },
      };
    else if (path === "status")
      data = {
        database: true,
        wallet: false,
        storage: true,
        collaboration: true,
        config,
      };
    else if (path === "account")
      data = { usage: { count: 2, bytes: 1024 * 1024 }, quotas: config.quotas };
    else if (path === "account/profile") {
      nickname = route.request().postDataJSON().nickname;
      data = {};
    } else if (path === "resumes")
      data = [
        {
          id: "resume-1",
          resume: {
            ...createResume(
              undefined,
              "# 林予\n产品设计师\n\n## 工作经历\n\n### 墨格科技\n负责产品体验与设计系统。",
            ),
            title: "产品设计师 · 秋季求职",
          },
          revision: 7,
          updatedAt: "2026-11-17T07:00:00Z",
        },
      ];
    else if (path === "orders") {
      if (route.request().method() === "POST") {
        creations++;
        orders = [
          {
            id: "order-1",
            wallet,
            status: "pending",
            createdAt: "2026-11-17T07:00:00Z",
            payment: { ...config.payment, token: wallet, recipient: wallet },
          },
        ];
      }
      data = orders;
    } else if (
      path === "orders/order-1" &&
      route.request().method() === "DELETE"
    ) {
      orders = orders.map((order) => ({ ...order, status: "cancelled" }));
      data = {};
    } else
      return route.fulfill({
        status: 404,
        json: { message: "Unexpected fixture: " + path },
      });
    await route.fulfill({ json: data });
  });
  return { creations: () => creations };
}

for (const width of [1440, 390]) {
  test(`账号与 VIP 统一入口、资料与订单流程 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const mock = await fixture(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/account");
    await expect(
      page.getByRole("heading", { name: "账号与会员", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "林间的墨", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("progressbar", { name: "云端简历用量" }),
    ).toHaveAttribute("max", "3");
    await page.getByLabel("作者昵称", { exact: true }).fill("修改后的昵称");
    await page.getByRole("button", { name: "保存资料", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "修改后的昵称", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: `outputs/ui-review/account-center-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("navigation", { name: "账号中心导航" })
      .getByRole("link", { name: "会员权益", exact: true })
      .click();
    await expect(page).toHaveURL(/\/account\?tab=membership$/);
    await expect(
      page.getByRole("table", { name: "免费账号与永久 VIP 权益对比" }),
    ).toBeVisible();
    await page.screenshot({
      path: `outputs/ui-review/membership-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "开通永久 VIP", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "你的支付订单", exact: true }),
    ).toBeVisible();
    expect(mock.creations()).toBe(1);
    await page
      .getByRole("navigation", { name: "账号中心导航" })
      .getByRole("link", { name: "订单记录", exact: true })
      .click();
    await expect(
      page.getByRole("grid", { name: "VIP 订单记录" }),
    ).toContainText("order-1");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "取消订单", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "你的支付订单", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("grid", { name: "VIP 订单记录" }),
    ).toContainText("已取消");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.goto("/vip");
    await expect(page).toHaveURL(/\/account\?tab=membership$/);
    expect(errors).toEqual([]);
  });
}

test("工作台继续编辑、搜索与视图切换，手机账号入口可用", async ({
  page,
}) => {
  await fixture(page, true);
  await page.goto("/resumes");
  await expect(
    page.getByRole("link", { name: /接着上次的灵感/ }),
  ).toHaveAttribute("href", "/editor-v2/resume-1");
  await page.screenshot({
    path: "outputs/ui-review/workspace-redesign-desktop.png",
    fullPage: true,
  });
  const nav = page.getByRole("navigation", { name: "工作台导航" });
  await expect(
    nav.getByRole("link", { name: "账号与会员", exact: true }),
  ).toBeVisible();
  await expect(
    nav.getByRole("link", { name: "永久 VIP", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "收起导航", exact: true }).click();
  await expect(nav.getByRole("link", { name: "账号与会员", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "展开导航", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("searchbox", { name: "搜索简历", exact: true }).fill("不存在的标题");
  await expect(page.getByRole("heading", { name: "没有找到匹配的简历", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "清除搜索", exact: true }).click();
  await expect(page.locator(".resume-card")).toHaveCount(1);
  await page.getByRole("radio", { name: "列表视图", exact: true }).click();
  await expect(page.getByRole("grid", { name: "我的云端简历", exact: true })).toContainText("产品设计师");
  await page.getByRole("radio", { name: "卡片视图", exact: true }).click();
  await expect(page.locator(".resume-card")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "outputs/ui-review/workspace-redesign-mobile.png", fullPage: true });
  await page
    .getByRole("button", { name: "打开工作台导航", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "账号与会员", exact: true })
    .click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "账号中心导航" })
    .getByRole("link", { name: "会员权益", exact: true })
    .click();
  await expect(
    page.getByText("已开通", { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "开通永久 VIP", exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});


test("访客工作台引导在桌面与手机均可使用", async ({ page }) => {
  await fixture(page);
  await page.route("**/api/platform/auth/session", route => route.fulfill({ json: { user: null } }));
  await page.goto("/resumes");
  await expect(page.locator(".workspace-welcome")).toBeVisible();
  await page.screenshot({ path: "outputs/ui-review/workspace-guest-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("link", { name: /从喜欢的模板开始/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "outputs/ui-review/workspace-guest-mobile.png", fullPage: true });
});
