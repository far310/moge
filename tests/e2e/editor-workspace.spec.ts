import { expect, sourceSnapshot } from "./helpers/markdown-source";
import { test, type Locator } from "@playwright/test";
import { createResume } from "@/features/resume/model/model";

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

/** 载入独立的本地简历，覆盖两代编辑器的真实路由。 */
async function openEditor(
  page: import("@playwright/test").Page,
  route: "editor" | "editor-v2" = "editor",
) {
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
  await page.goto(`/${route}/${resume.id}`);
  await expect(page.getByTestId("markdown-source")).toBeVisible({
    timeout: 20000,
  });
}

/** 普通简历入口使用真实指针验证页眉换栏、正文跨栏和存储后的版式。 */
for (const route of ["editor", "editor-v2"] as const) {
  test(`${route} 页眉姓名和职位可拖放到左右栏，正文可以跨栏`, async ({ page }) => {
    const resume = createResume(
      "拖放验收",
      "# 林墨\n\n全栈工程师\n\n## 工作经历\n\n**负责工程交付。**\n",
    );
    await page.addInitScript((document) => {
      if (!localStorage.getItem("moge.library.v1")) {
        localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [document] }));
      }
    }, resume);
    await page.goto(`/${route}/${resume.id}`);
    const visual = page.getByRole("radio", { name: "可视化", exact: true });
    const paper = page.getByTestId("resume-paper");
    const left = paper.locator('[data-paper-drop="row"][data-drop-side="left"]');
    const right = paper.locator('[data-paper-drop="row"][data-drop-side="right"]');
    const name = paper.getByRole("heading", { name: "林墨", level: 1 });
    const job = paper.getByText("全栈工程师", { exact: true });

    // V1 从源码模式写回，V2 从可视化模式写回。两个入口都可从无栏位的页眉开始。
    if (route === "editor-v2") await visual.click();
    await expect(name).toBeVisible();
    await drag(name, paper, 0.025, 0.14, paper.locator('[data-drop-side="left"][data-drop-highlight="column"]'));
    await expect(left.getByRole("heading", { name: "林墨", level: 1 })).toBeVisible();
    // 同一行横向拖动职位，落点仍在通栏时应按纸张左右半边接收。
    await drag(job, job, 0.93, 0.5, right.locator('xpath=self::*[@data-drop-highlight="column"]'));
    await expect(right.getByText("全栈工程师", { exact: true })).toBeVisible();

    if (route === "editor") await visual.click();
    const editor = page.getByLabel("可视化简历编辑区");
    const editorLeft = editor.locator('[data-layout="left"]');
    const editorRight = editor.locator('[data-layout="right"]');
    const handle = page.getByRole("button", { name: "块操作", exact: true });
    const paragraph = editor.getByText("负责工程交付。", { exact: true });
    await paragraph.hover();
    await drag(handle, editorRight, 0.5, 0.08, page.locator('[data-editor-layout-drop="right"]'));
    await expect(editorRight.locator("strong")).toHaveText("负责工程交付。");
    await paragraph.hover();
    await drag(handle, editorLeft, 0.5, 0.08, page.locator('[data-editor-layout-drop="left"]'));
    await expect(left.locator("strong")).toHaveText("负责工程交付。");

    await expect(page.locator(".editor-header").getByRole("status")).toHaveText("已保存");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(left.getByRole("heading", { name: "林墨", level: 1 })).toBeVisible();
    await expect(left.locator("strong")).toHaveText("负责工程交付。");
    await expect(right.getByText("全栈工程师", { exact: true })).toBeVisible();

    /** 使用屏幕上的真实坐标拖动，确认高亮后松手。 */
    async function drag(source: Locator, target: Locator, x: number, y: number, highlight: Locator) {
      await expect(source).toBeVisible();
      const from = await source.boundingBox();
      const to = await target.boundingBox();
      if (!from || !to) throw new Error("拖动来源或落点未显示");
      await page.mouse.move(from.x + Math.min(12, from.width / 2), from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width * x, to.y + to.height * y, { steps: 12 });
      await expect(highlight).toBeVisible({ timeout: 4000 });
      await page.mouse.up();
    }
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

  // 左右交换后方向键仍沿物理方向移动，读数与 Home / End 仍以编辑区为准。
  await separator.dblclick();
  await expect(separator).toHaveAttribute("aria-valuenow", String(101 - dragged));
  // 刷新恢复双击交换后的布局，键盘可从分隔条换回原位。
  await page.reload();
  await expect(separator).toHaveAttribute("aria-valuenow", String(101 - dragged));
  await separator.press("ArrowLeft");
  await expect(separator).toHaveAttribute("aria-valuenow", String(102 - dragged));
  await separator.press("Home");
  await expect(separator).toHaveAttribute("aria-valuenow", "30");
  await separator.press("End");
  await expect(separator).toHaveAttribute("aria-valuenow", "70");
  await separator.press("Alt+Enter");
  await expect(separator).toHaveAttribute("aria-valuenow", "30");
});

