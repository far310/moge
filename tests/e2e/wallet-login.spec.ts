import { test, expect, type Page } from "@playwright/test";
import { configSchema } from "@/features/admin/settings/schema";

test.setTimeout(180000);
const address = "0x1234567890123456789012345678901234567890";

/** 浏览器夹具记录签名次数，并提供取消待确认签名的入口。 */
type MockWalletState = {
  signatures: number;
  rejectSignature?: () => void;
};

/** 注入从 Base 开始的测试钱包，支持模拟收款链及挂起第一次签名。 */
async function setupWallet(
  page: Page,
  rejectFirstSignature = false,
  paymentChainId = 8453,
) {
  let authenticated = false;
  const verifications: unknown[] = [];
  await page.route("**/api/platform/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/platform/", "");
    let data: unknown = {};
    if (path === "resumes") data = [];
    if (path === "status")
      data = {
        database: true,
        wallet: true,
        config: configSchema.parse({ payment: { chainId: paymentChainId } }),
      };
    if (path === "auth/session")
      data = {
        user: authenticated
          ? { id: "test-user", wallet: address, vip: false, admin: false }
          : null,
      };
    if (path === "auth/challenge")
      data = {
        id: "browser-test-challenge",
        nonce: "testnonce123",
        domain: url.host,
        uri: url.origin,
        issuedAt: new Date().toISOString(),
        expirationTime: new Date(Date.now() + 300000).toISOString(),
      };
    if (path === "auth/verify") {
      verifications.push(route.request().postDataJSON());
      authenticated = true;
      data = {
        user: { id: "test-user", wallet: address, vip: false, admin: false },
      };
    }
    if (path === "auth/logout") authenticated = false;
    await route.fulfill({ json: data });
  });
  await page.addInitScript(
    ({ address, rejectFirstSignature }) => {
      const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
      const mockState: MockWalletState = { signatures: 0 };
      let connected = false;
      // 模拟扩展钱包在页面刷新后仍保留已切换的网络。
      let chainId = sessionStorage.getItem("mock-wallet-chain-id") ?? "0x2105";
      Object.assign(window, { mockWalletState: mockState });
      const provider = {
        isMetaMask: true,
        on(event: string, listener: (...args: unknown[]) => void) {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(listener);
        },
        removeListener(event: string, listener: (...args: unknown[]) => void) {
          listeners.get(event)?.delete(listener);
        },
        /** 返回当前网络并模拟钱包接受切链请求后的事件。 */
        async request({
          method,
          params,
        }: {
          method: string;
          params?: [{ chainId: string }];
        }) {
          if (method === "eth_chainId") return chainId;
          if (method === "eth_accounts") return connected ? [address] : [];
          if (method === "eth_requestAccounts") {
            connected = true;
            return [address];
          }
          if (
            method === "wallet_getPermissions" ||
            method === "wallet_requestPermissions"
          )
            return [];
          if (method === "eth_getBalance") return "0x0";
          if (method === "personal_sign") {
            mockState.signatures++;
            if (rejectFirstSignature && mockState.signatures === 1) {
              return new Promise<never>((_, reject) => {
                mockState.rejectSignature = () =>
                  reject(
                    Object.assign(new Error("用户取消签名"), { code: 4001 }),
                  );
              });
            }
            return "0x" + "11".repeat(65);
          }
          if (method === "wallet_switchEthereumChain" && params) {
            chainId = params[0].chainId;
            sessionStorage.setItem("mock-wallet-chain-id", chainId);
            listeners.get("chainChanged")?.forEach((listener) => listener(chainId));
            return null;
          }
          throw new Error("Unexpected test wallet request: " + method);
        },
      };
      Object.defineProperty(window, "ethereum", {
        value: provider,
        configurable: true,
      });
      const announce = () =>
        window.dispatchEvent(
          new CustomEvent("eip6963:announceProvider", {
            detail: {
              info: {
                uuid: "a1b2c3d4-1234-4321-8765-a1b2c3d4e5f6",
                name: "MetaMask",
                rdns: "io.metamask",
                icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>",
              },
              provider,
            },
          }),
        );
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { address, rejectFirstSignature },
  );
  return verifications;
}

