import { test, expect, type Page } from "@playwright/test";
import { configSchema } from "@/features/admin/settings/schema";

test.setTimeout(180000);
const address = "0x1234567890123456789012345678901234567890";

/** 浏览器夹具记录签名次数，并提供取消待确认签名的入口。 */
type MockWalletState = {
  signatures: number;
  rejectSignature?: () => void;
};

/** 注入测试钱包与模拟登录接口，可挂起第一次签名以检查等待和取消状态。 */
async function setupWallet(page: Page, rejectFirstSignature = false) {
  let authenticated = false;
  const verifications: unknown[] = [];
  await page.route("**/api/platform/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/platform/", "");
    let data: unknown = {};
    if (path === "resumes") data = [];
    if (path === "status")
      data = { database: true, wallet: true, config: configSchema.parse({}) };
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
        async request({ method }: { method: string }) {
          if (method === "eth_chainId") return "0x2105";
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
          if (method === "wallet_switchEthereumChain") return null;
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

test("连接钱包后自动签名登录，桌面与手机入口清晰可见", async ({ page }) => {
  const verifications = await setupWallet(page);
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
  await page.screenshot({ path: "outputs/ui-review/wallet-login-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(login).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "outputs/ui-review/wallet-login-mobile.png" });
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
  const account = page.locator(".workspace-account-trigger");
  await expect(
    account.getByRole("img", { name: "钱包头像", exact: true }),
  ).toBeVisible();
  await expect(account.locator(".workspace-account-network")).toHaveText(
    "Base",
  );
  const walletBounds = await account.boundingBox();
  expect(walletBounds!.x + walletBounds!.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/private/tmp/moge-account-mobile.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "/private/tmp/moge-account-desktop.png" });
  await expect(
    page.getByRole("button", { name: "登录墨格", exact: true }),
  ).toHaveCount(0);
  expect(verifications).toHaveLength(1);
  expect(verifications[0]).toMatchObject({ id: "browser-test-challenge" });
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { mockWalletState: { signatures: number } })
          .mockWalletState.signatures,
    ),
  ).toBe(1);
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
    await page.screenshot({ path: `${screenshotDir}/admin-wallet-desktop.png` });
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
