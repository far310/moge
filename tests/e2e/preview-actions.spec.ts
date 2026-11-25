import { expect, sourceValue, selectSource } from "./helpers/markdown-source";
import { localLibrary } from "./helpers/local-library";
import { test, type Page } from "@playwright/test";
import { defaultAppearance } from "@/features/resume/model/model";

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
  await page.goto("/editor-v2/preview-actions");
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

test("Markdown 与可视化共用工具栏，格式、撤销和模式切换一致", async ({
  page,
}) => {
  await openEditor(page);
  const source = page.getByTestId("markdown-source");
  const toolbar = page.getByRole("toolbar", { name: "Markdown 格式工具栏" });
  async function select(text: string) {
    await selectSource(source, text);
  }
  await source.fill("# 林墨\n\n设计能力\n项目管理\n第二个项目\n");
  await select("设计能力");
  await toolbar.getByRole("button", { name: "粗体", exact: true }).click();
  await expect(source).toHaveMarkdown(/\*\*设计能力\*\*/);
  await toolbar.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(source).not.toHaveMarkdown(/\*\*/);
  await toolbar.getByRole("button", { name: "重做", exact: true }).click();
  await expect(source).toHaveMarkdown(/\*\*设计能力\*\*/);
  await select("设计能力");
  await toolbar.getByRole("button", { name: "下划线", exact: true }).click();
  await expect(source).toHaveMarkdown(/\*\*\+\+设计能力\+\+\*\*/);
  await select("设计能力");
  await toolbar.getByRole("button", { name: "高亮", exact: true }).click();
  await expect(source).toHaveMarkdown(/==设计能力==/);
  await select("项目管理\n第二个项目");
  await toolbar.getByRole("button", { name: "列表", exact: true }).click();
  await page.getByRole("menuitem", { name: "有序列表", exact: true }).click();
  await expect(source).toHaveMarkdown(/1\. 项目管理\n2\. 第二个项目/);
  await toolbar.getByRole("button", { name: "列表", exact: true }).click();
  await page.getByRole("menuitem", { name: "有序列表", exact: true }).click();
  await expect(source).toHaveMarkdown(/\n项目管理\n第二个项目/);
  await select("项目管理");
  await toolbar.getByRole("button", { name: "链接", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "插入链接" });
  await dialog
    .getByRole("textbox", { name: "链接地址" })
    .fill("https://example.com/portfolio");
  await dialog.getByRole("button", { name: "插入", exact: true }).click();
  await expect(source).toHaveMarkdown(
    /\[项目管理\]\(https:\/\/example.com\/portfolio\)/,
  );
  const formatted = await sourceValue(source);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.locator(".rich-content");
  await expect(rich.locator("strong u mark")).toHaveText("设计能力");
  await expect(rich.getByRole("link", { name: "项目管理" })).toHaveAttribute(
    "href",
    "https://example.com/portfolio",
  );
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect
    .poll(async () => (await sourceValue(source)).trim())
    .toBe(formatted.trim());
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mode of ["可视化", "Markdown"]) {
    await page.getByRole("radio", { name: mode, exact: true }).click();
    const bar = page.locator(".editor-toolbar:visible");
    const bounds = await bar.boundingBox();
    const tabs = await bar.locator(".editor-mode-tabs").boundingBox();
    expect(tabs!.x + tabs!.width).toBeLessThanOrEqual(
      bounds!.x + bounds!.width,
    );
    await expect(
      bar.getByRole("radio", { name: "Markdown", exact: true }),
    ).toBeVisible();
    await expect(
      bar.getByRole("radio", { name: "可视化", exact: true }),
    ).toBeVisible();
  }
});

