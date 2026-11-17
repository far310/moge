import { expect, sourceSnapshot } from "./helpers/markdown-source";
import { test } from "@playwright/test";
import { createResume } from "../../lib/model";

async function expectModeAtToolbarEnd(
  page: import("@playwright/test").Page,
  selector: string,
) {
  const toolbar = page.locator(selector);
  const modes = toolbar.locator(".editor-mode-tabs");
  await expect(modes).toBeVisible();
  await expect(
    page.locator(".content-editor > .editor-pane-heading"),
  ).toHaveCount(0);
  const placement = await modes.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const parent = element.parentElement!;
    const toolbar = parent.getBoundingClientRect();
    return {
      right:
        toolbar.right -
        parseFloat(getComputedStyle(parent).paddingRight) -
        bounds.right,
      center: bounds.y + bounds.height / 2 - toolbar.y - toolbar.height / 2,
    };
  });
  expect(Math.abs(placement.right)).toBeLessThanOrEqual(1);
  expect(Math.abs(placement.center)).toBeLessThanOrEqual(1);
}

async function openEditor(page: import("@playwright/test").Page) {
  // Exercise the editor independently of the cloud account/create flow.
  const resume = createResume(
    "产品设计师 · 2026",
    "# 林墨\n\n## 工作经历\n负责产品体验设计。\n",
  );
  await page.addInitScript((resume) => {
    if (localStorage.getItem("moge.library.v1")) return;
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({
        version: 1,
        history: {},
        resumes: [resume],
      }),
    );
  }, resume);
  await page.goto("/editor/" + resume.id);
  await expect(page.getByTestId("markdown-source")).toBeVisible({
    timeout: 20000,
  });
}

async function expectPreviewFooter(page: import("@playwright/test").Page) {
  const preview = page.locator(".preview-panel");
  await expect(preview.locator(".editor-pane-heading")).toHaveCount(0);
  await expect(
    preview.locator(".editor-pane-footer .page-size-label"),
  ).toContainText(/A4 · 210 × 297 mm · \d+ 页/);
  await expect(
    preview.getByRole("button", {
      name: "浏览器打印 / 可选中文字的 PDF",
      exact: true,
    }),
  ).toBeVisible();
}

