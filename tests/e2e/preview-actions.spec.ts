import { test, expect, type Page } from "@playwright/test";
import { defaultAppearance } from "../../lib/model";

const original = "# 林墨\n产品设计师\n\n## 工作经历\n负责产品体验设计。\n";
const translated =
  "# Lin Mo\nProduct Designer\n\n## Experience\nDesigned product experiences.\n";

async function openEditor(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    ({ appearance, markdown }) => {
      if (localStorage.getItem("moge.library.v1")) return;
      const now = new Date().toISOString();
      localStorage.setItem(
        "moge.library.v1",
        JSON.stringify({
          version: 1,
          history: {},
          resumes: [
            {
              id: "preview-actions",
              title: "预览工具验收",
              markdown,
              appearance,
              plugins: ["check", "fit", "sync"],
              createdAt: now,
              updatedAt: now,
            },
          ],
        }),
      );
    },
    { appearance: defaultAppearance, markdown: original },
  );
  await page.goto("/editor/preview-actions");
  await expect(page.getByTestId("markdown-source")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator(".editor-subbar")).toHaveCount(0);
  const header = page.locator(".editor-header");
  await expect(
    header.getByRole("button", { name: "文件", exact: true }),
  ).toBeVisible();
  const headerBounds = await header.boundingBox();
  const exportBounds = await header
    .getByRole("button", { name: "导出简历", exact: true })
    .boundingBox();
  expect(exportBounds!.x + exportBounds!.width).toBeLessThanOrEqual(
    headerBounds!.x + headerBounds!.width,
  );
  expect(headerBounds!.height).toBeLessThanOrEqual(56);
}

async function mockTranslation(page: Page, loggedIn = true) {
  await page.route("**/api/platform/auth/session", (route) =>
    route.fulfill({
      json: {
        user: loggedIn
          ? { id: "user", wallet: "0x1234", vip: false, admin: false }
          : null,
      },
    }),
  );
  await page.route("**/api/platform/status", (route) =>
    route.fulfill({
      json: {
        database: true,
        wallet: true,
        collaboration: true,
        storage: true,
        config: {
          ai: {
            translate: {
              enabled: true,
              name: "测试翻译服务",
              inputLimit: 10000,
              revision: "a".repeat(64),
            },
          },
        },
      },
    }),
  );
}

