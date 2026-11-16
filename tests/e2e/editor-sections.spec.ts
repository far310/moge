import { test, expect, type Page, type Locator } from "@playwright/test";
import { defaultAppearance } from "../../lib/model";

const header = "# 林墨\n产品设计师\n\n";
const work = "## 工作经历\n### 公司 A\n- 负责体验设计\n\n";
const project = "## 项目经验\n### 项目 A\n- 提升完成率 **30%**\n\n";
const skills = "## 专业技能\nTypeScript / React\n\n";
const original = header + work + project + skills;

async function openEditor(page: Page, markdown = original) {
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
              id: "section-review",
              title: "章节功能验收",
              appearance,
              markdown,
              plugins: [],
              createdAt: now,
              updatedAt: now,
            },
          ],
        }),
      );
    },
    { appearance: defaultAppearance, markdown },
  );
  await page.goto("/editor/section-review");
  await expect(page.getByTestId("markdown-source")).toBeVisible({
    timeout: 30000,
  });
}

const navigation = (page: Page) =>
  page.getByRole("navigation", { name: "简历章节导航" });
const chapter = (page: Page, title: string) =>
  navigation(page).getByRole("button", { name: title, exact: true });

async function expectSingleRow(page: Page) {
  const nav = navigation(page);
  const bounds = await nav.boundingBox();
  const list = await nav.locator(".editor-outline-list").boundingBox();
  const actions = await nav.locator(".editor-outline-actions").boundingBox();
  expect(bounds!.height).toBeLessThanOrEqual(58);
  expect(
    Math.abs(list!.y + list!.height / 2 - actions!.y - actions!.height / 2),
  ).toBeLessThanOrEqual(1);
}

async function startDrag(page: Page, from: Locator, to: Locator) {
  const grip = await from.locator(".editor-section-grip").boundingBox();
  const target = await to.boundingBox();
  expect(grip).not.toBeNull();
  expect(target).not.toBeNull();
  await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    target!.x + target!.width / 2,
    target!.y + target!.height / 2,
    { steps: 10 },
  );
  await expect(page.locator(".editor-section-drag-preview")).toBeVisible();
}