async function exercisePreviewShortcuts(page: import("@playwright/test").Page) {
  const trigger = page.getByRole("button", { name: "预览快捷设置" });
  const menu = page.getByRole("menu", { name: "预览快捷设置" });
  const paper = page.getByTestId("resume-paper");
  const sync = page.getByRole("switch", { name: "滚动跟随" });
  await expect(sync).toBeChecked();
  await sync.press("Space");
  await expect(sync).not.toBeChecked();
  await sync.press("Space");
  await expect(sync).toBeChecked();

  const themeTrigger = page.getByRole("button", { name: "主题色快捷设置" });
  await themeTrigger.click();
  const themePopover = page.locator(".studio-theme-popover");
  await expect(themePopover).toBeVisible();
  const popoverBox = await themePopover.boundingBox();
  expect(popoverBox).not.toBeNull();
  expect(popoverBox!.width).toBeLessThanOrEqual(248);
  const themeSwatches = themePopover.locator(
    '[data-slot="color-swatch-picker-item"]',
  );
  await expect(themeSwatches).toHaveCount(9);
  await expect(
    themePopover.getByRole("button", { name: "随机生成主题色" }),
  ).toBeVisible();
  const colorArea = await themePopover
    .locator(".studio-theme-area")
    .boundingBox();
  expect(colorArea).not.toBeNull();
  expect(colorArea!.width).toBeLessThanOrEqual(224);
  expect(Math.abs(colorArea!.width - colorArea!.height)).toBeLessThan(2);
  await themeSwatches.nth(5).click();
  await expect(paper).toHaveCSS("--resume-color", "#3b82f6");
  const themeHex = themePopover.locator(".studio-theme-field input");
  await themeHex.focus();
  const focusStyle = await themeHex.evaluate((input) => {
    const style = getComputedStyle(input);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(focusStyle).toEqual({ outline: "none", shadow: "none" });
  await themeHex.fill("#12AB34");
  await themeHex.press("Enter");
  await expect(paper).toHaveCSS("--resume-color", "#12ab34");
  await themeSwatches.nth(5).click();
  await expect(themeTrigger.locator(".preview-theme-swatch")).toHaveCSS(
    "background-color",
    "rgb(59, 130, 246)",
  );
  await page.keyboard.press("Escape");
  await expect(themePopover).toBeHidden();

  await expect(page.getByRole("button", { name: "上传证件照" })).toBeVisible();
  await page.getByRole("button", { name: "上传证件照" }).click();
  const photoDialog = page.getByRole("dialog", {
    name: "上传证件照",
    exact: true,
  });
  await photoDialog.locator('input[type="file"]').setInputFiles({
    name: "portrait.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
      "base64",
    ),
  });
  await photoDialog
    .getByRole("button", { name: "确认使用", exact: true })
    .click();
  await expect(photoDialog).toBeHidden();
  await expect(paper.getByRole("img", { name: "证件照" })).toHaveAttribute(
    "src",
    /^data:image\/(?:png|jpeg|webp);base64,/,
  );
  await expect(page.getByRole("button", { name: "更换证件照" })).toBeVisible();

  await trigger.click();
  await expect(menu.getByRole("menuitemradio", { name: /^A4/ })).toBeChecked();
  await menu.getByRole("menuitemradio", { name: /^A5/ }).click();
  await expect(menu).toBeHidden();
  await expect(page.locator(".preview-status")).toContainText(
    "A5 · 148 × 210 mm",
  );
  await trigger.click();
  await menu.getByRole("menuitemradio", { name: "米白", exact: true }).click();
  await expect(paper).toHaveCSS("background-color", "rgb(255, 252, 245)");
  await trigger.click();
  await menu.getByRole("menuitemradio", { name: "紧凑", exact: true }).click();
  await expect(paper).toHaveCSS("font-size", "11px");
  await expect(paper).toHaveCSS("padding-top", "36px");
  await page.getByRole("button", { name: "按 100% 显示" }).click();
  await expect(page.locator(".zoom-label")).toHaveText("100%");
  await page.getByRole("button", { name: "适应宽度", exact: true }).click();
  await page.reload();
  // On small screens, the editor returns to the writing tab after a reload.
  if (await page.getByRole("radio", { name: "预览", exact: true }).isVisible())
    await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(paper).toHaveCSS("font-size", "11px");
  await expect(paper).toHaveCSS("background-color", "rgb(255, 252, 245)");
  await expect(paper).toHaveCSS("--resume-color", "#3b82f6");
  await expect(sync).toBeChecked();
  await expect(paper.getByRole("img", { name: "证件照" })).toBeVisible();
  await trigger.click();
  for (const name of [/^A5/, /^米白$/, /^紧凑$/])
    await expect(menu.getByRole("menuitemradio", { name })).toBeChecked();
  const mobile = page.viewportSize()!.width < 850;
  await page.screenshot({
    path: `outputs/ui-review/preview-shortcuts-${mobile ? "mobile" : "desktop"}.png`,
  });
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(
    await page.locator(".preview-tools").evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return Array.from(element.children)
        .filter((child) => child.getClientRects().length > 0)
        .every((child) => {
          const box = child.getBoundingClientRect();
          // Touch targets can exceed the visible toolbar height; controls must
          // remain centered in the same row rather than wrap to another line.
          return (
            Math.abs((box.top + box.bottom - bounds.top - bounds.bottom) / 2) <=
            1
          );
        });
    }),
  ).toBe(true);
}

test("编辑与预览：分隔条可拖动、键盘调整并记住宽度", async ({ page }) => {
  await openEditor(page);
  const separator = page.getByRole("separator", {
    name: "调整编辑区和预览区宽度",
  });
  await expect(separator).toBeVisible();
  const initial = Number(await separator.getAttribute("aria-valuenow"));
  const bounds = await separator.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + 30);
  await page.mouse.down();
  await page.mouse.move(bounds!.x + bounds!.width / 2 + 80, bounds!.y + 30);
  await page.mouse.up();
  const dragged = Number(await separator.getAttribute("aria-valuenow"));
  expect(dragged).toBeGreaterThan(initial);

  await page.reload();
  await expect(separator).toHaveAttribute("aria-valuenow", String(dragged));
  await separator.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(separator).toHaveAttribute("aria-valuenow", String(dragged - 1));
});

