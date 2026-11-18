import { expect, test } from "@playwright/test";
import { localLibrary } from "./helpers/local-library";
import { createResume } from "@/features/resume/model/model";

test("V2 切换到可视化后可直接输入，切回源码并刷新仍保留修改", async ({
  page,
}) => {
  const resume = createResume(
    "编辑器 V2",
    "# 林墨\n\n## 工作经历\n" + "负责产品体验设计。\n\n".repeat(55),
  );
  await page.addInitScript((value) => {
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({ version: 1, history: {}, resumes: [value] }),
    );
  }, resume);
  await page.goto("/editor-v2/" + resume.id);

  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(
    page.locator('[data-tiptap-template="simple"] .tiptap-toolbar'),
  ).toBeVisible();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await expect(rich).toBeVisible();
  await expect(rich).toHaveClass(/simple-editor/);
  // 不再点击正文，覆盖用户在切换模式后立即输入的操作。
  await expect(rich).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await expect(rich).toBeFocused();
  await page.keyboard.press("ControlOrMeta+End");
  // 长文末尾应当能实际滚进编辑面板，工具栏只在自身宽度内横向滚动。
  const last = rich.locator("p").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  const toolbar = page.getByRole("toolbar", { name: "可视化格式工具栏" });
  expect(await toolbar.evaluate(el => el.scrollWidth > el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBe(true);
  await page.keyboard.insertText("V2 保留原有编辑能力。");
  for (const _ of "V2 保留原有编辑能力。") await page.keyboard.press("Shift+ArrowLeft");
  // 模板按钮必须修改同一个正文实例，切换源码后应看到对应标记。
  await page
    .getByRole("toolbar")
    .getByRole("button", { name: "加粗", exact: true })
    .click();
  await expect(rich.locator("strong")).toHaveText("V2 保留原有编辑能力。");
  await expect(rich).toContainText("V2 保留原有编辑能力。");

  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect(
    page.locator(".source-toolbar.editor-toolbar-simple"),
  ).toBeVisible();
  await expect(page.getByTestId("markdown-source")).toContainText(
    "**V2 保留原有编辑能力。**",
  );
  await expect
    .poll(
      async () =>
        (await localLibrary(page)).resumes.find((r) => r.id === resume.id)
          ?.markdown,
    )
    .toContain("**V2 保留原有编辑能力。**");
  await page.reload();
  await expect(page.getByTestId("markdown-source")).toContainText(
    "**V2 保留原有编辑能力。**",
  );
});