test("预览入口有悬停反馈，排版、图标、CSS 与字体设置可用", async ({ page }) => {
  await openEditor(page);
  const toolbar = page.locator(".preview-tools");
  for (const label of ["翻译简历", "设置 CSS", "设置字体", "专注写作"]) {
    const button = toolbar.getByRole("button", { name: label, exact: true });
    await expect(
      page
        .locator(".editor-subbar")
        .getByRole("button", { name: label, exact: true }),
    ).toHaveCount(0);
    await expect
      .poll(async () => {
        await page.mouse.move(0, 0);
        await button.hover();
        return button.getAttribute("data-hovered");
      })
      .toBe("true");
    await expect(button).toHaveCSS("background-color", "rgb(238, 241, 246)");
    await expect(page.getByRole("tooltip")).toHaveText(label);
    await page.mouse.move(0, 0);
    await expect(page.getByRole("tooltip")).toBeHidden();
  }
  await expect(
    page.getByRole("button", { name: "排版设置", exact: true }),
  ).toHaveCount(0);
  await expect(
    toolbar.getByRole("button", { name: "预览快捷设置", exact: true }),
  ).toBeVisible();
  await toolbar.getByRole("button", { name: "专注写作", exact: true }).click();
  await expect(page.locator(".preview-panel")).toBeHidden();
  await expect(page.getByTestId("markdown-source")).toBeVisible();
  await page.getByRole("button", { name: "返回双栏", exact: true }).click();
  await expect(page.locator(".preview-panel")).toBeVisible();
  await expect(
    toolbar.getByRole("button", { name: "插入图标", exact: true }),
  ).toHaveCount(0);
  await page
    .locator(".source-toolbar")
    .getByRole("button", { name: "插入图标", exact: true })
    .click();
  const iconDialog = page.getByRole("dialog", { name: "插入图标" });
  await expect(
    iconDialog.getByRole("searchbox", { name: "搜索图标" }),
  ).toBeFocused();
  const iconDialogBox = await iconDialog.boundingBox();
  expect(iconDialogBox).not.toBeNull();
  expect(iconDialogBox!.width).toBeGreaterThan(700);
  await expect(iconDialog.locator(".icon-library button").first()).toHaveCSS(
    "width",
    /px/,
  );
  await expect(iconDialog.locator(".icon-library button")).toHaveCount(24);
  await iconDialog.getByRole("button", { name: /^联系/ }).click();
  await expect(iconDialog.locator(".icon-library button")).toHaveCount(6);
  const iconSearch = iconDialog.getByRole("searchbox", { name: "搜索图标" });
  await iconSearch.fill("邮箱");
  await expect(iconDialog.locator(".icon-library button")).toHaveCount(1);
  await expect(iconDialog.locator(".icon-library button svg")).toBeVisible();
  await iconSearch.fill("");
  await iconDialog
    .getByRole("button", { name: "插入 email", exact: true })
    .click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(/icon:email/);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(
    page
      .locator(".rich-toolbar")
      .getByRole("button", { name: "插入图标", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".rich-resume-icon svg")).toBeVisible();
  await expect(page.locator(".resume-icon-inline svg")).toBeVisible();
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await page.getByRole("button", { name: "设置 CSS", exact: true }).click();
  const css = page.getByRole("dialog", { name: "设置 CSS", exact: true });
  await css
    .getByRole("textbox", { name: "自定义 CSS" })
    .fill("h2 { color: #123456; }");
  await css.getByRole("button", { name: "取消", exact: true }).click();
  await page.getByRole("button", { name: "设置 CSS", exact: true }).click();
  await expect(css.getByRole("textbox", { name: "自定义 CSS" })).toHaveValue(
    "",
  );
  await css
    .getByRole("textbox", { name: "自定义 CSS" })
    .fill("h2 { color: #123456; }");
  await css.getByRole("button", { name: "应用 CSS", exact: true }).click();
  const paper = page.getByTestId("resume-paper");
  await expect(paper.locator("h2")).toHaveCSS("color", "rgb(18, 52, 86)");
  await page.getByRole("button", { name: "设置字体", exact: true }).click();
  const font = page.getByRole("dialog", { name: "设置字体", exact: true });
  await font.getByRole("button", { name: /简历字体/ }).click();
  await page.getByRole("option", { name: "雅致 · 宋体" }).click();
  await expect(paper).toHaveCSS("--resume-font", 'Georgia, "Songti SC", serif');
  const size = font.getByRole("slider", { name: "正文大小" });
  await size.focus();
  await size.press("ArrowRight");
  await expect(paper).toHaveCSS("--resume-size", "12.5px");
  const lineHeight = font.getByRole("slider", { name: "行间距" });
  await lineHeight.focus();
  await lineHeight.press("ArrowRight");
  await expect(paper).toHaveCSS("--resume-line", "1.7");
  const padding = font.getByRole("slider", { name: "页面留白" });
  await padding.focus();
  await padding.press("ArrowRight");
  await padding.press("ArrowRight");
  await expect(paper).toHaveCSS("--resume-padding", "48px");
  await expect(font).toBeVisible();
  await page.screenshot({ path: "/private/tmp/moge-preview-font-desktop.png" });
  await page.keyboard.press("Escape");
  await expect(font).toBeHidden();
  await page.reload();
  await expect(paper.locator("h2")).toHaveCSS("color", "rgb(18, 52, 86)");
  await expect(paper).toHaveCSS("--resume-size", "12.5px");
  await expect(paper).toHaveCSS("--resume-font", 'Georgia, "Songti SC", serif');
  await expect(paper).toHaveCSS("--resume-line", "1.7");
  await expect(paper).toHaveCSS("--resume-padding", "48px");
});

test("翻译先确认发送，结果经确认应用并备份原稿", async ({ page }) => {
  await mockTranslation(page);
  const requests: Record<string, unknown>[] = [];
  await page.route("**/api/platform/ai", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { text: translated } });
  });
  await openEditor(page);
  await page.getByRole("button", { name: "翻译简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "翻译简历", exact: true });
  await expect(dialog.getByText("将发送给：测试翻译服务")).toBeVisible();
  expect(requests).toHaveLength(0);
  await dialog.getByRole("button", { name: "确认发送并翻译" }).click();
  await expect(dialog.getByText(translated, { exact: true })).toBeVisible();
  expect(requests).toEqual([
    {
      task: "translate",
      text: original,
      targetLanguage: "英语",
      consent: true,
      revision: "a".repeat(64),
    },
  ]);
  await expect(page.getByTestId("markdown-source")).toHaveValue(original);
  await dialog.getByRole("button", { name: "应用译文" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("markdown-source")).toHaveValue(translated);
  const backups = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("moge.library.v1")!).history[
        "preview-actions"
      ],
  );
  expect(
    backups.some(
      (entry: { label: string; resume: { markdown: string } }) =>
        entry.label === "翻译前原稿" && entry.resume.markdown === original,
    ),
  ).toBe(true);
});

