import { expect, sourceValue, selectSource } from "./helpers/markdown-source";
import { localLibrary } from "./helpers/local-library";
import { test, type Page } from "@playwright/test";
import { defaultAppearance } from "@/features/resume/model/model";
import { getColumnWidthKey } from "@/features/resume/markdown/section-column";

const original = "# 林墨\n产品设计师\n\n## 工作经历\n负责产品体验设计。\n";
const translated = ["Lin Mo", "Product Designer", "Experience", "Designed product experiences."];

/** 使用当前用例的原稿进入本地编辑器。 */
async function openEditor(page: Page, markdown = original, appearance = defaultAppearance) {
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
    { appearance, markdown },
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
  await expect(source).toHaveMarkdown(/\*\*<u>设计能力<\/u>\*\*/);
  await select("设计能力");
  await toolbar.getByRole("button", { name: "文字颜色和高亮", exact: true }).click();
  await page.getByRole("button", { name: "白色", exact: true }).click();
  await expect(source).toHaveMarkdown(/<mark data-resume-background="#ffffff">设计能力<\/mark>/);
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
  // 新登记的模板短码也应能从图标库插入。
  await expect(iconDialog.getByRole("button", { name: "插入 folder", exact: true })).toBeVisible();
  await expect(iconDialog.getByRole("button", { name: "插入 file", exact: true })).toBeVisible();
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
  const preview = css.getByRole("region", { name: "实时纸面预览" });
  // 补全插入合法的属性和值，完成的规则仍会更新纸面。
  await cssSource.fill("h2 { text-");
  await cssSource.pressSequentially("alig");
  await css.getByRole("option", { name: "text-align", exact: true }).click();
  await cssSource.pressSequentially("cent");
  await css.getByRole("option", { name: "center", exact: true }).click();
  await cssSource.pressSequentially("; }");
  await expect(cssSource).toHaveText("h2 { text-align: center; }");
  await expect(preview.locator("h2")).toHaveCSS("text-align", "center");
  // 在不同规则之间移动光标时，即使 CSS 原稿没变，预览也应更新高亮和匹配提示。
  await cssSource.fill("h2 { color: #123456; }\n.missing { color: red; }");
  await cssSource.press("End");
  await expect(preview.getByRole("status")).toContainText("纸面无匹配");
  await expect(preview.locator("[data-css-preview-match]")).toHaveCount(0);
  await cssSource.press("ArrowUp");
  await expect(preview.getByRole("status")).toContainText("命中 1 处");
  await expect(preview.locator("h2[data-css-preview-match]")).toHaveCSS("outline-style", "solid");
  await expect(preview.locator("h2")).toHaveCSS("color", "rgb(18, 52, 86)");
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

/** 用自定义结构验证片段请求、应用前备份及纸面样式。 */
test("整篇翻译只发送文字，并保留双栏、合并单元格与样式", async ({ page }) => {
  await mockTranslation(page);
  const richTable = [[{ markdown: "_移动端_", colspan: 2, colwidth: [120, 80], background: "#fee2e2" }]];
  const source = [
    "# 林墨", "", "::: columns", "::: column-left", "## 工作经历", "",
    '**负责** <span data-resume-size="18">产品设计</span>', "",
    "::: column-right", "## 项目", "",
    "```moge-table-v1", JSON.stringify(richTable), "```", "::: end-columns",
  ].join("\n");
  const translations = ["Lin Mo", "Experience", "Led", "Product design", "Projects", "Mobile"];
  const requests: Record<string, unknown>[] = [];
  await page.route("**/api/platform/ai/translate-document", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: {
      translations: translations.map((text, id) => ({ id, text })).reverse(),
    } });
  });
  await openEditor(page, source, {
    ...defaultAppearance,
    columnWidths: { [getColumnWidthKey("columns", source.indexOf("::: columns"))]: 63 },
    sectionPositions: { [JSON.stringify(["工作经历", 0])]: { widthPx: 150 } },
  });
  const mobilePreview = page.getByRole("radio", { name: "预览", exact: true });
  if (await mobilePreview.isVisible()) await mobilePreview.click();
  await page.getByRole("button", { name: "翻译简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "翻译简历", exact: true });
  await expect(dialog.getByText("将发送给：测试翻译服务")).toBeVisible();
  expect(requests).toHaveLength(0);
  await dialog.getByRole("button", { name: "确认发送并翻译" }).click();
  await expect(dialog.locator("pre").last()).toContainText("**Led**");
  expect(requests).toEqual([
    {
      blocks: [
        [{ id: 0, text: "林墨" }],
        [{ id: 1, text: "工作经历" }],
        [{ id: 2, text: "负责" }, { id: 3, text: "产品设计" }],
        [{ id: 4, text: "项目" }],
        [{ id: 5, text: "移动端" }],
      ],
      targetLanguage: "英语",
      consent: true,
      revision: "a".repeat(64),
    },
  ]);
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(source);
  await dialog.getByRole("button", { name: "应用译文" }).click();
  await expect(dialog).toBeHidden();
  const paper = page.locator("#editor-paper");
  const frame = paper.locator(".resume-two-column");
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute("style", /--resume-left-ratio:\s*0\.63/);
  const left = frame.locator('[data-column="left"]');
  const right = frame.locator('[data-column="right"]');
  await expect(left.locator("h2")).toHaveText("Experience");
  await expect(left.locator("strong")).toHaveText("Led");
  await expect(left.getByText("Product design", { exact: true })).toHaveCSS("font-size", "18px");
  await expect(right.locator("h2")).toHaveText("Projects");
  const merged = right.locator('td[colspan="2"]');
  await expect(merged.locator("em")).toHaveText("Mobile");
  await expect(merged).toHaveCSS("background-color", "rgb(254, 226, 226)");
  await expect(right.locator("col").first()).toHaveAttribute("style", /width:\s*60%/);
  const library = await localLibrary(page);
  const backups = library.history["preview-actions"];
  expect(library.resumes[0].appearance.sectionPositions).toEqual({
    [JSON.stringify(["Experience", 0])]: { widthPx: 150 },
  });

  expect(
    backups.some(
      (entry: { label: string; resume: { markdown: string } }) =>
        entry.label === "翻译前原稿" && entry.resume.markdown === source,
    ),
  ).toBe(true);
});