test("章节高亮跟随光标，常用和自定义章节可添加、撤销并保存", async ({
  page,
}) => {
  await openEditor(page);
  await expectSingleRow(page);
  const source = page.getByTestId("markdown-source");
  await chapter(page, "项目经验").click();
  await expect(chapter(page, "项目经验")).toHaveAttribute(
    "aria-current",
    "location",
  );
  expect(
    await source.evaluate((el: HTMLTextAreaElement) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    ),
  ).toBe("## 项目经验");
  for (let line = 0; line < 15; line++) await source.press("ArrowDown");
  await expect(chapter(page, "专业技能")).toHaveAttribute(
    "aria-current",
    "location",
  );
  await chapter(page, "工作经历").click();
  await navigation(page)
    .getByRole("button", { name: "添加章节", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "添加章节", exact: true });
  await expect(
    dialog.getByRole("textbox", { name: "自定义章节标题" }),
  ).not.toHaveAttribute("required");
  await expect(dialog.locator("label")).toHaveText("自定义章节标题");
  await expect(dialog).toContainText("工作经历");
  await dialog.getByRole("button", { name: "教育背景", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(source).toHaveValue(
    header + work + "## 教育背景\n\n\n" + project + skills,
  );
  await expect(source).toBeFocused();
  await expect(chapter(page, "教育背景")).toHaveAttribute(
    "aria-current",
    "location",
  );
  await source.pressSequentially("上海大学");
  await expect(page.getByTestId("resume-paper")).toContainText("上海大学");
  await page.getByRole("button", { name: "撤销源码修改", exact: true }).click();
  // Typing generates its own undo steps. Restore through the keyboard, then
  // verify the addition is one complete action with a second independent add.
  await source.fill(original);
  await chapter(page, "项目经验").click();
  await navigation(page)
    .getByRole("button", { name: "添加章节", exact: true })
    .click();
  await dialog
    .getByRole("textbox", { name: "自定义章节标题" })
    .fill("开源贡献");
  await dialog
    .getByRole("button", { name: "添加并开始写", exact: true })
    .click();
  const added = header + work + project + "## 开源贡献\n\n\n" + skills;
  await expect(source).toHaveValue(added);
  await page.getByRole("button", { name: "撤销源码修改", exact: true }).click();
  await expect(source).toHaveValue(original);
  await page.getByRole("button", { name: "重做源码修改", exact: true }).click();
  await expect(source).toHaveValue(added);
  await page.reload();
  await expect(source).toBeVisible({ timeout: 30000 });
  await expect(source).toHaveValue(added);
  await page.screenshot({
    path: "outputs/ui-review/editor-sections-desktop.png",
  });
});

test("章节标签过滤特殊符号且最多四字，完整标题仍用于定位和正文", async ({
  page,
}) => {
  const title = "★ 工作 / 项目经历（精选）🚀";
  const markdown = header + "## " + title + "\n章节正文\n\n" + skills;
  await openEditor(page, markdown);
  await expectSingleRow(page);
  const tag = chapter(page, title);
  await expect(tag.locator(".editor-section-title")).toHaveText("工作项目");
  await expect(tag).toHaveAttribute("title", title);
  await tag.click();
  await expect(tag).toHaveAttribute("aria-current", "location");
  const source = page.getByTestId("markdown-source");
  await expect(source).toHaveValue(markdown);
  expect(
    await source.evaluate((el: HTMLTextAreaElement) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    ),
  ).toBe("## " + title);
  await expect(
    page.getByTestId("resume-paper").locator("h2").first(),
  ).toHaveText(title);
});

test("拖拽移动整章、落点反馈、取消与键盘排序可用", async ({ page }) => {
  await openEditor(page);
  const source = page.getByTestId("markdown-source");
  await startDrag(page, chapter(page, "专业技能"), chapter(page, "工作经历"));
  await expect(chapter(page, "工作经历")).toHaveAttribute(
    "data-drop-position",
    "before",
  );
  await page.screenshot({ path: "outputs/ui-review/editor-sections-drag.png" });
  await page.mouse.up();
  await expect(source).toHaveValue(header + skills + work + project);
  await expect(chapter(page, "专业技能")).toHaveAttribute(
    "aria-current",
    "location",
  );
  await expect(chapter(page, "专业技能")).toBeFocused();
  await chapter(page, "项目经验").click();
  await expect(chapter(page, "项目经验")).toHaveAttribute(
    "aria-current",
    "location",
  );
  await expect(page.getByTestId("resume-paper").locator("h2")).toHaveText([
    "专业技能",
    "工作经历",
    "项目经验",
  ]);
  await page.getByRole("button", { name: "撤销源码修改", exact: true }).click();
  await expect(source).toHaveValue(original);
  await startDrag(page, chapter(page, "工作经历"), chapter(page, "专业技能"));
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(source).toHaveValue(original);
  await expect(page.locator(".editor-section-drag-preview")).toHaveCount(0);
  await chapter(page, "工作经历").focus();
  await chapter(page, "工作经历").press("Alt+ArrowRight");
  await expect(source).toHaveValue(header + project + work + skills);
  await expect(chapter(page, "工作经历")).toBeFocused();
  await navigation(page).getByRole("button", { name: "下移当前章节" }).click();
  await expect(source).toHaveValue(header + project + skills + work);
  await expect(
    navigation(page).getByRole("button", { name: "下移当前章节" }),
  ).toBeDisabled();
  await chapter(page, "林墨").click();
  await expect(
    navigation(page).getByRole("button", { name: "下移当前章节" }),
  ).toBeDisabled();
  await page.reload();
  await expect(source).toBeVisible({ timeout: 30000 });
  await expect(source).toHaveValue(header + project + skills + work);
});

test("可视化模式同步章节高亮、排序与新增，原生撤销保留内容", async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await expect(rich).toBeVisible();
  await chapter(page, "项目经验").click();
  await expect(chapter(page, "项目经验")).toHaveAttribute(
    "aria-current",
    "location",
  );
  expect(await page.evaluate(() => getSelection()?.toString())).toBe(
    "项目经验",
  );
  await startDrag(page, chapter(page, "专业技能"), chapter(page, "工作经历"));
  await page.mouse.up();
  await expect(rich.locator("h2")).toHaveText([
    "专业技能",
    "工作经历",
    "项目经验",
  ]);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(rich.locator("h2")).toHaveText([
    "工作经历",
    "项目经验",
    "专业技能",
  ]);
  await chapter(page, "工作经历").click();
  await navigation(page)
    .getByRole("button", { name: "添加章节", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "添加章节", exact: true })
    .getByRole("button", { name: "荣誉奖项", exact: true })
    .click();
  await expect(rich.locator("h2")).toHaveText([
    "工作经历",
    "荣誉奖项",
    "项目经验",
    "专业技能",
  ]);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(rich.locator("h2")).toHaveText([
    "工作经历",
    "项目经验",
    "专业技能",
  ]);
  await expect(rich).toContainText("提升完成率");
  await expect(rich).toContainText("TypeScript / React");
  await chapter(page, "工作经历").click();
  await navigation(page)
    .getByRole("button", { name: "添加章节", exact: true })
    .click();
  const addDialog = page.getByRole("dialog", { name: "添加章节", exact: true });
  await addDialog
    .getByRole("textbox", { name: "自定义章节标题" })
    .fill("开源贡献");
  await addDialog
    .getByRole("button", { name: "添加并开始写", exact: true })
    .click();
  await expect(rich).toBeFocused();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe("");
  await page.keyboard.insertText("维护开源项目");
  await expect(rich.locator("h2")).toHaveText([
    "工作经历",
    "开源贡献",
    "项目经验",
    "专业技能",
  ]);
  await expect(
    rich.locator("p").filter({ hasText: "维护开源项目" }),
  ).toHaveCount(1);
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect(page.getByTestId("markdown-source")).toHaveValue(
    /## 开源贡献\n\n维护开源项目/,
  );
});

test("章节较多时拖到边缘会自动滚动，空文档也可添加章节", async ({ page }) => {
  await openEditor(page, "");
  await expect(navigation(page)).toContainText("从添加第一个章节开始");
  await navigation(page)
    .getByRole("button", { name: "添加章节", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "添加章节", exact: true })
    .getByRole("button", { name: "工作经历", exact: true })
    .click();
  await expect(chapter(page, "工作经历")).toHaveAttribute(
    "aria-current",
    "location",
  );
  const chapters = Array.from(
    { length: 10 },
    (_, index) => "## 章节 " + (index + 1) + "\n正文 " + (index + 1) + "\n\n",
  );
  const source = page.getByTestId("markdown-source");
  await source.fill(header + chapters.join(""));
  const last = chapter(page, "章节 10");
  await last.scrollIntoViewIfNeeded();
  const list = navigation(page).locator(".editor-outline-list");
  const bounds = await list.boundingBox();
  const grip = await last.locator(".editor-section-grip").boundingBox();
  expect(await list.evaluate((element) => element.scrollLeft)).toBeGreaterThan(
    0,
  );
  await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds!.x + 5, grip!.y + grip!.height / 2, {
    steps: 8,
  });
  await expect
    .poll(() => list.evaluate((element) => element.scrollLeft))
    .toBe(0);
  await page.mouse.up();
  await expect(source).toHaveValue(
    header + chapters[9] + chapters.slice(0, 9).join(""),
  );
});

