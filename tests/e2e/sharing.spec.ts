import { test, expect, type Page } from "@playwright/test";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { createResume } from "@/features/resume/model/model";

/** 准备可发布的双栏简历和分享接口，供编辑器与公开预览验收使用。 */
async function setup(page: Page, loggedIn = true, available = true) {
  const resume = createResume(
    "分享验收",
    "# 林墨\n\n## 工作经历\n发布前的内容",
    { layout: "columns", paperSize: "a5", fontSize: 12, pagePadding: 36 },
  );
  resume.id = "share-local";
  const token = "a".repeat(48);
  const shortCode = "Ab3kP";
  let claimed = false;
  let share:
    | {
        token: string;
        shortCode: string;
        mode: string;
        enabled: boolean;
        pdf: boolean;
      }
    | undefined;
  let snapshot = resume;
  let writes = 0;
  await page.addInitScript((resume) => {
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({ version: 1, history: {}, resumes: [resume] }),
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          localStorage.setItem("copied-link", text);
        },
      },
    });
  }, resume);
  await page.route("**/api/platform/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      "/api/platform/",
      "",
    );
    const method = route.request().method();
    if (path === "status")
      return route.fulfill({ json: { database: available, wallet: false } });
    if (path === "auth/session")
      return route.fulfill({
        json: {
          user: loggedIn
            ? { id: "owner", wallet: "0x123", admin: false, vip: false }
            : null,
        },
      });
    if (path === "claims") {
      if (method === "POST") {
        claimed = true;
        writes++;
        return route.fulfill({ json: { id: "cloud-id" } });
      }
      return route.fulfill({
        json: claimed ? [{ localId: resume.id, documentId: "cloud-id" }] : [],
      });
    }
    if (path === "resumes/cloud-id/shares") {
      if (method === "POST") {
        const body = route.request().postDataJSON();
        writes++;
        if (body.snapshot) snapshot = body.snapshot;
        share = {
          token,
          shortCode,
          mode: "preview",
          enabled: body.enabled,
          pdf: body.pdf,
        };
        return route.fulfill({ json: share });
      }
      return route.fulfill({ json: share ? [share] : [] });
    }
    if (path === "share/" + shortCode || path === "share/" + token)
      return share?.enabled
        ? route.fulfill({ json: { resume: snapshot, pdf: share.pdf } })
        : route.fulfill({
            status: 404,
            json: { message: "分享不存在或已关闭" },
          });
    if (path.startsWith("share/")) return route.fulfill({ json: { ok: true } });
    return route.fulfill({ status: 404, json: { message: "Not found" } });
  });
  await page.goto("/editor-v2/" + resume.id);
  await expect(page.getByTestId("markdown-source")).toBeVisible({
    timeout: 30000,
  });
  return {
    get writes() {
      return writes;
    },
    token,
    shortCode,
  };
}

