import { test, expect, type BrowserContext } from "@playwright/test";
test.use({ actionTimeout: 15000 });

test("云端浏览器：双钱包实时合并、源码独占、分享撤销与后台权限", async ({
  browser,
}) => {
  test.skip(
    process.env.MOGE_CLOUD_FIXTURE !== "1",
    "Requires the isolated local SIWE fixture",
  );
  test.setTimeout(90000);
  const base = process.env.MOGE_BASE_URL!;
  const contexts: BrowserContext[] = [];
  async function login(role: "owner" | "peer") {
    const context = await browser.newContext({ baseURL: base });
    contexts.push(context);
    const response = await context.request.get(
      `http://host.docker.internal:${process.env.MOGE_FIXTURE_AUTH_PORT || 3003}/` +
        role,
      { maxRedirects: 0 },
    );
    expect(response.status()).toBe(302);
    const [pair] = response.headers()["set-cookie"].split(";");
    const separator = pair.indexOf("=");
    await context.addCookies([
      {
        name: pair.slice(0, separator),
        value: pair.slice(separator + 1),
        domain: "localhost",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    return { context, landing: response.headers().location };
  }
  try {
    const owner = await login("owner"),
      peer = await login("peer");
    const page = await owner.context.newPage(),
      other = await peer.context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    other.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/account");
    await page.getByRole("link", { name: "打开编辑" }).click();
    await other.goto(peer.landing);
    const rich = page.getByRole("textbox", { name: "云端协作简历正文" });
    const peerRich = other.getByRole("textbox", { name: "云端协作简历正文" });
    await expect(rich).toHaveAttribute("contenteditable", "true");
    await expect(peerRich).toHaveAttribute("contenteditable", "true");
    await expect(page.getByText(/2 人在线/)).toBeVisible();
    await rich.click();
    await rich.press("ControlOrMeta+End");
    await rich.press("Enter");
    await rich.pressSequentially("浏览器所有者追加");
    await expect(peerRich).toContainText("浏览器所有者追加");
    await peerRich.click();
    await peerRich.press("ControlOrMeta+End");
    await peerRich.press("Enter");
    await peerRich.pressSequentially("浏览器协作者追加");
    await expect(rich).toContainText("浏览器协作者追加");
    await expect(page.getByText(/已保存到云端/)).toBeVisible();
    await page.getByRole("button", { name: "源码独占", exact: true }).click();
    const source = page.getByRole("textbox", { name: "云端 Markdown 源码" });
    await expect(source).toBeVisible();
    await expect(peerRich).toHaveAttribute("contenteditable", "false");
    await source.fill((await source.inputValue()) + "\n\n源码协作恢复验证");
    await page.getByRole("button", { name: "保存并恢复协作" }).click();
    await expect(peerRich).toHaveAttribute("contenteditable", "true");
    await expect(peerRich).toContainText("源码协作恢复验证");
    await page.getByRole("button", { name: "分享", exact: true }).click();
    const share = page.getByRole("dialog", { name: "分享这份准备" });
    const preview = share.locator(".share-box").filter({ hasText: "公开预览" });
    const edit = share.locator(".share-box").filter({ hasText: "共同编辑" });
    const url = await preview
      .getByRole("textbox", { name: "预览链接" })
      .inputValue();
    await preview.getByRole("button", { name: "更新公开快照" }).click();
    const visitor = await browser.newContext({ baseURL: base });
    contexts.push(visitor);
    const publicPage = await visitor.newPage();
    await publicPage.goto(url);
    await expect(publicPage.getByTestId("resume-paper")).toContainText(
      "源码协作恢复验证",
    );
    await preview.getByRole("button", { name: "关闭链接" }).click();
    await publicPage.reload();
    await expect(publicPage.getByTestId("resume-paper")).toHaveCount(0);
    await preview.getByRole("button", { name: "重新开启原链接" }).click();
    await expect(
      preview.getByRole("textbox", { name: "预览链接" }),
    ).toHaveValue(url);
    await publicPage.reload();
    await expect(publicPage.getByTestId("resume-paper")).toBeVisible();
    await edit.getByRole("button", { name: "关闭链接" }).click();
    await expect(peerRich).toHaveAttribute("contenteditable", "false");
    // Revocation advances the collaborative room version and reconnects the
    // owner's editor as well, so reopen its tools after the remount.
    await expect(share).toHaveCount(0);
    await expect(page.getByText(/已保存到云端/)).toBeVisible();
    await page.getByRole("button", { name: "分享", exact: true }).click();
    await edit.getByRole("button", { name: "重新开启原链接" }).click();
    await other.reload();
    await expect(peerRich).toHaveAttribute("contenteditable", "true");
    await expect(share).toHaveCount(0);
    await page.route("**/api/platform/resumes/*/analytics", (route) =>
      route.fulfill({ status: 503, json: { message: "统计测试暂不可用" } }),
    );
    await page.getByRole("button", { name: "统计", exact: true }).click();
    const stats = page.getByRole("dialog", { name: "分享统计" });
    await expect(stats.getByRole("alert")).toContainText("统计测试暂不可用", {
      timeout: 15000,
    });
    await expect(stats.getByText("还没有分享访问记录。")).toHaveCount(0);
    await page.unroute("**/api/platform/resumes/*/analytics");
    await stats.getByRole("button", { name: "重新加载" }).click();
    await expect(stats.getByRole("table")).toBeVisible();
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "平台概览", exact: true }),
    ).toBeVisible();
    await other.goto("/admin");
    await expect(
      other.getByRole("alert").filter({ hasText: "没有平台管理权限" }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await Promise.allSettled(contexts.map((context) => context.close()));
  }
});