/** 从 Base 连接到后台指定的 Arbitrum 后，头像和签名均以真实连接网络为准。 */
test("连接钱包默认使用后台收款链，桌面与手机入口清晰可见", async ({
  page,
}, testInfo) => {
  const verifications = await setupWallet(page, false, 42161);
  await page.goto("/resumes", { waitUntil: "domcontentloaded" });
  const login = page.locator(".workspace-top").getByRole("button", {
    name: "连接钱包并登录",
    exact: true,
  });
  await expect(login).toBeVisible({ timeout: 60000 });
  const colors = await login.evaluate((button) => {
    const css = getComputedStyle(button);
    return { background: css.backgroundColor, color: css.color };
  });
  expect(colors.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(colors.color).not.toBe(colors.background);
  await page.screenshot({
    path: testInfo.outputPath("wallet-login-desktop.png"),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(login).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("wallet-login-mobile.png"),
  });
  await login.click();
  await page
    .getByText("MetaMask", { exact: true })
    .first()
    .click({ timeout: 30000 });
  await expect(
    page.getByRole("button", { name: "账号与作品菜单" }),
  ).toBeVisible({
    timeout: 45000,
  });
  const account = page.getByRole("button", { name: "账号与作品菜单" });
  await expect(
    account.getByRole("img", { name: "钱包头像", exact: true }),
  ).toBeVisible();
  await expect(account.getByText("Arbitrum One", { exact: true })).toBeVisible();
  const walletBounds = await account.boundingBox();
  expect(walletBounds!.x + walletBounds!.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/private/tmp/moge-account-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "/private/tmp/moge-account-desktop.png" });
  await expect(
    page.getByRole("button", { name: "登录墨格", exact: true }),
  ).toHaveCount(0);
  expect(verifications).toHaveLength(1);
  expect(verifications[0]).toMatchObject({
    id: "browser-test-challenge",
    message: expect.stringContaining("Chain ID: 42161"),
  });
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { mockWalletState: { signatures: number } })
          .mockWalletState.signatures,
    ),
  ).toBe(1);
  // 硬刷新后，顶栏在钱包重连期间仍显示该地址最近实际连接的收款链。
  await page.reload();
  await expect(account.getByText("Arbitrum One", { exact: true })).toBeVisible();
  await expect(account.locator('img[src="/chains/arbitrum.png"]')).toBeVisible();
});

test("后台钱包可管理，取消签名后可在手机上直接重试", async ({ page }) => {
  const verifications = await setupWallet(page, true);
  await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("button", { name: "连接钱包并登录", exact: true })
    .click({ timeout: 60000 });
  await page
    .getByText("MetaMask", { exact: true })
    .first()
    .click({ timeout: 30000 });
  // 等待签名时仍能核对地址，避免误打开钱包管理。
  const manage = page.getByRole("button", { name: "管理钱包", exact: true });
  const connectedAddress = page.getByText("0x1234…7890", { exact: true });
  await expect(connectedAddress).toBeVisible({ timeout: 45000 });
  await expect(connectedAddress).toHaveAttribute("title", address);
  await expect(
    page.getByRole("img", { name: "钱包头像", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Base", { exact: true })).toBeVisible();
  await expect(page.getByText("等待钱包签名…", { exact: true })).toBeVisible();
  await expect(manage).toBeDisabled();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { mockWalletState } = window as unknown as {
          mockWalletState: MockWalletState;
        };
        return Boolean(mockWalletState.rejectSignature);
      }),
    )
    .toBe(true);
  await page.evaluate(() => {
    const { mockWalletState } = window as unknown as {
      mockWalletState: MockWalletState;
    };
    mockWalletState.rejectSignature?.();
  });
  const retry = page.getByRole("button", { name: "签名并登录", exact: true });
  await expect(retry).toBeVisible({ timeout: 45000 });
  expect(verifications).toHaveLength(0);
  // 验证实际的 AppKit 账户弹窗，并在两个宽度下保留已连接状态预览。
  await manage.click();
  const modal = page.locator("w3m-modal w3m-account-view");
  await expect(modal).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await page.getByRole("heading", { name: "平台管理登录" }).click();
  const screenshotDir = process.env.MOGE_ADMIN_SCREENSHOT_DIR;
  if (screenshotDir)
    await page.screenshot({
      path: `${screenshotDir}/admin-wallet-desktop.png`,
    });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(retry).toBeInViewport();
  await expect(manage).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  if (screenshotDir)
    await page.screenshot({ path: `${screenshotDir}/admin-wallet-mobile.png` });
  await retry.click();
  await expect(
    page.getByRole("button", { name: "退出账号", exact: true }),
  ).toBeVisible({ timeout: 30000 });
  await expect(retry).toHaveCount(0, { timeout: 30000 });
  expect(verifications).toHaveLength(1);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { mockWalletState: { signatures: number } })
          .mockWalletState.signatures,
    ),
  ).toBe(2);
});