test("本地编辑器发布、复制、更新、撤销和重新开启分享", async ({ page }) => {
  const fixture = await setup(page);
  await page.getByRole("button", { name: "分享简历" }).click();
  const dialog = page.getByRole("dialog", { name: "分享简历", exact: true });
  await expect(
    dialog.getByRole("button", { name: "发布并生成链接" }),
  ).toBeVisible();
  expect(fixture.writes).toBe(0);
  await dialog.getByText("允许下载 PDF", { exact: true }).click();
  await dialog.getByRole("button", { name: "发布并生成链接" }).click();
  const input = dialog.getByRole("textbox", { name: "预览链接" });
  await expect(input).toHaveValue(new RegExp("/s/" + fixture.shortCode + "$"));
  const url = await input.inputValue();
  // 社交入口仅传递已发布的短链接，微信二维码在浏览器本地生成。
  const x = await dialog
    .getByRole("link", { name: "X / Twitter" })
    .getAttribute("href");
  expect(new URL(x!).searchParams.get("url")).toBe(url);
  const linkedIn = await dialog
    .getByRole("link", { name: "LinkedIn" })
    .getAttribute("href");
  expect(new URL(linkedIn!).searchParams.get("url")).toBe(url);
  const wechat = dialog.getByRole("button", { name: "微信扫码" });
  await wechat.click();
  const qr = dialog.getByRole("img", { name: "分享链接二维码" });
  await expect(qr).toBeVisible();
  await expect
    .poll(() => qr.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  await wechat.click();
  await dialog.getByRole("button", { name: "复制链接" }).click();
  expect(await page.evaluate(() => localStorage.getItem("copied-link"))).toBe(
    url,
  );
  await page.screenshot({ path: "outputs/ui-review/share-dialog-desktop.png" });
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await page.getByTestId("markdown-source").fill("# 林墨\n\n更新后的本地内容");
  await page.getByRole("button", { name: "分享简历" }).click();
  await dialog.getByRole("button", { name: "更新公开版本" }).click();
  await expect(
    dialog.getByRole("button", { name: "更新公开版本" }),
  ).toBeEnabled();
  await dialog.getByRole("button", { name: "关闭分享", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "复制链接" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "微信扫码" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "重新开启并发布" }).click();
  await expect(input).toHaveValue(url);
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await page.goto(url);
  await expect(page.getByTestId("resume-paper")).toContainText(
    "更新后的本地内容",
  );
  await expect(page.getByRole("button", { name: "下载 PDF" })).toBeVisible();
  // 阅读页面直接展示简历自己的标题，文件名只用于下载。
  await expect(
    page.getByRole("heading", { name: "分享验收", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "林墨", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("header a.brand")).toHaveCount(0);
  await expect(page.getByText("公开预览", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "墨格首页" })).toBeVisible();
  expect(
    await page
      .locator("a.brand img")
      .evaluate((image) => image.getBoundingClientRect().width <= 24),
  ).toBe(true);
  await expect(page.getByTestId("resume-paper")).toBeVisible();
  // 手机阅读页也能打开同一份短链接的分享面板。
  await page.getByRole("button", { name: "分享此页" }).click();
  const social = page.getByRole("dialog", { name: "分享此页" });
  await social.getByRole("button", { name: "微信扫码" }).click();
  await expect(social.getByRole("textbox", { name: "分享地址" })).toHaveValue(
    url,
  );
  await social.getByRole("button", { name: "关闭", exact: true }).click();
  // 手机仅缩小整张 A5 纸；模板的栏数、字号和边距仍按发布值计算。
  const native = getPaperSize("a5");
  const viewportWidth = await page
    .locator("main header")
    .evaluate((el) => el.clientWidth);
  await expect
    .poll(() =>
      page.getByTestId("resume-paper").evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          width: style.width,
          columns: style.columnCount,
          font: style.fontSize,
          padding: style.paddingLeft,
          visualWidth: Math.round(el.getBoundingClientRect().width),
          visualHeight: Math.round(el.getBoundingClientRect().height),
        };
      }),
    )
    .toEqual({
      width: `${native.width}px`,
      columns: "2",
      font: "12px",
      padding: "36px",
      visualWidth: viewportWidth,
      visualHeight: Math.round((native.height * viewportWidth) / native.width),
    });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("手机分享入口和弹窗可用，未登录时不上传内容", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await setup(page, false);
  await page.getByRole("button", { name: "分享简历" }).click();
  const dialog = page.getByRole("dialog", { name: "分享简历", exact: true });
  await expect(
    dialog.getByText("登录后发布这份简历。仅在你点击发布时上传当前内容。"),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "发布并生成链接" }),
  ).toHaveCount(0);
  expect(fixture.writes).toBe(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "outputs/ui-review/share-dialog-mobile.png" });
});

test("云端不可用时给出可操作提示", async ({ page }) => {
  const fixture = await setup(page, false, false);
  await page.getByRole("button", { name: "分享简历" }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "云端分享暂不可用",
  );
  expect(fixture.writes).toBe(0);
});

/** 验证分享页先显示轻量加载骨架，数据到达后切换为简历正文。 */
test("公开预览显示轻量加载骨架后进入可读状态", async ({ page }) => {
  const resume = createResume("预览加载验收", "# 林墨\n\n## 经历\n分享内容");
  await page.route("**/api/platform/share/Ab3kP", async (route) => {
    await page.waitForTimeout(400);
    await route.fulfill({ json: { resume, pdf: false } });
  });
  await page.route("**/api/platform/share/Ab3kP/view", (route) =>
    route.fulfill({ json: { ok: true } }),
  );

  await page.goto("/s/Ab3kP");
  await expect(page.getByRole("status")).toHaveText("正在读取分享预览");
  await expect(page.getByTestId("public-preview-skeleton")).toBeVisible();
  await expect(page.getByTestId("resume-paper")).toContainText("分享内容");
});