test("预览拖到边缘会收进图标栏，展开恢复拖动前的比例", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openEditor(page);
  const body = page.locator(".editor-body");
  const editor = page.locator(".content-editor");
  const preview = page.locator(".preview-panel");
  const separator = page.getByRole("separator", { name: "调整编辑区和预览区宽度" });
  const expand = page.getByRole("button", { name: "展开预览" });
  await separator.press("Shift+ArrowRight");
  const original = (await editor.boundingBox())!.width;
  const region = (await body.boundingBox())!;
  const handle = (await separator.boundingBox())!;
  const y = handle.y + 90;
  await page.mouse.move(handle.x + handle.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(region.x + region.width - 180, y, { steps: 8 });
  // 验证拖过原有下限时预览仍继续变窄，松手后才吸附。
  await expect.poll(async () => Math.round((await preview.boundingBox())!.width), {
    timeout: 3000,
  }).toBe(180);
  // 记录实际发生的轨道动画，确保折叠不是一次跳变。
  await body.evaluate((element) => {
    element.addEventListener("transitionrun", (event) => {
      if (event instanceof TransitionEvent && event.target === element &&
          event.propertyName === "grid-template-columns") {
        element.dataset.testRailTransition = "running";
      }
    });
  });
  await page.mouse.up();
  await expect(expand).toBeVisible();
  await expect(body).toHaveAttribute("data-test-rail-transition", "running");
  await expect.poll(async () => Math.round((await preview.boundingBox())!.width)).toBe(48);
  await expect(page.getByTestId("resume-paper")).toBeHidden();

  // 顶部保留原角色和文案；右侧机器人的图案向内镜像，双眼仍随鼠标向左偏移。
  const note = preview.locator(".editor-pane-rail-note");
  const mascot = preview.locator(".editor-pane-rail-bot");
  const eyes = mascot.locator(".editor-pane-rail-eyes");
  await expect(note.locator('img[src="/brand/mark.svg"]')).toBeVisible();
  await expect(note).toHaveText("我被收起来啦");
  await expect(mascot).toBeVisible();
  const buttonBox = (await expand.boundingBox())!;
  const noteBox = (await note.boundingBox())!;
  const mascotBox = (await mascot.boundingBox())!;
  const paneBox = (await preview.boundingBox())!;
  expect(noteBox.y).toBeGreaterThanOrEqual(buttonBox.y + buttonBox.height);
  // 机器人离窄栏底边留出 20 像素，不改变顶部提示的位置。
  expect(paneBox.y + paneBox.height - mascotBox.y - mascotBox.height).toBeCloseTo(20, 0);
  const capsules = eyes.locator("rect");
  expect((await capsules.first().boundingBox())!.x).toBeGreaterThan((await capsules.last().boundingBox())!.x);
  await page.mouse.move(region.x + 100, mascotBox.y + 25);
  await expect.poll(() => eyes.evaluate(
    (element) => new DOMMatrix(getComputedStyle(element).transform).m41,
  )).toBeLessThan(-10);

  await expand.click();
  await expect(separator).toBeFocused();
  await expect.poll(async () => Math.round((await editor.boundingBox())!.width))
    .toBe(Math.round(original));
  await expect(page.getByTestId("resume-paper")).toBeVisible();
});