/** 账号页等待签名时，主身份使用真实钱包头像，签名操作只出现一次。 */
test("账号页签名状态共用钱包头像与链徽标", async ({ page }, testInfo) => {
  const verifications = await setupWallet(page, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  const identity = page.getByRole("region", { name: "账号信息" });
  await identity
    .getByRole("button", { name: "连接钱包并登录", exact: true })
    .click();
  await page
    .getByText("MetaMask", { exact: true })
    .first()
    .click({ timeout: 30000 });
  await expect(
    identity.getByRole("status").filter({ hasText: "等待钱包签名…" }),
  ).toBeVisible();
  await expect(
    identity.getByRole("img", { name: "钱包头像", exact: true }),
  ).toHaveCount(1);
  await expect(identity.locator('img[src="/chains/base.png"]')).toBeVisible();
  await expect(
    identity.getByText("请在钱包中确认登录签名。这一步无需付款。"),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("account-signing-mobile.png"),
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(
          (window as unknown as { mockWalletState: MockWalletState })
            .mockWalletState.rejectSignature,
        ),
      ),
    )
    .toBe(true);
  await page.evaluate(() =>
    (
      window as unknown as { mockWalletState: MockWalletState }
    ).mockWalletState.rejectSignature?.(),
  );
  await expect(
    identity.getByRole("button", { name: "签名并登录", exact: true }),
  ).toBeVisible();
  expect(verifications).toHaveLength(0);
});

/** 直接打开作者页时，取消签名后的钱包身份和重试按钮仍能使用共用布局。 */
test("原创模板封面并排显示钱包身份和登录操作", async ({ page }, testInfo) => {
  await setupWallet(page, true);
  await page.goto("/my-templates");
  const cover = page.getByRole("region", { name: "发布你的原创版式" });
  await cover.getByRole("button", { name: "连接钱包并登录" }).click();
  await page.getByText("MetaMask", { exact: true }).first().click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { mockWalletState } = window as unknown as {
          mockWalletState: MockWalletState;
        };
        return Boolean(mockWalletState.rejectSignature);
      }),
    )
    .toBe(true);
  await page.evaluate(() => {
    const { mockWalletState } = window as unknown as {
      mockWalletState: MockWalletState;
    };
    mockWalletState.rejectSignature?.();
  });

  const identity = cover.locator(".wallet-connected-identity");
  const avatar = identity.getByRole("img", { name: "钱包头像" });
  const connectedAddress = identity.locator(`[title="${address}"]`);
  const retry = cover.getByRole("button", { name: "签名并登录" });
  await expect(retry).toBeVisible();
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const identityBox = (await identity.boundingBox())!;
    const avatarBox = (await avatar.boundingBox())!;
    const buttonBox = (await retry.boundingBox())!;
    const addressBox = (await connectedAddress.boundingBox())!;
    expect(addressBox.x).toBeGreaterThanOrEqual(avatarBox.x + avatarBox.width);
    expect(buttonBox.x).toBeGreaterThanOrEqual(identityBox.x + identityBox.width);
    const buttonCenter = buttonBox.y + buttonBox.height / 2;
    const identityCenter = identityBox.y + identityBox.height / 2;
    expect(Math.abs(buttonCenter - identityCenter)).toBeLessThan(1);
    expect(buttonBox.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await cover.screenshot({
      path: testInfo.outputPath(`author-wallet-${width}.png`),
    });
  }
});