test("翻译失败和原稿变更不会覆盖原文，未登录时无法发送", async ({ page }) => {
  await mockTranslation(page);
  let fail = true;
  await page.route("**/api/platform/ai", (route) =>
    fail
      ? route.fulfill({ status: 502, json: { message: "翻译服务暂时不可用" } })
      : route.fulfill({ json: { text: translated } }),
  );
  await openEditor(page);
  await page.getByRole("button", { name: "翻译简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "翻译简历", exact: true });
  await dialog.getByRole("button", { name: "确认发送并翻译" }).click();
  await expect(
    page.getByText("翻译服务暂时不可用", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("markdown-source")).toHaveValue(original);
  fail = false;
  await dialog.getByRole("button", { name: "确认发送并翻译" }).click();
  await expect(dialog.getByRole("button", { name: "应用译文" })).toBeVisible();
  const changed = original + "\n新的经历\n";
  await page.evaluate((markdown) => {
    const raw = localStorage.getItem("moge.library.v1")!;
    const library = JSON.parse(raw);
    library.resumes[0].markdown = markdown;
    const next = JSON.stringify(library);
    localStorage.setItem("moge.library.v1", next);
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "moge.library.v1",
        oldValue: raw,
        newValue: next,
      }),
    );
  }, changed);
  await dialog.getByRole("button", { name: "应用译文" }).click();
  await expect(
    page.getByText("原稿已变化，请重新翻译后再应用", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("markdown-source")).toHaveValue(changed);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await mockTranslation(page, false);
  await page.reload();
  await page.getByRole("button", { name: "翻译简历", exact: true }).click();
  await expect(
    dialog.getByRole("link", { name: "连接钱包并登录" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "确认发送并翻译" }),
  ).toBeDisabled();
});

test("手机预览入口可用，专注写作可以返回预览", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockTranslation(page, false);
  await openEditor(page);
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  for (const label of ["设置 CSS", "设置字体", "翻译简历"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: label, exact: true });
    await expect(dialog).toBeVisible();
    if (label === "设置字体") {
      await expect(dialog.getByRole("slider")).toHaveCount(3);
      await page.screenshot({
        path: "/private/tmp/moge-preview-font-mobile.png",
      });
      await page.keyboard.press("Escape");
    } else {
      await dialog.getByRole("button", { name: "关闭", exact: true }).click();
    }
  }
  await expect(
    page.getByRole("button", { name: "排版设置", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "预览快捷设置", exact: true }).click();
  await page.getByRole("menuitem", { name: "更多排版设置" }).click();
  await expect(
    page.getByRole("dialog", { name: "简历设置", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "关闭简历设置" }).click();
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await page.getByRole("button", { name: "插入图标", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "插入 phone", exact: true })
    .click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(/icon:phone/);
});