test("预览入口有悬停反馈，排版、图标、CSS 与字体设置可用", async ({ page }) => {
  await openEditor(page);
  const toolbar = page.locator(".preview-tools");
  for (const label of ["内容布局", "翻译简历", "设置 CSS", "设置字体", "专注写作"]) {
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
  // 专注入口收起预览后，用同一个图标栏恢复双栏。
  await expect(page.getByTestId("resume-paper")).toBeHidden();
  await expect(page.getByTestId("markdown-source")).toBeVisible();
  await page.getByRole("button", { name: "展开预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toBeVisible();
  await expect(
    toolbar.getByRole("button", { name: "插入图标", exact: true }),
  ).toHaveCount(0);
  // 两种编辑模式都从插入菜单打开图标库。
  await page.getByRole("toolbar", { name: "Markdown 格式工具栏" })
    .getByRole("button", { name: "插入", exact: true }).click();
  await page.getByRole("menuitem", { name: "插入图标", exact: true }).click();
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
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(
    /icon:email/,
  );
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await page.getByRole("toolbar", { name: "可视化格式工具栏" })
    .getByRole("button", { name: "插入", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "插入图标", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".rich-resume-icon svg")).toBeVisible();
  await expect(page.locator(".resume-icon-inline svg")).toBeVisible();
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await page.getByRole("button", { name: "设置 CSS", exact: true }).click();
  const css = page.getByRole("dialog", { name: "设置 CSS", exact: true });
  const cssSource = css.getByRole("textbox", { name: "自定义 CSS" });
  const originalColor = await page.getByTestId("resume-paper").locator("h2").evaluate((element) => getComputedStyle(element).color);
  await cssSource.fill("h2 { color: #123456; }");
  await expect(css.getByRole("region", { name: "实时纸面预览" }).locator("h2")).toHaveCSS("color", "rgb(18, 52, 86)");
  await expect(page.getByTestId("resume-paper").locator("h2")).toHaveCSS("color", originalColor);
  await css.getByRole("button", { name: "取消", exact: true }).click();
  await page.getByRole("button", { name: "设置 CSS", exact: true }).click();
  // 取消后恢复占位提示，超长输入也不能覆写当前草稿。
  await expect(cssSource.locator(".cm-placeholder")).toBeVisible();
  await cssSource.focus();
  await page.keyboard.insertText("a".repeat(5_001));
  await expect(page.getByText("简历 CSS 最多 5,000 字符", { exact: true })).toBeVisible();
  await expect(cssSource.locator(".cm-placeholder")).toBeVisible();
  await cssSource.fill("h2 { color: #123456; }");
  // 切换基础样式页签时，保留尚未应用的覆盖规则。
  await css.getByRole("tab", { name: "基础样式" }).click();
  await expect(css.getByLabel("当前纸张基础 CSS")).toContainText("--resume-color:");
  await expect(cssSource).toBeHidden();
  await css.getByRole("tab", { name: "自定义 CSS" }).click();
  await expect(cssSource).toHaveText("h2 { color: #123456; }");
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

/** 手机预览可直接换栏和调比例，重新载入后仍使用同一份原稿版式。 */
test("简历预览的内容布局保存章节栏位和双栏比例", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  const source = page.getByTestId("markdown-source");
  await source.fill(original + "\n## 技能\n界面设计\n");
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await page.getByRole("button", { name: "内容布局", exact: true }).click();
  const layout = page.getByRole("dialog", { name: "内容布局", exact: true });
  await layout.getByRole("button", { name: "将技能移到右栏", exact: true }).click();
  await expect(layout.getByRole("button", { name: "将技能移到左栏", exact: true })).toBeVisible();
  const ratio = layout.getByRole("slider", { name: "双栏比例", exact: true });
  await ratio.press("ArrowRight");
  await page.keyboard.press("Escape");

  const paper = page.getByTestId("resume-paper");
  const separator = paper.getByRole("separator", { name: "双栏比例", exact: true });
  const rightHeading = paper.locator('[data-column="right"]').getByRole("heading", { name: "技能", exact: true });
  await expect(separator).toHaveAttribute("aria-valuetext", "左 51% · 右 49%");
  await expect(rightHeading).toBeVisible();
  await page.reload();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(separator).toHaveAttribute("aria-valuetext", "左 51% · 右 49%");
  await expect(rightHeading).toBeVisible();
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
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(original);
  await dialog.getByRole("button", { name: "应用译文" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(translated);
  const backups = (await localLibrary(page)).history["preview-actions"];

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
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(original);
  fail = false;
  await dialog.getByRole("button", { name: "确认发送并翻译" }).click();
  await expect(dialog.getByRole("button", { name: "应用译文" })).toBeVisible();
  const changed = original + "\n新的经历\n";
  const otherTab = await page.context().newPage();
  await otherTab.goto("/editor-v2/preview-actions");
  await otherTab.getByTestId("markdown-source").fill(changed);
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(changed);
  await otherTab.close();

  await dialog.getByRole("button", { name: "应用译文" }).click();
  await expect(
    page.getByText("原稿已变化，请重新翻译后再应用", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(changed);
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

/** 邮箱行的重复链接语法不显示在纸张上，原稿和自定义标签保留。 */
test("邮箱预览仅显示地址并保留邮件链接", async ({ page }) => {
  await openEditor(page);
  const source = page.getByTestId("markdown-source");
  const address = "moge@example.com";
  const href = `mailto:${address}`;
  const escapedLabel = `\\[${address}\\](${href})`;
  const markdown = [
    "# 墨格",
    "::: left\n" + `icon:email ${escapedLabel}\n\nicon:email [${escapedLabel}](${href})\n:::`,
    `icon:email [联系我](${href})`,
  ].join("\n\n");
  await source.fill(markdown);
  const paper = page.getByTestId("resume-paper");
  const contacts = paper.locator(".resume-left p");
  await expect(contacts).toHaveText([address, address]);
  const emails = contacts.getByRole("link", { name: address, exact: true });
  await expect(emails).toHaveCount(2);
  await expect(emails.first()).toHaveAttribute("href", href);
  await expect(paper.getByRole("link", { name: "联系我", exact: true })).toHaveAttribute("href", href);
  await expect(source).toHaveMarkdown(markdown);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(emails.first()).toBeVisible();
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
      if (label === "设置 CSS") {
        // 在手机弹窗内切换并编辑基础样式，取消后返回纸面。
        await dialog.getByRole("tab", { name: "基础样式" }).click();
        const base = dialog.getByRole("textbox", { name: "当前纸张基础 CSS" });
        await expect(base).toContainText("--resume-color:");
        await base.fill(".resume-paper h2 { font-size: 1.3em; }");
        const preview = dialog.getByRole("region", { name: "实时纸面预览" });
        await expect(preview.locator("h2")).toHaveCSS("font-size", "15.6px");
        const editorBox = await base.boundingBox();
        const previewBox = await preview.boundingBox();
        expect(previewBox!.y).toBeGreaterThan(editorBox!.y + editorBox!.height);
        expect(previewBox!.y + previewBox!.height).toBeLessThan(844);
      }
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
  // 手机仍使用原有的编辑／预览切换，不显示桌面窄栏。
  await page.getByRole("button", { name: "专注写作", exact: true }).click();
  await expect(page.getByRole("radio", { name: "编辑", exact: true })).toBeChecked();
  await expect(page.getByRole("button", { name: "展开预览", exact: true })).toBeHidden();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toBeVisible();
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await page.getByRole("toolbar", { name: "Markdown 格式工具栏" })
    .getByRole("button", { name: "插入", exact: true }).click();
  await page.getByRole("menuitem", { name: "插入图标", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "插入 phone", exact: true })
    .click();
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(
    /icon:phone/,
  );
});