/** 验证额度提示显示在翻译弹窗中，失败与原稿变更都不会触发写回。 */
test("翻译失败和原稿变更不会覆盖原文，未登录时无法发送", async ({ page }) => {
  await mockTranslation(page);
  let response: "quota" | "incomplete" | "success" = "quota";
  await page.route("**/api/platform/ai/translate-document", (route) =>
    response === "quota"
      ? route.fulfill({ status: 429, json: { message: "今日 AI 次数已用完" } })
      : route.fulfill({ json: {
        translations: (response === "incomplete" ? translated.slice(0, 1) : translated)
          .map((text, id) => ({ id, text })),
      } }),
  );
  await openEditor(page);
  await page.getByRole("button", { name: "翻译简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "翻译简历", exact: true });
  await dialog.getByRole("button", { name: "确认发送并翻译" }).click();
  const quotaAlert = dialog.getByRole("alert");
  await expect(quotaAlert).toHaveText("今日 AI 次数已用完");
  await expect(quotaAlert).toHaveClass(/\btext-danger\b/);
  expect(await quotaAlert.evaluate((node) =>
    getComputedStyle(node).color !== getComputedStyle(node.parentElement!).color,
  )).toBe(true);
  await expect(page.getByTestId("markdown-source")).toHaveMarkdown(original);
  response = "incomplete";
  await dialog.getByRole("button", { name: "确认发送并翻译" }).click();
  await expect(page.getByText("译文片段不完整，请重新翻译。", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "应用译文" })).toHaveCount(0);
  response = "success";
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
        // 在窄屏点击建议，基础样式可补全整张纸的选择器。
        await base.fill(".");
        await base.pressSequentially("resume-pap");
        await dialog.getByRole("option", { name: /\.resume-paper/ }).click();
        await expect(base).toHaveText(".resume-paper");
        // 变量补全替换输入中的变量名，保持右括号和分号完整。
        await base.fill(".resume-paper h2 { color: var(); }");
        await base.press("End");
        for (let index = 0; index < 4; index++) await base.press("ArrowLeft");
        await base.pressSequentially("--resume-co");
        await dialog.getByRole("option", { name: "--resume-color", exact: true }).click();
        await expect(base).toHaveText(".resume-paper h2 { color: var(--resume-color); }");
        await base.fill(".resume-paper h2 { font-size: 1.3em; }");
        const preview = dialog.getByRole("region", { name: "实时纸面预览" });
        // 窄屏基础样式同样要显示选择器并描边命中的标题。
        await expect(preview.getByRole("status")).toContainText(".resume-paper h2");
        await expect(preview.locator("h2[data-css-preview-match]")).toHaveCSS("outline-style", "solid");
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
