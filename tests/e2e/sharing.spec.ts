import { test, expect, type Page } from "@playwright/test";
import { createResume } from "@/features/resume/model/model";

async function setup(page: Page, loggedIn = true, available = true) {
  const resume = createResume(
    "分享验收",
    "# 林墨\n\n## 工作经历\n发布前的内容",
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
  await page.goto("/editor/" + resume.id);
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
  await dialog.getByRole("button", { name: "重新开启并发布" }).click();
  await expect(input).toHaveValue(url);
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await page.goto(url);
  await expect(page.getByTestId("resume-paper")).toContainText(
    "更新后的本地内容",
  );
  await expect(page.getByRole("button", { name: "下载 PDF" })).toBeVisible();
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