test.describe("手机触摸章节排序", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  test("可用触摸把手排序，新增入口和高亮可见，页面不溢出", async ({ page }) => {
    await openEditor(page, header + work + project);
    await expectSingleRow(page);
    await chapter(page, "项目经验").scrollIntoViewIfNeeded();
    const grip = await chapter(page, "项目经验")
      .locator(".editor-section-grip")
      .boundingBox();
    const target = await chapter(page, "工作经历").boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const point = {
      x: grip!.x + grip!.width / 2,
      y: grip!.y + grip!.height / 2,
    };
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [point],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: target!.x + target!.width / 2, y: point.y }],
    });
    await expect(page.locator(".editor-section-drag-preview")).toBeVisible();
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.getByTestId("markdown-source")).toHaveValue(
      header + project + work,
    );
    await expect(chapter(page, "项目经验")).toHaveAttribute(
      "aria-current",
      "location",
    );
    await navigation(page)
      .getByRole("button", { name: "添加章节", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "添加章节", exact: true })
      .getByRole("button", { name: "专业技能", exact: true })
      .click();
    await expect(chapter(page, "专业技能")).toHaveAttribute(
      "aria-current",
      "location",
    );
    await expectSingleRow(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "outputs/ui-review/editor-sections-mobile.png",
    });
    await cdp.detach();
  });
});
