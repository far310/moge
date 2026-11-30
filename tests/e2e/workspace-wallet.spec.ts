import { test, expect } from "@playwright/test";

for (const service of ["session", "status"] as const) {
  test(`${service === "session" ? "登录" : "钱包状态"}服务失败时右上角保持稳定，手动重试可恢复`, async ({
    page,
  }) => {
    const requests = { session: 0, status: 0 };
    let unavailable = true;
    await page.route("**/api/platform/auth/session", async (route) => {
      requests.session++;
      if (service === "session" && unavailable) {
        await route.fulfill({
          status: 503,
          json: { message: "账号服务暂时不可用", code: "UNAVAILABLE" },
        });
      } else {
        await route.fulfill({
          json: {
            user:
              service === "session"
                ? {
                    id: "wallet-user",
                    wallet: "0x1234567890123456789012345678901234567890",
                    credits: 1280,
                    vip: false,
                    admin: false,
                  }
                : null,
          },
        });
      }
    });
    await page.route("**/api/platform/status", async (route) => {
      requests.status++;
      if (service === "status" && unavailable) {
        await route.fulfill({
          status: 503,
          json: { message: "钱包服务暂时不可用", code: "UNAVAILABLE" },
        });
      } else {
        await route.fulfill({
          json: { database: true, wallet: false, config: {} },
        });
      }
    });
    await page.route("**/api/platform/resumes", (route) =>
      route.fulfill({ json: [] }),
    );
    await page.goto("/resumes");
    const header = page.locator(".workspace-top");
    await expect(
      header.getByText(
        service === "session"
          ? "账号状态暂时无法获取。"
          : "钱包服务状态暂时无法获取。",
        { exact: false },
      ),
    ).toBeVisible();
    await page.evaluate(() => {
      const header = document.querySelector(".workspace-top")!;
      const observations = { changes: 0 };
      new MutationObserver(() => observations.changes++).observe(header, {
        childList: true,
        subtree: true,
      });
      Object.assign(window, { walletObservations: observations });
    });
    // Let both the header and the dashboard mount their shared query observers.
    await page.waitForTimeout(800);
    expect(requests).toEqual({ session: 1, status: 1 });
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { walletObservations: { changes: number } })
            .walletObservations.changes,
      ),
    ).toBe(0);

    unavailable = false;
    await header.getByRole("button", { name: "重试", exact: true }).click();
    if (service === "session") {
      await expect(
        header
          .getByRole("button", { name: "账号与作品菜单" })
          .getByLabel("我的积分：1280"),
      ).toBeVisible();
    } else {
      await expect(
        header.getByText("钱包登录尚未启用", { exact: false }),
      ).toBeVisible();
    }
    expect(requests[service]).toBe(2);
  });
}

for (const width of [1440, 390]) {
  test(`工作台积分独立于钱包服务显示 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/platform/auth/session", (route) =>
      route.fulfill({
        json: {
          user: {
            id: "wallet-user",
            wallet: "0x1234567890123456789012345678901234567890",
            nickname: "测试创作者",
            credits: 1280,
            vip: true,
            admin: false,
          },
        },
      }),
    );
    // Account identity must remain available independently of the Web3 service.
    await page.route("**/api/platform/status", (route) =>
      route.fulfill({
        json: { database: true, wallet: false, config: {} },
      }),
    );
    await page.goto("/resumes");
    const header = page.locator(".workspace-top");
    const identity = header.getByRole("button", { name: "账号与作品菜单" });
    await expect(identity).toBeVisible();
    await expect(identity.getByLabel("我的积分：1280")).toBeVisible();
    const bounds = await identity.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    // 紧凑顶栏保留钱包按钮高度，并收紧面包屑左侧留白。
    const topBounds = (await header.boundingBox())!;
    const contextBounds = (await header
      .locator(".mg-workspace-context")
      .boundingBox())!;
    expect(topBounds.height).toBe(width > 850 ? 56 : 52);
    expect(contextBounds.x - topBounds.x).toBe(width > 850 ? 20 : 10);
    // 共享内容区在桌面和手机保留对称边距。
    const content = page.locator(".workspace-view > .page-content");
    await expect(content).toBeVisible();
    const gutters = await content.evaluate((element) => {
      const style = getComputedStyle(element);
      return [Number.parseFloat(style.paddingInlineStart), Number.parseFloat(style.paddingInlineEnd)];
    });
    expect(gutters[0]).toBe(gutters[1]);
    expect(gutters[0]).toBeGreaterThanOrEqual(12);
    expect(gutters[0]).toBeLessThanOrEqual(width > 850 ? 32 : 12);
    await identity.click();
    await expect(
      page.getByRole("menuitem", { name: "积分与流水" }),
    ).toContainText("1280");
    await expect(
      page.getByRole("menuitem", { name: "管理钱包" }),
    ).toBeVisible();
  });
}