test("V2 左侧预览也能折叠和拉开，切到手机布局仍可预览", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openEditor(page, "editor-v2");
  const body = page.locator(".editor-body");
  const preview = page.locator(".preview-panel");
  const separator = page.getByRole("separator", { name: "调整编辑区和预览区宽度" });
  // 从分隔条交换位置，再验证位于左侧的预览能正常折叠。
  await separator.dblclick();
  await expect(body).toHaveClass(/\bis-reversed\b/);
  const region = (await body.boundingBox())!;
  const handle = (await separator.boundingBox())!;
  const y = handle.y + 90;
  await page.mouse.move(handle.x + handle.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(region.x + 160, y);
  await page.mouse.up();
  await expect(separator).toHaveAttribute("aria-valuetext", "预览已收起，按 Enter 展开");
  await expect(body).toHaveCSS("transition-property", "none");
  await expect.poll(async () => Math.round((await preview.boundingBox())!.width)).toBe(48);

  // 换到左边后，图案与右侧相反；减少动态效果时双眼维持原位。
  const mascot = preview.locator(".editor-pane-rail-bot");
  const eyes = mascot.locator(".editor-pane-rail-eyes");
  await expect(mascot).toBeVisible();
  const capsules = eyes.locator("rect");
  expect((await capsules.first().boundingBox())!.x).toBeLessThan((await capsules.last().boundingBox())!.x);
  await page.mouse.move(region.x + 400, y);
  await expect(eyes).toHaveCSS("transform", "none");

  // 用同一根分隔条从图标栏拉开预览，松手后恢复可读的双栏。
  await page.mouse.move(region.x + 48, y);
  await page.mouse.down();
  await page.mouse.move(region.x + 500, y);
  await page.mouse.up();
  await expect.poll(async () => Math.round((await preview.boundingBox())!.width)).toBe(500);
  await expect(page.getByTestId("resume-paper")).toBeVisible();

  await separator.press("Enter");
  await expect(page.getByRole("button", { name: "展开预览" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toBeVisible();
  await expect(mascot).toBeHidden();
  await expect(page.getByRole("button", { name: "展开预览" })).toBeHidden();
  await expect(separator).toBeHidden();
});

// 验证新支持的编辑区折叠，展开后复用原来的编辑实例和宽度。
test("拖向左侧可收起编辑区并保留正文", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openEditor(page);
  const separator = page.getByRole("separator", { name: "调整编辑区和预览区宽度" });
  const editor = page.locator(".content-editor");
  const source = page.getByTestId("markdown-source");
  const original = (await editor.boundingBox())!.width;
  const region = (await page.locator(".editor-body").boundingBox())!;
  const handle = (await separator.boundingBox())!;
  const y = handle.y + 90;
  await page.mouse.move(handle.x + handle.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(region.x + 170, y);
  await expect.poll(async () => Math.round((await editor.boundingBox())!.width)).toBe(170);
  await page.mouse.up();

  const expand = page.getByRole("button", { name: "展开编辑区" });
  await expect(expand).toBeVisible();
  await expect(separator).toHaveAttribute("aria-valuetext", "编辑区已收起，按 Enter 展开");
  await expect.poll(async () => Math.round((await editor.boundingBox())!.width)).toBe(48);
  await expect(source).toBeHidden();
  await expect(page.getByTestId("resume-paper")).toBeVisible();
  await expand.click();
  await expect(separator).toBeFocused();
  await expect.poll(async () => (await editor.boundingBox())!.width).toBe(original);
  await expect(source).toHaveMarkdown(/负责产品体验设计/);
});

// 验证实际分栏在拖动时跟手，只有松手才吸附，并遵守减少动态效果设置。
for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`编辑分栏跟随指针并吸附到中线（${reducedMotion}）`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await openEditor(page);
    const body = page.locator(".editor-body");
    const separator = page.getByRole("separator", { name: "调整编辑区和预览区宽度" });
    const bounds = (await body.boundingBox())!;
    const center = bounds.x + bounds.width / 2;
    const y = bounds.y + 30;
    await page.mouse.move(center, y);
    await page.mouse.down();
    await page.mouse.move(center + 80, y);
    await page.mouse.move(center + 12, y);
    await expect.poll(async () => {
      const handle = (await separator.boundingBox())!;
      return Math.round(handle.x + handle.width / 2 - center);
    }).toBe(12);
    await expect(body).not.toHaveCSS("transition-property", "grid-template-columns");

    // 记录浏览器是否真的插值，避免只验证 CSS 声明而漏掉立即跳转。
    await body.evaluate((element) => {
      element.addEventListener("transitionrun", (event) => {
        if (
          event instanceof TransitionEvent &&
          event.target === element &&
          event.propertyName === "grid-template-columns"
        ) {
          element.dataset.testSplitTransition = "running";
        }
      });
    });
    await page.mouse.up();
    await expect(separator).toHaveAttribute("aria-valuenow", "50");
    if (reducedMotion === "reduce") {
      await expect(body).toHaveCSS("transition-property", "none");
    } else {
      await expect(body).toHaveCSS("transition-property", "grid-template-columns");
    }
    await expect.poll(async () => {
      const handle = (await separator.boundingBox())!;
      return Math.round(handle.x + handle.width / 2 - center);
    }).toBe(0);
    if (reducedMotion === "reduce") {
      expect(await body.getAttribute("data-test-split-transition")).toBeNull();
    } else {
      await expect(body).toHaveAttribute("data-test-split-transition", "running");
    }
    expect(await page.evaluate(() => localStorage.getItem("moge-editor-split"))).toBe("50");
  });
}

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
  // 专注写作与拖动收起共用预览图标栏和分隔条。
  const separator = page.getByRole("separator", { name: "调整编辑区和预览区宽度" });
  await expect(separator).toBeFocused();
  await expect(separator).toHaveAttribute("aria-valuetext", "预览已收起，按 Enter 展开");
  await expect(page.getByTestId("resume-paper")).toBeHidden();
  await expect(source).toBeVisible();
  await page.getByRole("button", { name: "展开预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toBeVisible();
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
