import { test, expect, type Page } from "@playwright/test";
import { configSchema } from "@/features/admin/settings/schema";
import { createResume } from "@/features/resume/model/model";

const wallet = "0x1234567890123456789012345678901234567890";
const config = configSchema.parse({ payment: { enabled: true } });
async function fixture(page: Page, vip = false) {
  let nickname = "林间的墨";
  let orders: Record<string, unknown>[] = [];
  let creations = 0;
  let confirmations = 0;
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
    else if (path === "account/credits")
      data = {
        balance: 1280,
        granted: true,
        total: 1,
        rows: [
          {
            id: "credit-1",
            kind: "initial",
            amount: 1280,
            balance: 1280,
            reason: "初始赠送",
            createdAt: "2026-11-17T07:00:00Z",
          },
        ],
      };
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
      route.request().method() === "POST"
    ) {
      const { hash } = route.request().postDataJSON();
      confirmations++;
      if (confirmations === 1) {
        orders = orders.map((order) => ({ ...order, submittedHash: hash }));
        return route.fulfill({
          status: 409,
          json: { code: "CONFIRMING", message: "交易尚未出现在链上" },
        });
      }
      orders = orders.map((order) => ({
        ...order,
        status: "confirmed",
        txHash: hash,
      }));
      vip = true;
      data = orders[0];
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
  /** 验证账号、会员和订单在两种视口的完整操作。 */
  test(`账号与 VIP 统一入口、资料与订单流程 ${width}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const mock = await fixture(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/account");
    await expect(
      page
        .locator(".account-identity-main")
        .getByRole("img", { name: "钱包头像", exact: true }),
    ).toHaveCount(1);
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
      path: testInfo.outputPath(`account-center-${width}.png`),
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
      path: testInfo.outputPath(`membership-${width}.png`),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "开通永久 VIP", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "你的支付订单", exact: true }),
    ).toBeVisible();
    expect(mock.creations()).toBe(1);
    const order = page.getByRole("region", { name: "你的支付订单" });
    await expect(order.getByText("待付款", { exact: true })).toBeVisible();
    await expect(
      order.getByRole("textbox", { name: "已付款交易哈希" }),
    ).toBeHidden();
    await order.screenshot({
      path: testInfo.outputPath(`checkout-${width}.png`),
      animations: "disabled",
    });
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
    if (width === 390) {
      await page.getByRole("link", { name: "账号概览" }).click();
      await page.getByRole("link", { name: "查看收支明细" }).click();
      await expect(
        page.getByRole("heading", { name: "模板积分", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("list", { name: "积分收支明细" }),
      ).toContainText("初始赠送");
    }
    expect(errors).toEqual([]);
  });
}

/** 用同一份云端简历检查纸面、搜索和移动端导航。 */
test("工作台继续编辑、搜索与视图切换，手机账号入口可用", async ({
  page,
}, testInfo) => {
  await fixture(page, true);
  await page.goto("/resumes");
  await expect(
    page.getByRole("link", { name: "继续编辑", exact: true }),
  ).toHaveAttribute("href", "/editor-v2/resume-1");
  await expect(
    page.locator(".resume-card-preview .resume-paper"),
  ).toContainText("林予");
  await page.screenshot({
    path: testInfo.outputPath("workspace-desktop.png"),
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
  await expect(
    nav.getByRole("link", { name: "账号与会员", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "展开导航", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("searchbox", { name: "搜索简历", exact: true })
    .fill("不存在的标题");
  await expect(
    page.getByRole("heading", { name: "没有找到匹配的简历", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "清除搜索", exact: true }).click();
  await expect(page.locator(".resume-card")).toHaveCount(1);
  await page.getByRole("radio", { name: "列表视图", exact: true }).click();
  await expect(
    page.getByRole("grid", { name: "我的云端简历", exact: true }),
  ).toContainText("产品设计师");
  await page.getByRole("radio", { name: "卡片视图", exact: true }).click();
  await expect(page.locator(".resume-card")).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("workspace-mobile.png"),
    fullPage: true,
  });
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

/** 访客可浏览创作资源，并看到登录对云端简历的访问要求。 */
test("访客工作台引导在桌面与手机均可使用", async ({ page }, testInfo) => {
  await fixture(page);
  await page.route("**/api/platform/auth/session", (route) =>
    route.fulfill({ json: { user: null } }),
  );
  await page.route("**/api/platform/status", (route) =>
    route.fulfill({ json: { database: true, wallet: true, config } }),
  );
  await page.goto("/resumes");
  await expect(
    page
      .getByRole("region", { name: "云端简历空间" })
      .getByRole("button", { name: "连接钱包并登录" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("workspace-guest-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page
      .getByRole("complementary", { name: "创作资源" })
      .getByRole("link", { name: /模板中心/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("workspace-guest-mobile.png"),
    fullPage: true,
  });
});

/** 刚广播的付款继续留在待核验状态，只有服务端确认后才开通会员。 */
test("会员付款等待确认后可补验开通", async ({ page }) => {
  await fixture(page);
  await page.goto("/account?tab=membership");
  await page.getByRole("button", { name: "开通永久 VIP", exact: true }).click();
  const order = page.locator("#membership-order");
  const transaction = "0x" + "42".repeat(32);
  await order.getByText("已付款？补验到账", { exact: true }).click();
  await order
    .getByRole("textbox", { name: "已付款交易哈希" })
    .fill(transaction);
  await order.getByRole("button", { name: "补验到账" }).click();
  await expect(order.getByText(/正在等待网络确认，请勿重复付款/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "你的永久 VIP 权益" }),
  ).toHaveCount(0);
  await order.getByRole("button", { name: "补验到账" }).click();
  await expect(
    page.getByRole("heading", { name: "你的永久 VIP 权益" }),
  ).toBeVisible();
  await expect(order).toHaveCount(0);
});