test("编辑工作室：章节定位、专注写作、缩放与模板切换", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openEditor(page);
  await expectModeAtToolbarEnd(page, ".source-toolbar");
  await expectPreviewFooter(page);
  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
  await expect(page.getByRole("slider", { name: "正文大小" })).toBeVisible();
  await page.getByRole("button", { name: "关闭简历设置", exact: true }).click();
  const source = page.getByTestId("markdown-source");
  await source.fill(
    "# 林墨\n产品设计师\n\n## 工作经历\n负责产品体验设计。\n\n## 项目经验\n设计简历编辑器。\n",
  );
  await page
    .getByRole("navigation", { name: "简历章节导航" })
    .getByRole("button", { name: "项目经验" })
    .click();
  expect((await sourceSnapshot(source)).selected).toBe("## 项目经验");
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "可视化简历编辑区" }),
  ).toBeVisible();
  await expectModeAtToolbarEnd(page, ".rich-toolbar");
  await page.screenshot({
    path: "outputs/ui-review/editor-toolbar-visual-desktop.png",
  });
  await page
    .getByRole("button", { name: "插入图片", exact: true })
    .scrollIntoViewIfNeeded();
  await expectModeAtToolbarEnd(page, ".rich-toolbar");
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect(source).toHaveMarkdown(/设计简历编辑器/);
  await expectModeAtToolbarEnd(page, ".source-toolbar");
  await page.getByRole("button", { name: "专注写作", exact: true }).click();
  await expect(page.locator(".preview-panel")).toBeHidden();
  await expect(source).toBeVisible();
  await page.getByRole("button", { name: "返回双栏", exact: true }).click();
  await expect(page.locator(".preview-panel")).toBeVisible();
  const before = await page.locator(".zoom-label").innerText();
  await page.getByRole("button", { name: "放大预览", exact: true }).click();
  await expect(page.locator(".zoom-label")).not.toHaveText(before);
  await page.getByRole("button", { name: "适应宽度", exact: true }).click();
  await expect(page.locator(".zoom-label")).toHaveText(before);
  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
  await page.getByRole("radio", { name: "模板", exact: true }).click();
  await page.getByRole("button", { name: "留白 · 极简", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toHaveClass(/theme-minimal/);
  await page.getByRole("button", { name: "关闭简历设置", exact: true }).click();
  await exercisePreviewShortcuts(page);
  await page.screenshot({
    path: "outputs/ui-review/editor-workspace-desktop.png",
  });
  await page.reload();
  await expect(source).toHaveMarkdown(/设计简历编辑器/);
  await expect(page.getByTestId("resume-paper")).toHaveClass(/theme-minimal/);
});

test.describe("手机触控", () => {
  test.use({ isMobile: true, hasTouch: true });

  test("手机编辑：内容、预览与排版独立切换", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openEditor(page);
    await expect(
      page.getByRole("separator", { name: "调整编辑区和预览区宽度" }),
    ).toBeHidden();
    await expectModeAtToolbarEnd(page, ".source-toolbar");
    await page.getByRole("radio", { name: "可视化", exact: true }).click();
    await expect(
      page.getByRole("textbox", { name: "可视化简历编辑区" }),
    ).toBeVisible();
    await expectModeAtToolbarEnd(page, ".rich-toolbar");
    await page.screenshot({
      path: "outputs/ui-review/editor-toolbar-visual-mobile.png",
    });
    await page.getByRole("radio", { name: "Markdown", exact: true }).click();
    await expectModeAtToolbarEnd(page, ".source-toolbar");
    await page.screenshot({
      path: "outputs/ui-review/editor-toolbar-source-mobile.png",
    });
    await page.getByRole("radio", { name: "预览", exact: true }).click();
    await expectPreviewFooter(page);
    await expect(page.getByTestId("resume-paper")).toBeVisible();
    await expect(page.getByTestId("markdown-source")).toBeHidden();
    await exercisePreviewShortcuts(page);
    await page.getByRole("button", { name: "预览快捷设置" }).click();
    await page.getByRole("menuitem", { name: "更多排版设置" }).click();
    await expect(page.getByRole("dialog", { name: "简历设置" })).toBeVisible();
    await page.getByRole("button", { name: "关闭简历设置" }).click();
    await page.screenshot({
      path: "outputs/ui-review/editor-workspace-mobile.png",
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
});
