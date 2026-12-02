import { expect, test, type Locator, type Page } from "@playwright/test";
import type { TiptapEditorHTMLElement } from "@tiptap/core";
import { localLibrary } from "./helpers/local-library";
import { selectSource, sourceSnapshot, sourceValue } from "./helpers/markdown-source";
import { formatSkillProgress } from "@/features/resume/markdown/skill-progress";
import { createResume } from "@/features/resume/model/model";

/** 验证移动、尺寸调整与保存，以及关闭时恢复默认排版。 */
test("V2 预览的自由布局可拖动和恢复整章", async ({ page }) => {
  const markdown = "# 林墨\n\n::: columns\n::: column-left\n## 工作经历\n\n负责产品交付。\n::: column-right\n## 专业技能\n\n界面设计。\n::: end-columns\n\n## 教育经历\n\n设计专业。";
  const resume = createResume("自由布局验收", markdown);
  await page.addInitScript((value) => {
    if (localStorage.getItem("moge.library.v1")) return;
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  const toggle = page.getByText("自由布局", { exact: true });
  const paper = page.getByTestId("resume-paper");
  const placed = paper.locator("[data-section-position]");
  await toggle.click();
  const handle = paper.getByRole("button", { name: "自由移动工作经历" });
  const original = paper.getByText("负责产品交付。", { exact: true });
  await expect(handle).toBeVisible();
  const from = (await handle.boundingBox())!;
  const before = (await original.boundingBox())!;
  const bounds = (await paper.boundingBox())!;
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  const dx = bounds.width * 0.37;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + 100, { steps: 8 });
  // 拖动预览与松手后的短章节都应该比原来的栏宽窄。
  const dragging = paper.locator("[data-section-dragging]");
  await expect(dragging).toBeVisible();
  expect((await dragging.boundingBox())!.width).toBeLessThan(before.width / 2);
  const movingGrip = (await handle.boundingBox())!;
  expect(movingGrip.x + movingGrip.width / 2).toBeCloseTo(x + dx, 0);
  await page.mouse.up();
  await expect(placed).toHaveCount(1);
  await expect(placed).toContainText("负责产品交付。");
  await expect(placed).toHaveCSS("padding", "6px");
  const moved = (await original.boundingBox())!;
  const placedGrip = (await handle.boundingBox())!;
  expect(placedGrip.x + placedGrip.width / 2).toBeCloseTo(x + dx, 0);
  // 拖动距离以框为准，正文还会向内缩进 6 个未缩放像素。
  const zoom = bounds.width / await paper.evaluate((node) => (node as HTMLElement).offsetWidth);
  expect(moved.y - before.y).toBeCloseTo(100 + 6 * zoom, 0);
  expect(moved.width).toBeLessThan(before.width / 2);

  // 加长已放置的正文时，章节应当变宽并在纸面剩余的空间内换行。
  const longText = "负责跨团队产品交付与项目协调，组织不同部门按时完成需求分析、实现和验收。".repeat(3);
  await selectSource(page.getByTestId("markdown-source"), "负责产品交付。");
  await page.keyboard.insertText(longText);
  const expanded = placed.getByText(longText, { exact: true });
  await expect(expanded).toBeVisible();
  const wrapped = (await expanded.boundingBox())!;
  expect(wrapped.width).toBeGreaterThan(moved.width);
  expect(wrapped.height).toBeGreaterThan(moved.height);
  expect(wrapped.x + wrapped.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);

  // 从下沿拉高选框，横向大小及当前落点应保持一致。
  const heightHandle = paper.getByRole("button", { name: "调整工作经历框高" });
  const originalFrame = (await placed.boundingBox())!;
  const grip = (await heightHandle.boundingBox())!;
  const gripX = grip.x + grip.width / 2;
  const gripY = grip.y + grip.height / 2;
  await page.mouse.move(gripX, gripY);
  await page.mouse.down();
  await page.mouse.move(gripX, gripY + 85, { steps: 5 });
  await expect(placed).toHaveAttribute("data-section-resizing", "");
  // 同一个玻璃框即时跟手，正文留到松手时统一重排。
  const glass = placed.locator(".resume-free-section-glass");
  await expect(placed).toHaveCSS("outline-style", "none");
  expect((await glass.boundingBox())!.height).toBeCloseTo(originalFrame.height + 85, 0);
  expect((await placed.boundingBox())!.height).toBeCloseTo(originalFrame.height, 0);
  await page.mouse.up();
  const tallerFrame = (await placed.boundingBox())!;
  expect(tallerFrame.height).toBeCloseTo(originalFrame.height + 85, 0);
  expect(tallerFrame.x).toBe(originalFrame.x);
  expect(tallerFrame.y).toBe(originalFrame.y);
  expect(tallerFrame.width).toBe(originalFrame.width);

  // 从右下角收窄并继续拉高，正文重排但左上角仍停在原处。
  const cornerHandle = paper.getByRole("button", { name: "调整工作经历宽高" });
  const corner = (await cornerHandle.boundingBox())!;
  const cornerX = corner.x + corner.width / 2;
  const cornerY = corner.y + corner.height / 2;
  await page.mouse.move(cornerX, cornerY);
  await page.mouse.down();
  await page.mouse.move(cornerX - 48, cornerY + 38, { steps: 5 });
  await page.mouse.up();
  const resizedFrame = (await placed.boundingBox())!;
  expect(resizedFrame.x).toBe(tallerFrame.x);
  expect(resizedFrame.y).toBe(tallerFrame.y);
  expect(resizedFrame.width).toBeCloseTo(tallerFrame.width - 48, 0);
  expect(resizedFrame.height).toBeCloseTo(tallerFrame.height + 38, 0);

  // 高度可单独设置并保存，未移动的章节仍留在原栏。
  const skillHeight = paper.getByRole("button", { name: "调整专业技能框高" });
  await skillHeight.press("Shift+ArrowDown");
  await expect(placed).toHaveCount(1);
  await expect.poll(async () => (await localLibrary(page)).resumes[0].appearance.sectionPositions).toMatchObject({
    '["工作经历",0]': { widthPx: expect.any(Number), height: expect.any(Number) },
    '["专业技能",0]': { height: expect.any(Number) },
  });
  await page.reload();
  await expect(expanded).toBeVisible();
  // 刷新后等预览恢复自动缩放再比较保存的尺寸。
  await expect.poll(async () => (await placed.boundingBox())?.width).toBeCloseTo(resizedFrame.width, 0);
  await expect.poll(async () => (await placed.boundingBox())?.height).toBeCloseTo(resizedFrame.height, 0);
  await toggle.click();
  await paper.getByRole("button", { name: "自由移动专业技能" }).press("ArrowDown");
  await expect(placed).toHaveCount(2);

  // 在关闭前确认坐标已保存，刷新时验证的是清除结果。
  await expect(page.getByRole("status").filter({ hasText: "已保存" })).toHaveCount(1);
  await toggle.click();
  await expect(handle).toHaveCount(0);
  await expect(placed).toHaveCount(0);
  const leftColumn = paper.locator('[data-column="left"]');
  await expect(leftColumn).toContainText(longText);
  await expect(page.getByRole("status").filter({ hasText: "已保存" })).toHaveCount(1);
  await page.reload();
  await expect(leftColumn).toContainText(longText);
  const saved = (await localLibrary(page)).resumes.find(({ id }) => id === resume.id);
  expect(saved).toMatchObject({
    markdown: markdown.replace("负责产品交付。", longText),
    appearance: { sectionPositions: {} },
  });

  // 触屏预览重新启用时从自动排版开始，仍可单独恢复一个章节。
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await toggle.click();
  await expect(handle).toBeVisible();
  await expect(placed).toHaveCount(0);
  await handle.press("Shift+ArrowDown");
  await expect(placed).toHaveCount(1);
  // 窄屏上可分别调整宽高，Home 恢复把手对应的自动尺寸并保留落点。
  await heightHandle.press("Shift+ArrowDown");
  await expect(placed).toHaveAttribute("style", /--resume-free-section-height:/);
  const widthHandle = paper.getByRole("button", { name: "调整工作经历框宽" });
  await widthHandle.press("Shift+ArrowLeft");
  await expect(placed).toHaveAttribute("style", /--resume-free-section-width:/);
  await cornerHandle.press("Home");
  await expect(placed).not.toHaveAttribute("style", /--resume-free-section-height:/);
  await expect(placed).not.toHaveAttribute("style", /--resume-free-section-width:/);
  await paper.getByRole("button", { name: "恢复工作经历自动排版" }).click();
  await expect(placed).toHaveCount(0);
  await expect(leftColumn).toContainText(longText);
});

/** 章节图标保留在正文，桌面可视化和手机源码都能写入同一种技能条。 */
test("V2 章节导航和技能进度条", async ({ page }) => {
  const resume = createResume("技能条验收", "# 林墨\n\n## icon:code 技能特长\n\n技能说明");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();

  const chapter = page.getByRole("navigation", { name: "简历章节导航" })
    .getByRole("button", { name: "技能特长", exact: true });
  await expect(chapter).toHaveText("技能特长");
  await chapter.click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await expect(rich.locator("h2").getByRole("img")).toBeVisible();
  const paper = page.getByTestId("resume-paper");
  const paragraph = rich.getByText("技能说明", { exact: true });
  await paragraph.click();
  await paragraph.evaluate((element) => getSelection()?.selectAllChildren(element));
  const visualToolbar = page.getByRole("toolbar", { name: "可视化格式工具栏" });
  await visualToolbar.getByRole("button", { name: "字号", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "16 px", exact: true }).click();
  await expect(paper.getByText("技能说明", { exact: true })).toHaveCSS("font-size", "16px");
  await paragraph.click();

  await page.getByRole("toolbar", { name: "可视化格式工具栏" })
    .getByRole("button", { name: "插入", exact: true }).click();
  await page.getByRole("menuitem", { name: "技能进度条", exact: true }).click();
  const block = rich.locator(".skill-progress-node");
  const name = block.locator("[data-resume-skill-label]");
  await name.dblclick({ position: { x: 7, y: 7 } });
  await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe("技能");
  await page.keyboard.insertText("英语");
  await expect(name).toHaveText("英语");
  const meter = paper.getByRole("meter", { name: "英语" });
  await expect(meter).toHaveAttribute("aria-valuetext", "熟练（75%）");

  // 普通名称跟随正文字重；从名称行仍可叫出与轨道中心对齐的六点和加号。
  await expect(name).toHaveCSS("font-weight", "400");
  await expect(paper.locator(".resume-skill-progress-label")).toHaveCSS("font-weight", "400");
  await name.hover();
  const handle = page.locator('.simple-block-handle[data-block-type="skillProgress"]');
  const sixDots = handle.getByRole("button", { name: "块操作" });
  const add = handle.getByRole("button", { name: "在此插入内容" });

  /** 比较轨道实际色条和两个按钮的中心，等待浮动定位完成。 */
  async function expectHandleAligned(skill: Locator) {
    await expect(sixDots).toBeVisible();
    await expect(add).toBeVisible();
    await expect.poll(async () => {
      const [rail, grip, plus] = await Promise.all([
        skill.locator(".skill-progress-slider-track .resume-skill-progress-fill").boundingBox(),
        sixDots.boundingBox(),
        add.boundingBox(),
      ]);
      if (!rail || !grip || !plus) return Infinity;
      const center = rail.y + rail.height / 2;
      return Math.max(Math.abs(grip.y + grip.height / 2 - center), Math.abs(plus.y + plus.height / 2 - center));
    }).toBeLessThan(1.5);
  }

  await expectHandleAligned(block);

  // 拖动实际轨道，并检查等级随百分比变化。
  const track = (await block.locator(".skill-progress-slider-track").boundingBox())!;
  await page.mouse.move(track.x + track.width * 0.75, track.y + track.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width * 0.4, track.y + track.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(meter).toHaveAttribute("aria-valuetext", /^熟悉（4[01]%）$/);
  await block.getByRole("slider", { name: "熟练度" }).press("End");
  await expect(meter).toHaveAttribute("aria-valuetext", "精通（100%）");

  // 直接将名称纵向拖过轨道，并从共享浮条设置局部文字格式。
  const pos = (await name.boundingBox())!;
  await page.mouse.move(pos.x + 8, pos.y + pos.height / 2);
  await page.mouse.down();
  await page.mouse.move(pos.x + 8, track.y - 8, { steps: 5 });
  await page.mouse.up();
  const card = paper.locator(".resume-skill-progress").filter({ has: page.getByRole("meter", { name: "英语" }) });
  await expect(card).toHaveAttribute("data-label-position", "above");
  // 拖动终点可以落在相邻块，回到技能名称上检查当前技能的手柄。
  await name.hover();
  await expectHandleAligned(block);
  const grip = block.getByRole("button", { name: "拖动技能名称" });
  await grip.press("Enter");
  await expect(card).toHaveAttribute("data-label-position", "below");
  await grip.press("Enter");
  await expect(card).toHaveAttribute("data-label-position", "above");
  await name.dblclick({ position: { x: 7, y: 7 } });
  const selection = page.getByRole("toolbar", { name: "选区操作工具栏" });
  await selection.getByRole("button", { name: "加粗" }).click();
  await selection.getByRole("button", { name: "局部字体" }).click();
  await page.getByRole("menuitemradio", { name: "衬线", exact: true }).click();
  await expect(card.locator("strong")).toHaveText("英语");
  await expect(card.locator("strong span")).toHaveCSS("font-family", /Georgia/);

  // 默认说明直接转成编辑选区；共享字号菜单也能格式化说明文字。
  await block.getByRole("button", { name: "精通", exact: true }).click();
  await page.keyboard.insertText("商务沟通");
  await expect(meter).toHaveAttribute("aria-valuetext", "商务沟通（100%）");
  const level = block.locator("[data-resume-skill-level]");
  await level.dblclick({ position: { x: 8, y: 7 } });
  await selection.getByRole("button", { name: "字号", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "20 px", exact: true }).click();
  await expect(card.locator('.resume-skill-progress-level span').first()).toHaveCSS("font-size", "20px");

  // 选中轨道只显示尺寸和颜色图标；预设立即更新纸面，精确尺寸可以继续编辑。
  await block.getByRole("slider", { name: "熟练度" }).press("End");
  await expect(sixDots).toBeVisible();
  const trackToolbar = page.getByRole("toolbar", { name: "进度条操作" });
  await trackToolbar.getByRole("button", { name: "条形尺寸", exact: true }).click();
  const sizes = page.getByRole("dialog", { name: "条形尺寸", exact: true });
  expect((await sizes.boundingBox())!.width).toBeLessThan(182);
  const widthPreset = sizes.getByRole("radiogroup", { name: "宽度", exact: true }).getByRole("radio", { name: "中", exact: true });
  const thicknessPreset = sizes.getByRole("radiogroup", { name: "粗细", exact: true }).getByRole("radio", { name: "大", exact: true });
  // 三档控件覆盖组件库的默认高度，并继续呈现所选档位。
  await expect(widthPreset).toHaveCSS("height", "24px");
  await widthPreset.click();
  await thicknessPreset.click();
  await expect(widthPreset).toBeChecked();
  await expect(thicknessPreset).toBeChecked();
  await expect(card).toHaveAttribute("style", /--skill-width: 75%/);
  await expect(meter).toHaveCSS("height", "10px");
  await sizes.getByRole("button", { name: "精确尺寸" }).click();
  await expect(sizes.getByRole("radiogroup")).toHaveCount(0);
  const width = sizes.getByRole("slider", { name: "宽度", exact: true });
  for (let step = 0; step < 10; step++) await width.press("ArrowLeft");
  const height = sizes.getByRole("slider", { name: "粗细", exact: true });
  await height.press("ArrowRight");
  await height.press("ArrowRight");
  await expect(card).toHaveAttribute("style", /--skill-width: 65%/);
  await expect(meter).toHaveCSS("height", "12px");
  await sizes.getByRole("button", { name: "返回预设" }).click();
  await expect(sizes.locator(".skill-progress-current-size")).toHaveText(["65%", "12px"]);
  await trackToolbar.getByRole("button", { name: "条形颜色", exact: true }).click();
  const colors = page.getByRole("dialog", { name: "条形颜色", exact: true });
  await colors.getByRole("option", { name: "绿色", exact: true }).click();
  await expect(meter.locator(".resume-skill-progress-fill")).toHaveCSS("background-color", "rgb(40, 113, 78)");
  // 取色器在同一浮层替换色板，返回时舍弃草稿，应用后恢复色板。
  await colors.getByRole("button", { name: "自定义颜色" }).click();
  const hue = colors.getByRole("slider", { name: "色相" });
  const green = colors.getByRole("option", { name: "绿色", exact: true });
  await expect(green).toHaveCount(0);
  await hue.press("Home");
  await colors.getByRole("button", { name: "返回条形颜色色板" }).click();
  await expect(green).toBeVisible();
  await expect(meter.locator(".resume-skill-progress-fill")).toHaveCSS("background-color", "rgb(40, 113, 78)");
  await colors.getByRole("button", { name: "自定义颜色" }).click();
  await hue.press("Home");
  await colors.getByRole("button", { name: "应用", exact: true }).click();
  await expect(green).toBeVisible();
  await expect(meter.locator(".resume-skill-progress-fill")).not.toHaveCSS("background-color", "rgb(40, 113, 78)");
  await colors.getByRole("button", { name: "跟随主题" }).click();
  await expect(card).not.toHaveAttribute("style", /--skill-fill-color/);
  await colors.getByRole("option", { name: "绿色", exact: true }).click();
  await page.keyboard.press("Escape");

  // 通过带技能条的纸面触发实际 PDF 下载。
  await page.getByRole("button", { name: "导出简历" }).click();
  const exportDialog = page.getByRole("dialog", { name: "准备好，出发。" });
  await exportDialog.getByRole("radio", { name: /PDF 文档/ }).click();
  const pdf = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "导出并下载" }).click();
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);
  await exportDialog.getByRole("button", { name: "关闭", exact: true }).click();

  // 手机源码工具栏可插入第二项，切到纸面检查原有技能条和新技能条。
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  const source = page.getByTestId("markdown-source");
  await expect.poll(() => sourceValue(source)).toContain('"labelMarkdown":');
  await expect.poll(() => sourceValue(source)).toContain('"value":100,"labelPosition":"above","fillColor":"#28714e","width":65,"height":12');
  await source.press("ControlOrMeta+End");
  await page.getByRole("toolbar", { name: "Markdown 格式工具栏" })
    .getByRole("button", { name: "插入", exact: true }).click();
  await page.getByRole("menuitem", { name: "技能进度条", exact: true }).click();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(paper.getByRole("meter", { name: "英语" })).toBeVisible();
  await expect(paper.getByRole("meter", { name: "技能", exact: true })).toHaveAttribute("aria-valuetext", "熟练（75%）");
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const restored = rich.locator(".skill-progress-node").filter({ has: page.getByText("英语", { exact: true }) });
  const restoredLevel = restored.locator("[data-resume-skill-level]");
  await restoredLevel.click();
  await restoredLevel.evaluate((element) => getSelection()?.selectAllChildren(element));
  await expect(selection).toBeVisible();
  await page.keyboard.press("Backspace");
  await expect(restoredLevel).toHaveText("");
  await restored.getByRole("slider", { name: "熟练度" }).press("End");
  await expectHandleAligned(restored);
  await sixDots.click();
  // 块菜单打开后，整块高亮仍从名称所在的块顶开始。
  await expect.poll(async () => {
    const highlight = await handle.locator(".simple-block-selection").boundingBox();
    const skill = await restored.boundingBox();
    if (!highlight || !skill) return Infinity;
    return Math.max(Math.abs(highlight.y - skill.y), Math.abs(highlight.height - skill.height));
  }).toBeLessThan(1.5);
  await page.getByRole("menuitem", { name: "进度条设置" }).click();
  const styles = page.getByRole("dialog", { name: "进度条设置" });
  await expect(styles.getByRole("radiogroup", { name: "宽度", exact: true })).toHaveCSS("height", "24px");
  await expect(styles.locator(".skill-progress-current-size")).toHaveText(["65%", "12px"]);
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(meter).toHaveAttribute("aria-valuetext", "100%");
  await expect(card.locator(".resume-skill-progress-level")).toHaveCount(0);
});

/** 右侧布局中的名称使用独立对齐，并随原稿在两种编辑模式和纸面间同步。 */
test("V2 右侧布局的技能名称默认靠左并可单独对齐", async ({ page }) => {
  const resume = createResume("技能名称对齐", [
    "# 林墨", "::: left", "左侧正文", ":::", "::: right",
    formatSkillProgress({ label: "英语", level: "熟练", value: 80, width: 75 }), ":::", "后续正文",
  ].join("\n\n"));
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();

  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const right = rich.locator('[data-layout="right"]');
  const editorName = right.locator("[data-resume-skill-label]");
  const editorLevel = right.locator("[data-resume-skill-level]");
  const paper = page.getByTestId("resume-paper");
  const paperName = paper.locator(".resume-skill-progress-label");
  await expect(right).toHaveCSS("text-align", "right");
  await expect(editorName).toHaveCSS("text-align", "left");
  await expect(paperName).toHaveCSS("text-align", "left");

  await editorName.hover();
  await page.getByRole("button", { name: "块操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "进度条设置" }).click();
  const settings = page.getByRole("dialog", { name: "进度条设置" });
  const alignment = settings.getByRole("radiogroup", { name: "名称对齐" });
  await expect(alignment.getByRole("radio", { name: "左对齐" })).toBeChecked();
  await alignment.getByRole("radio", { name: "右对齐" }).click();
  await expect(editorName).toHaveCSS("text-align", "right");
  await expect(paperName).toHaveCSS("text-align", "right");
  await alignment.getByRole("radio", { name: "居中" }).click();
  await expect(editorName).toHaveCSS("text-align", "center");
  await expect(paperName).toHaveCSS("text-align", "center");
  await expect(editorLevel).toHaveCSS("text-align", "right");
  await page.keyboard.press("Escape");

  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toContain('"labelAlign":"center"');
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(editorName).toHaveCSS("text-align", "center");
});

/** 六点手柄侧边落点创建、追加及重排并排格，并保持纸面、原稿和窄屏顺序。 */
test("V2 技能和文字可拖到左右两侧并排", async ({ page }) => {
  const resume = createResume("并排验收", [
    "# 林墨", "熟悉组件设计", formatSkillProgress({ label: "英语", level: "", value: 80 }),
    formatSkillProgress({ label: "设计", level: "", value: 92 }), "其他经历",
  ].join("\n\n"));
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();

  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paper = page.getByTestId("resume-paper");
  const skills = rich.locator(".node-skillProgress");
  const english = skills.filter({ hasText: "英语" });
  const design = skills.filter({ hasText: "设计" });
  const note = rich.getByText("熟悉组件设计", { exact: true });
  const group = rich.locator("[data-parallel]");
  const cells = group.locator(":scope > *");
  const grip = page.locator(".simple-block-handle").getByRole("button", { name: "块操作" });

  /** 从指定块的手柄拖到目标左侧或右侧，再改到上下排序可用的中心。 */
  async function drag(from: Locator, to: Locator, side: "left" | "right" | "below") {
    await from.hover();
    await expect(grip).toBeVisible();
    const handle = (await grip.boundingBox())!;
    const box = (await to.boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + (side === "left" ? 6 : side === "right" ? box.width - 6 : box.width / 2),
      box.y + box.height * (side === "below" ? 0.75 : 0.5), { steps: 10 });
    const line = page.locator(".simple-block-drop-line");
    await expect(line).toBeVisible();
    if (side !== "below") await expect(line).toHaveAttribute("data-parallel-drop", side);
    await page.mouse.up();
  }

  await drag(note, english, "left");
  await expect(cells).toHaveCount(2);
  await drag(design, english, "right");
  await expect(cells).toHaveCount(3);
  await drag(design, note, "left");
  await expect(cells.nth(0)).toContainText("设计");
  await expect(cells.nth(1)).toHaveText("熟悉组件设计");
  await expect(cells.nth(2)).toContainText("英语");
  const original = (await cells.first().boundingBox())!;
  expect((await cells.last().boundingBox())!.y).toBeCloseTo(original.y, 0);

  await note.hover();
  await grip.click();
  await page.getByRole("menuitem", { name: "并排布局设置" }).press("ArrowRight");
  await page.getByRole("menuitemradio", { name: "紧凑", exact: true }).click();
  await expect(group).toHaveAttribute("data-parallel-gap", "8");
  const paperCells = paper.locator("[data-parallel] .resume-parallel-cell");
  await expect(paperCells).toHaveCount(3);
  await expect(paper.getByRole("meter", { name: "英语" })).toHaveAttribute("aria-valuenow", "80");
  expect((await paperCells.last().boundingBox())!.y).toBeCloseTo((await paperCells.first().boundingBox())!.y, 0);

  // 实际导出带三项并排内容的纸面。
  await page.getByRole("button", { name: "导出简历" }).click();
  const exportDialog = page.getByRole("dialog", { name: "准备好，出发。" });
  await exportDialog.getByRole("radio", { name: /PDF 文档/ }).click();
  const pdf = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "导出并下载" }).click();
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);
  await exportDialog.getByRole("button", { name: "关闭", exact: true }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await cells.last().boundingBox())!.y - (await cells.first().boundingBox())!.y).toBeGreaterThan(0);
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toContain("moge-parallel-v1");
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(cells).toHaveCount(3);
  await drag(design, rich.getByText("其他经历", { exact: true }), "below");
  await expect(cells).toHaveCount(2);
  await expect(rich.locator(":scope > .node-skillProgress")).toContainText("设计");
});

/** 工具栏支持选中文字段落后并排，也可通过斜杠命令插入空布局并在空格里插入技能条。 */
test("V2 并排布局可从选区或空行插入", async ({ page }) => {
  const resume = createResume("插入并排", "团队协作\n\n项目管理");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const insert = page.getByRole("toolbar", { name: "可视化格式工具栏" }).getByRole("button", { name: "插入", exact: true });

  await rich.getByText("团队协作").click();
  await rich.evaluate((element) => {
    const paragraphs = element.querySelectorAll(":scope > p");
    getSelection()?.setBaseAndExtent(paragraphs[0].firstChild!, 0, paragraphs[1].firstChild!, 4);
  });
  await insert.click();
  await page.getByRole("menuitem", { name: "并排布局", exact: true }).click();
  const groups = rich.locator("[data-parallel]");
  await expect(groups.first().locator(":scope > p")).toHaveText(["团队协作", "项目管理"]);

  const blank = rich.locator(":scope > p").last();
  await blank.click({ position: { x: 4, y: 8 } });
  await page.getByRole("button", { name: "打开斜杠命令" }).click();
  await page.getByRole("combobox", { name: "搜索插入命令" }).fill("并排布局");
  await page.getByRole("option", { name: "并排布局" }).click();
  await expect(groups).toHaveCount(2);
  const emptyGroup = groups.last();
  const emptyCells = emptyGroup.locator(":scope > [data-parallel-empty]");
  const separator = rich.locator("[data-parallel-container]").last()
    .getByRole("separator", { name: "调整第 1 和第 2 列宽度" });
  const paperGroups = page.getByTestId("resume-paper").locator("[data-parallel]");
  await expect(emptyCells).toHaveCount(2);
  await expect(emptyCells.first()).toHaveAttribute("aria-description", "输入文字或拖入内容");
  await expect(paperGroups).toHaveCount(1);
  const firstCell = (await emptyCells.first().boundingBox())!;
  const secondCell = (await emptyCells.last().boundingBox())!;
  expect(firstCell.height).toBeGreaterThanOrEqual(40);
  expect(Math.abs(firstCell.y - secondCell.y)).toBeLessThan(1);

  // 空组可先拖宽，键盘也能继续细调。
  await expect(separator).toHaveAttribute("aria-valuenow", "50");
  const handle = (await separator.boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 64, handle.y + handle.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await emptyCells.first().boundingBox())!.width).toBeGreaterThan(firstCell.width + 40);
  const resized = Number(await separator.getAttribute("aria-valuenow"));
  await separator.press("ArrowRight");
  await expect(separator).toHaveAttribute("aria-valuenow", String(resized + 1));

  // 点击空格可以直接输入，清空后编辑提示重新出现。
  await emptyCells.first().click();
  await page.keyboard.insertText("可直接编辑");
  await expect(emptyCells).toHaveCount(1);
  // 只选当前格内的文字，保留布局和其他正文。
  await emptyGroup.getByText("可直接编辑").evaluate((element) => getSelection()?.selectAllChildren(element));
  await page.keyboard.press("Backspace");
  await expect(emptyCells).toHaveCount(2);
  await emptyCells.first().click();
  await insert.click();
  await page.getByRole("menuitem", { name: "技能进度条", exact: true }).click();
  await expect(emptyGroup.locator(":scope > *")).toHaveCount(2);
  await expect(emptyGroup.locator(":scope > .node-skillProgress")).toHaveCount(1);

  // 停在空格中心直接填格，保留列宽与次序。
  await rich.getByText("项目管理").hover();
  const grip = (await page.getByRole("button", { name: "块操作" }).boundingBox())!;
  const target = (await emptyCells.first().boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
  await expect(page.locator('.simple-block-drop-line[data-parallel-drop="cell"]')).toBeVisible();
  await page.mouse.up();
  await expect(emptyCells).toHaveCount(0);
  await expect(emptyGroup.locator(":scope > p")).toHaveText("项目管理");
  const paperCells = paperGroups.last().locator(":scope > .resume-parallel-cell");
  expect((await paperCells.first().boundingBox())!.width).toBeGreaterThan((await paperCells.last().boundingBox())!.width);

  // 窄屏单列时隐藏分隔线，切回宽屏后恢复原比例。
  await page.setViewportSize({ width: 300, height: 744 });
  await expect(separator).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(separator).toHaveAttribute("aria-valuenow", String(resized + 1));

  // 纸面带缩放也按指针的屏幕位移调整，并同步给正文。
  const paperHandle = page.getByTestId("resume-paper").locator("[data-parallel-start]").last()
    .getByRole("separator", { name: "调整第 1 和第 2 列宽度" });
  const oldPaperWidth = (await paperCells.first().boundingBox())!.width;
  await paperCells.first().hover();
  const divider = (await paperHandle.boundingBox())!;
  const x = divider.x + divider.width / 2;
  const y = divider.y + divider.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 36, y, { steps: 6 });
  const draftWidth = (await paperCells.first().boundingBox())!.width - oldPaperWidth;
  expect(draftWidth).toBeGreaterThan(32);
  expect(draftWidth).toBeLessThan(40);
  await page.mouse.up();
  await expect.poll(async () => Number(await separator.getAttribute("aria-valuenow"))).toBeGreaterThan(resized + 1);
  const fromPaper = Number(await separator.getAttribute("aria-valuenow"));
  await paperHandle.press("ArrowLeft");
  await expect(separator).toHaveAttribute("aria-valuenow", String(fromPaper - 1));
  await expect(paperHandle).toBeFocused();

  // Markdown 编辑模式与单独纸面预览也写回当前原稿。
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  const source = page.getByTestId("markdown-source");
  await paperHandle.press("ArrowLeft");
  const paperRatio = fromPaper - 2;
  await expect(paperHandle).toHaveAttribute("aria-valuenow", String(paperRatio));
  await expect.poll(() => sourceValue(source)).toContain(`"2": [\n      ${paperRatio},\n      ${100 - paperRatio}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await expect(paperHandle).toHaveCSS("pointer-events", "auto");
  const touchHandle = (await paperHandle.boundingBox())!;
  const touch = { x: touchHandle.x + touchHandle.width / 2, y: touchHandle.y + touchHandle.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...touch, x: touch.x - 20 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(async () => Number(await paperHandle.getAttribute("aria-valuenow"))).toBeLessThan(paperRatio);
});

/** Markdown 硬换行、连续 Shift+Enter 和预览共用同一种可往返的语法。 */
test("V2 硬换行连续保留在预览和源码中", async ({ page }) => {
  const resume = createResume("换行验收", "第一行<br/><br/>第二行\n\n`<br/>`");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  const paper = page.getByTestId("resume-paper");
  const paragraph = paper.locator("p").first();
  await expect(paragraph.locator("br")).toHaveCount(2);
  await expect(paper.locator("code")).toHaveText("<br/>");
  const height = (await paragraph.boundingBox())!.height;

  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const content = rich.locator("p").first();
  await expect(content.locator("br")).toHaveCount(2);
  // 直接把光标放在段尾，避免点击多行段落时落在中间的空白行。
  await rich.focus();
  await content.evaluate((element) => getSelection()?.collapse(element, element.childNodes.length));
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.press("Shift+Enter");
  await expect(paragraph.locator("br")).toHaveCount(4);
  await expect.poll(async () => (await paragraph.boundingBox())!.height).toBeGreaterThan(height);

  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source")))
    .toContain("第一行<br/><br/>第二行<br/><br/>");
});

/** 双栏按实际换行分配原文，覆盖桌面可视化的两行和窄屏 Markdown 的奇数行。 */
test("V2 从选区创建双栏并保留原文", async ({ page }) => {
  const original = "前文**第一行**<br/>第二行后文\n\n下一段";
  const resume = createResume("双栏验收", original);
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const firstParagraph = rich.locator("p").first();
  await expect(firstParagraph.locator("br")).toHaveCount(1);
  await rich.focus();
  await firstParagraph.evaluate((element) => {
    const firstLine = element.querySelector("strong")!.firstChild!;
    getSelection()?.setBaseAndExtent(firstLine, 0, element.lastChild!, "第二行".length);
  });
  await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toMatch(/第一行\s*第二行/);
  const richToolbar = page.getByRole("toolbar", { name: "可视化格式工具栏" });
  await richToolbar.getByRole("button", { name: "插入", exact: true }).click();
  await page.getByRole("menuitem", { name: "左右布局", exact: true }).click();

  const left = rich.locator(':scope > [data-layout="left"]');
  await expect(left.locator("strong")).toHaveText("第一行");
  const right = rich.locator(':scope > [data-layout="right"]');
  await expect(right).toHaveText("第二行");
  expect((await right.boundingBox())!.y).toBeCloseTo((await left.boundingBox())!.y, 0);
  await expect(rich.locator(":scope > p").filter({ hasText: /前文|后文|下一段/ })).toHaveText(["前文", "后文", "下一段"]);
  await expect(page.getByTestId("resume-paper").locator(".resume-row > div:not(.resume-column-resizer)")).toHaveText(["第一行", "第二行"]);

  // 撤销恢复原段落，窄屏源码的三行则按左二右一分配。
  await richToolbar.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(left).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  const source = page.getByTestId("markdown-source");
  await expect.poll(() => sourceValue(source)).toBe(original);
  await source.fill("前文\n\n**第一行**\n第二行\n第三行\n\n后文");
  await selectSource(source, "**第一行**\n第二行\n第三行");
  await page.getByRole("toolbar", { name: "Markdown 格式工具栏" }).getByRole("button", { name: "插入", exact: true }).click();
  await page.getByRole("menuitem", { name: "左右布局", exact: true }).click();
  await expect.poll(() => sourceValue(source)).toMatch(
    /^前文\n\n::: left\n\*\*第一行\*\*\n第二行\n:::\n::: right\n第三行\n:::\n+后文$/,
  );
});

/** 双栏优先在章节标题前分界，编辑器、纸面和源码共用已分配的栏位。 */
test("V2 选中内容后按章节自动分配双栏", async ({ page }) => {
  const leftText = "## 工作经历\n\n**第一段**内容\n\n第二段内容";
  const rightText = "## 项目经验\n\n### 智能视觉系统\n\n- 项目正文\n- 交付结果";
  const resume = createResume("章节双栏", `前文\n\n${leftText}\n\n${rightText}\n\n后文`);
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const firstHeading = rich.locator(":scope > h2").first();
  const lastItem = rich.locator(":scope > ul > li").last();
  await rich.focus();
  await firstHeading.evaluate((first, last) => {
    getSelection()?.setBaseAndExtent(first, 0, last, last.childNodes.length);
  }, await lastItem.elementHandle());
  const insert = page.getByRole("toolbar", { name: "可视化格式工具栏" }).getByRole("button", { name: "插入", exact: true });
  await insert.click();
  await page.getByRole("menuitem", { name: "双栏", exact: true }).click();

  const columns = rich.locator(':scope > [data-columns="true"]');
  const left = columns.locator(':scope > [data-column="left"]');
  const right = columns.locator(':scope > [data-column="right"]');
  await expect(left.locator("h2")).toHaveText("工作经历");
  await expect(left.locator("strong")).toHaveText("第一段");
  await expect(right.locator("h2")).toHaveText("项目经验");
  await expect(right.locator("li")).toHaveText(["项目正文", "交付结果"]);
  // 自动分栏后，顶部导航仍按原来的章节顺序显示。
  const navigation = page.getByRole("navigation", { name: "简历章节导航" });
  await expect(navigation.locator("[data-section-index]")).toHaveText(["工作经历", "项目经验"]);
  await expect(rich.locator(":scope > p")).toHaveText(["前文", "后文"]);
  const paper = page.getByTestId("resume-paper").locator(".resume-two-column");
  await expect(paper.locator('[data-column="left"] h2')).toHaveText("工作经历");
  await expect(paper.locator('[data-column="right"] h2')).toHaveText("项目经验");
  await expect(paper.locator('[data-column="right"] li')).toHaveText(["项目正文", "交付结果"]);

  // 窄屏从源码重新分配同一段正文，确认不会丢掉选区或随视口重新分配。
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(right.locator("h2")).toHaveText("项目经验");
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  const source = page.getByTestId("markdown-source");
  const assigned = `::: columns\n::: column-left\n${leftText}\n::: column-right\n${rightText}\n::: end-columns`;
  await expect.poll(() => sourceValue(source)).toContain(assigned);
  await source.fill(`前文\n\n${leftText}\n\n${rightText}\n\n后文`);
  await selectSource(source, `${leftText}\n\n${rightText}`);
  await page.getByRole("toolbar", { name: "Markdown 格式工具栏" }).getByRole("button", { name: "插入", exact: true }).click();
  await page.getByRole("menuitem", { name: "双栏", exact: true }).click();
  await expect.poll(() => sourceValue(source)).toBe(`前文\n\n${assigned}\n\n后文`);
});

/** 窄屏从双栏菜单插入后，两个空栏位都可以直接点击并输入。 */
test("V2 窄屏空双栏左右栏均可直接输入", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const resume = createResume("空双栏输入", "");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await rich.focus();
  await page.getByRole("toolbar", { name: "可视化格式工具栏" }).getByRole("button", { name: "插入", exact: true }).click();
  await page.getByRole("menuitem", { name: "双栏", exact: true }).click();
  const columns = rich.locator(':scope > [data-columns="true"]');
  const bounds = await columns.boundingBox();
  if (!bounds) throw new Error("双栏容器未显示");
  await page.mouse.click(bounds.x + 50, bounds.y + bounds.height / 2);
  await page.keyboard.type("左栏可输入");
  const right = columns.locator(':scope > [data-column="right"]');
  const rightBounds = await right.boundingBox();
  if (!rightBounds) throw new Error("双栏右栏未显示");
  await page.mouse.click(rightBounds.x + 16, rightBounds.y + 12);
  await page.keyboard.type("右栏也可输入");

  await expect(columns.locator(':scope > [data-column="left"]')).toContainText("左栏可输入");
  await expect(right).toContainText("右栏也可输入");
  const paperColumns = page.getByTestId("resume-paper").locator(".resume-two-column");
  await expect(paperColumns.locator('[data-column="left"]')).toHaveText("左栏可输入");
  await expect(paperColumns.locator('[data-column="right"]')).toHaveText("右栏也可输入");

  // 窄屏点按右栏后，菜单仍作用于当前栏内的正文块，不会复制整个双栏。
  const handle = page.locator('.simple-block-handle[data-block-type="paragraph"]');
  await handle.getByRole("button", { name: "块操作" }).click();
  await page.getByRole("menuitem", { name: /创建副本/ }).click();
  await expect(right.locator(":scope > p")).toHaveText(["右栏也可输入", "右栏也可输入"]);
  await expect(columns).toHaveCount(1);
  // 从右栏打开加号后仍向右栏追加正文，而不是落到左栏或双栏外。
  await right.locator(":scope > p").last().click();
  await handle.getByRole("button", { name: "在此插入内容" }).click();
  await page.getByRole("option", { name: "无序列表", exact: true }).click();
  await page.keyboard.insertText("右栏列表");
  await expect(right.locator(":scope > ul")).toHaveText("右栏列表");
});

/** 桌面连续流排内可拖动单个内容块，点击栏内加号也不会跳到双栏外。 */
test("V2 双栏内容可用六点拖动和加号插入", async ({ page }) => {
  const resume = createResume("双栏块工具", "::: columns-flow\n第一段\n\n第二段\n::: end-columns-flow");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const flow = rich.locator(':scope > [data-columns-flow="true"]');
  const first = flow.getByText("第一段", { exact: true });
  const second = flow.getByText("第二段", { exact: true });
  await second.hover();
  const handle = page.locator('.simple-block-handle[data-block-type="paragraph"]');
  const grip = handle.getByRole("button", { name: "块操作" });
  const add = handle.getByRole("button", { name: "在此插入内容" });
  await expect(grip).toBeVisible();
  const from = (await grip.boundingBox())!;
  const to = (await first.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 2, { steps: 8 });
  await expect(page.locator(".simple-block-drop-line")).toBeVisible();
  await page.mouse.up();
  await expect(flow.locator(":scope > p")).toHaveText(["第二段", "第一段"]);

  await second.hover();
  await add.click();
  const filter = page.getByRole("combobox", { name: "搜索插入命令" });
  await expect(filter).toBeFocused();
  await filter.fill("分割线");
  await page.getByRole("option", { name: "分割线", exact: true }).click();
  await expect(flow.locator(":scope > p:first-child + hr")).toHaveCount(1);
  await expect(rich.locator(":scope > hr")).toHaveCount(0);
});

for (const touch of [false, true]) {
  test.describe(touch ? "触屏双栏拖放" : "鼠标双栏拖放", () => {
    test.use(touch ? { hasTouch: true, viewport: { width: 390, height: 844 } } : {});

    /** 单个正文块可以进出独立双栏，移出栏内最后一块后仍可继续填写。 */
    test("V2 正文块可用六点手柄拖入空栏再拖出", async ({ page }) => {
      const resume = createResume("双栏跨栏拖放", "**待移动正文**\n\n::: columns\n::: column-left\n左栏正文\n::: column-right\n\n::: end-columns\n\n栏外锚点");
      await page.addInitScript((value) => {
        localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
      }, resume);
      await page.goto("/editor/" + resume.id);
      await page.getByRole("radio", { name: "可视化", exact: true }).click();
      const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
      const right = rich.locator(':scope > [data-columns] > [data-column="right"]');
      const body = rich.getByText("待移动正文", { exact: true });
      const grip = page.getByRole("button", { name: "块操作", exact: true });
      const cdp = touch ? await page.context().newCDPSession(page) : null;

      /** 按设备使用真实指针手势，等待可见落点后再松手。 */
      async function drag(to: Locator) {
        if (touch) await body.tap();
        else await body.hover();
        const from = (await grip.boundingBox())!;
        const destination = (await to.boundingBox())!;
        const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
        const end = { x: destination.x + destination.width / 2, y: destination.y + destination.height - 3 };
        if (cdp) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [end] });
        } else {
          await page.mouse.move(start.x, start.y);
          await page.mouse.down();
          await page.mouse.move(end.x, end.y, { steps: 8 });
        }
        await expect(page.locator(".simple-block-drop-line")).toBeVisible({ timeout: 2500 });
        if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        else await page.mouse.up();
      }

      await drag(right);
      await expect(right.locator(":scope > p")).toHaveCount(1);
      await expect(right.locator("strong")).toHaveText("待移动正文");
      await expect(rich.locator(":scope > p > strong")).toHaveCount(0);
      const paper = page.getByTestId("resume-paper");
      await expect(paper.locator('.resume-two-column [data-column="right"] strong')).toHaveText("待移动正文");

      await drag(rich.getByText("栏外锚点", { exact: true }));
      await expect(right.locator(":scope > p")).toHaveText([""]);
      await expect(rich.locator(":scope > p > strong")).toHaveText("待移动正文");
      await expect(paper.locator('.resume-two-column [data-column="right"] strong')).toHaveCount(0);
      await expect(paper.locator("strong")).toHaveText("待移动正文");
    });
  });
}

/** 斜杠命令没有正文选区，执行双栏只消费命令词并创建两个空栏。 */
test("V2 斜杠双栏直接插入两个空栏", async ({ page }) => {
  const resume = createResume("双栏斜杠", "已有正文");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await rich.locator(":scope > p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.insertText("/双栏");
  const commands = page.getByRole("listbox", { name: "插入命令" });
  await expect(commands.getByRole("option", { name: "双栏", exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  const lanes = rich.locator(':scope > [data-columns="true"] > [data-column]');
  await expect(lanes).toHaveText(["", ""]);
  await expect(rich.locator(":scope > p").first()).toHaveText("已有正文");
});

/** 验证窄屏整行拖动和桌面整组插入，两个 Markdown 围栏始终相邻。 */
test("左右栏同排，栏内正文工具和整组操作互不覆盖", async ({ page }) => {
  const resume = createResume("布局拖动", "# 林墨\n\n::: left\n**左栏内容**\n:::\n::: right\n电话号码\n:::\n\n最后一段");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const left = rich.locator(':scope > [data-layout="left"]');
  const right = rich.locator(':scope > [data-layout="right"]');
  const leftGrip = left.getByRole("button", { name: "拖动左栏" });
  const rightGrip = right.getByRole("button", { name: "拖动右栏" });
  const outer = page.locator('.simple-block-handle[data-block-type="layoutBlock"]');
  const outerGrip = page.getByRole("button", { name: "拖动左右布局" });
  const insert = page.getByRole("button", { name: "在此插入内容" });
  const phone = right.getByText("电话号码", { exact: true });
  const phoneHandle = page.locator('.simple-block-handle[data-block-type="paragraph"]');
  await expect(leftGrip).toBeVisible();
  await expect(rightGrip).toBeVisible();
  await expect(outerGrip).toHaveCount(0);
  await phone.hover();
  await expect(phoneHandle).toHaveAttribute("data-hovered", "true");
  await expect(phoneHandle.getByRole("button", { name: "块操作" })).toBeVisible();
  await expect(phoneHandle.getByRole("button", { name: "在此插入内容" })).toBeVisible();
  await expect(outerGrip).toHaveCount(0);
  await phoneHandle.getByRole("button", { name: "块操作" }).click();
  await expect(phoneHandle.locator(".simple-block-selection")).toBeVisible();
  await expect(phoneHandle).toHaveAttribute("data-block-type", "paragraph");
  await page.keyboard.press("Escape");
  const leftBox = (await left.boundingBox())!;
  await page.mouse.move(leftBox.x + leftBox.width - 2, leftBox.y + 1);
  await expect(outer).toHaveCSS("opacity", "1");
  await expect(leftGrip).toBeVisible();
  await expect(outerGrip).toBeVisible();
  await expect(insert).toBeVisible();
  await expect(outerGrip.locator(".tiptap-button-icon")).toHaveAttribute("viewBox", "0 0 24 24");
  await expect(insert.locator(".tiptap-button-icon")).toHaveAttribute("viewBox", "0 0 24 24");
  const rightBox = (await right.boundingBox())!;
  expect(rightBox.y).toBeCloseTo(leftBox.y, 0);
  expect(rightBox.x).toBeGreaterThan(leftBox.x + leftBox.width);
  const leftGripBox = (await leftGrip.boundingBox())!;
  const outerGripBox = (await outerGrip.boundingBox())!;
  expect(leftGripBox.x).toBeGreaterThan(leftBox.x);
  expect(outerGripBox.x + outerGripBox.width).toBeLessThan(leftBox.x);
  await leftGrip.click();
  await expect(left).toHaveClass(/simple-layout-selected/);
  await expect(right).not.toHaveClass(/simple-layout-selected/);
  // 选择装饰要真正画出底色和轮廓，仅有 class 时仍可能看不出选中状态。
  await expect(left).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(left).toHaveCSS("outline-color", "rgb(79, 110, 229)");
  // 两侧栏内手柄仍可独立点选；外侧手柄则始终选中并拖动整组。
  await right.hover();
  await expect(rightGrip).toBeVisible();
  const gripBox = (await rightGrip.boundingBox())!;
  expect(rightBox.x + rightBox.width - gripBox.x - gripBox.width).toBeLessThan(8);
  await rightGrip.click();
  await expect(rightGrip).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(leftBox.x + leftBox.width - 2, leftBox.y + 1);
  await expect(leftGrip).toHaveAttribute("aria-pressed", "false");
  await outerGrip.click();
  await expect(rich.locator(".simple-layout-selected")).toHaveText(["左栏内容", "电话号码"]);
  const from = (await outerGrip.boundingBox())!;
  const to = (await rich.getByText("最后一段", { exact: true }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 15, to.y + to.height - 2, { steps: 8 });
  await expect(page.locator(".simple-layout-drag-row")).toHaveText(/左栏内容.*电话号码/s);
  await expect(page.locator(".simple-block-drop-line")).toBeVisible();
  await page.mouse.up();
  await expect(rich.locator(":scope > p + .simple-layout-selected").first()).toHaveText("左栏内容");
  await expect(right).toHaveClass(/simple-layout-selected/);
  await expect(right).toHaveCSS("outline-color", "rgb(79, 110, 229)");

  // 桌面用整组外侧的加号插入分割线，不能落在左右栏之间或栏内。
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.mouse.move(leftBox.x + leftBox.width - 2, leftBox.y + 1);
  await insert.click();
  await page.getByRole("option", { name: "分割线", exact: true }).click();
  await expect(rich.locator(':scope > [data-layout="right"] + hr')).toHaveCount(1);
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toMatch(
    /最后一段\s+::: left\n\*\*左栏内容\*\*\n:::\s+::: right\n电话号码\n:::\s+---/,
  );
});

/** 外侧六点菜单可取消左右布局，同时保留两栏正文、富文本格式和阅读顺序。 */
test("外侧六点菜单取消左右布局并保留内容", async ({ page }) => {
  const resume = createResume("取消左右布局", "::: left\n**左栏内容**\n:::\n::: right\n电话号码\n:::");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const left = rich.locator(':scope > [data-layout="left"]');
  const outerGrip = page.getByRole("button", { name: "拖动左右布局" });
  const leftBox = (await left.boundingBox())!;
  await page.mouse.move(leftBox.x + leftBox.width - 2, leftBox.y + 1);
  await expect(outerGrip).toBeVisible();
  await outerGrip.click();

  const cancel = page.getByRole("menuitem", { name: "取消左右布局", exact: true });
  await expect(cancel).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /复制到剪贴板/ })).toBeVisible();
  await expect(rich.locator(":scope > .simple-layout-selected")).toHaveCount(2);
  await cancel.click();

  await expect(rich.locator(":scope > [data-layout]")).toHaveCount(0);
  await expect(rich.locator(":scope > p").nth(0)).toHaveText("左栏内容");
  await expect(rich.locator(":scope > p").nth(1)).toHaveText("电话号码");
  await expect(rich.locator(":scope > p strong")).toHaveText("左栏内容");
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toMatch(/\*\*左栏内容\*\*\s+电话号码/);
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).not.toContain("::: left");
});

/** 外侧六点菜单可把当前文字选区转换为左右布局或独立双栏。 */
test("外侧六点菜单支持选中文字转换为左右布局和双栏", async ({ page }) => {
  const resume = createResume("外侧菜单分栏", "待转换内容");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paragraph = rich.locator(":scope > p");
  const grip = page.getByRole("button", { name: "块操作", exact: true });

  await rich.focus();
  await paragraph.evaluate((element) => getSelection()?.setBaseAndExtent(element, 0, element, element.childNodes.length));
  await paragraph.hover();
  await grip.click();
  await expect(page.getByRole("menuitem", { name: "左右布局", exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "左右布局", exact: true }).click();
  await expect(rich.locator(':scope > [data-layout="left"]')).toContainText("待转换内容");
  await expect(rich.locator(':scope > [data-layout="right"]')).toContainText("右侧内容");

  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toContain("::: left");
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await page.getByRole("toolbar", { name: "可视化格式工具栏" }).getByRole("button", { name: "撤销", exact: true }).click();
  await expect(rich.locator(':scope > [data-layout]')).toHaveCount(0);

  await rich.focus();
  const restored = rich.locator(":scope > p");
  await restored.evaluate((element) => getSelection()?.setBaseAndExtent(element, 0, element, element.childNodes.length));
  await restored.hover();
  await grip.click();
  await page.getByRole("menuitem", { name: "双栏", exact: true }).click();
  const columns = rich.locator(':scope > [data-columns="true"]');
  await expect(columns.locator(':scope > [data-column="left"]')).toHaveText("待转换内容");
  await expect(columns.locator(':scope > [data-column="right"]')).toHaveText("");
});

/** 记录栏框相对于整行的位置和实际文字到栏内正文边缘的距离。 */
function readLaneAlignment(paragraph: Locator, laneSelector: string) {
  return paragraph.evaluate((node, selector) => {
    const lane = node.closest(selector)!;
    const row = lane.parentElement!.getBoundingClientRect();
    const bounds = lane.getBoundingClientRect();
    const content = node.getBoundingClientRect();
    // 读文字本身的位置，避免仅检查 text-align 属性而漏掉栏框尺寸变化。
    const range = node.ownerDocument.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    return {
      start: bounds.left - row.left,
      width: bounds.width,
      pastMidpoint: bounds.left >= row.left + row.width / 2,
      textStart: text.left - content.left,
      textEnd: content.right - text.right,
    };
  }, laneSelector);
}

/** 编辑区与纸面只移动栏内文字，不改变栏框；同时验证单栏和整行的命令范围。 */
test("双栏对齐作用于单栏或整行，并同步到预览", async ({ page }) => {
  const resume = createResume("分栏对齐", "# 林墨\n\n::: left\n左栏履历\n\n**左栏补充**\n:::\n::: right\n右栏日期\n:::");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paper = page.getByTestId("resume-paper");
  const leftGrip = rich.getByRole("button", { name: "拖动左栏" });
  const rightGrip = rich.getByRole("button", { name: "拖动右栏" });
  const alignment = page.getByRole("toolbar", { name: "可视化格式工具栏" }).getByRole("button", { name: "对齐方式" });
  const paperRight = paper.getByText("右栏日期", { exact: true });
  const richRight = rich.getByText("右栏日期", { exact: true });
  const editorLane = '[data-layout="right"]';
  const paperLane = '.resume-row > div:nth-child(2)';
  const beforeEditor = await readLaneAlignment(richRight, editorLane);
  const beforePaper = await readLaneAlignment(paperRight, paperLane);
  // 光标在页眉时单击右栏，命令不能误改页眉或左栏。
  await rich.getByRole("heading", { name: "林墨" }).click();
  await richRight.hover();
  await rightGrip.click();
  await alignment.click();
  await page.getByRole("menuitem", { name: "左对齐", exact: true }).click();
  await expect(rightGrip).toHaveAttribute("aria-pressed", "true");
  await expect(richRight).toHaveCSS("text-align", "left");
  await expect(rich.getByRole("heading", { name: "林墨" })).not.toHaveAttribute("style", /text-align/);
  await expect(rich.getByText("左栏履历")).not.toHaveAttribute("style", /text-align/);
  await expect(paperRight).toHaveCSS("text-align", "left");
  const afterEditor = await readLaneAlignment(richRight, editorLane);
  const afterPaper = await readLaneAlignment(paperRight, paperLane);
  for (const [before, after] of [[beforeEditor, afterEditor], [beforePaper, afterPaper]]) {
    expect(after.start).toBeCloseTo(before.start, 0);
    expect(after.width).toBeCloseTo(before.width, 0);
    expect(after.pastMidpoint).toBe(true);
    expect(before.textEnd).toBeCloseTo(0, 0);
    expect(before.textStart).toBeGreaterThan(10);
    expect(after.textStart).toBeCloseTo(0, 0);
  }

  // 等菜单退出动画完成，再重新打开，避免命中正在卸载的旧菜单项。
  await expect(page.getByRole("menuitem", { name: "左对齐", exact: true, includeHidden: true })).toHaveCount(0);
  // 不用手柄时，对齐也可以只作用于光标所在的右栏段落。
  await richRight.click({ position: { x: 10, y: 8 } });
  await expect(rightGrip).toHaveAttribute("aria-pressed", "false");
  await alignment.click();
  await page.getByRole("menuitem", { name: "右对齐", exact: true }).click();
  await expect(richRight).toHaveCSS("text-align", "right");
  await expect(paperRight).toHaveCSS("text-align", "right");
  expect((await readLaneAlignment(paperRight, paperLane)).textEnd).toBeCloseTo(0, 0);

  await expect(page.getByRole("menuitem", { name: "右对齐", exact: true, includeHidden: true })).toHaveCount(0);
  // 窄屏工具栏仍能读取双击选中的整行，所有栏内段落一起对齐。
  await page.setViewportSize({ width: 390, height: 844 });
  await rich.getByText("左栏履历", { exact: true }).hover();
  await leftGrip.dblclick();
  await alignment.click();
  await page.getByRole("menuitem", { name: "居中对齐", exact: true }).click();
  await expect(rich.locator(":scope > .simple-layout-selected p[style*='text-align: center']")).toHaveText(["左栏履历", "左栏补充", "右栏日期"]);
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toMatch(
    /::: left\n::: align=center\n\n左栏履历\n\n::: endalign[\s\S]*::: right\n::: align=center\n\n右栏日期\n\n::: endalign/,
  );
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(rich.getByText("左栏补充").locator("..")).toHaveCSS("text-align", "center");
});

/** 验证实际右键保留选区，格式和大小写转换只作用于选中文字，窄屏也可转换。 */
test("V2 选中文字后右击保留选区并打开菜单", async ({ page }) => {
  const resume = createResume("右键验收", "Straße projects\n\nAnother paragraph");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paragraph = rich.locator("p").first();
  const position = { x: 24, y: 8 };
  const menu = page.getByRole("menu", { name: "选中文字右键菜单" });
  await paragraph.click({ position, button: "right" });
  await expect(menu).toHaveCount(0);
  await paragraph.dblclick({ position });
  await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe("Straße");
  await paragraph.click({ position, button: "right" });
  await expect(menu).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "选区操作工具栏" })).toHaveCount(0);
  await menu.getByRole("menuitemcheckbox", { name: "加粗" }).click();
  await expect(paragraph.locator("strong")).toHaveText("Straße");
  await expect(paragraph).toHaveText("Straße projects");
  await expect(menu).toHaveCount(0);
  await expect(rich).toBeFocused();
  await page.keyboard.press("Shift+F10");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // ß 转大写后增加一个字符，仍须选中整个单词，并能独立撤销而不回退加粗。
  await paragraph.click({ position, button: "right" });
  await menu.getByRole("menuitem", { name: "全部转大写" }).click();
  await expect(paragraph.locator("strong")).toHaveText("STRASSE");
  await expect(paragraph).toHaveText("STRASSE projects");
  await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe("STRASSE");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(paragraph.locator("strong")).toHaveText("Straße");

  // 窄屏通过浮动工具条操作，不依赖右键。
  await page.setViewportSize({ width: 390, height: 844 });
  await paragraph.dblclick({ position });
  await page.getByRole("toolbar", { name: "选区操作工具栏" }).getByRole("button", { name: "更多选区操作" }).click();
  await page.getByRole("menuitem", { name: "全部转小写" }).click();
  await expect(paragraph.locator("strong")).toHaveText("straße");
  await expect(paragraph).toHaveText("straße projects");
});

/** 保留真实浏览器请求，将标记的模拟响应分两次交付。 */
async function installAIStreamFixture(page: Page) {
  await page.addInitScript(() => {
    const fetchResponse = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await fetchResponse(...args);
      if (!response.headers.has("x-ai-stream-fixture")) return response;
      const [first, ...rest] = (await response.text()).split("\n");
      const encode = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encode.encode(first + "\n"));
          window.addEventListener("ai-fixture-finish", () => {
            controller.enqueue(encode.encode(rest.join("\n")));
            controller.close();
          }, { once: true });
        },
      });
      return new Response(stream, { status: response.status, headers: response.headers });
    };
  });
}

/** 桌面和窄屏共同验证两个 AI 入口、发送边界、审核和插入；不调用真实模型。 */
test("V2 斜杠菜单就地续写和问 AI，支持停止", async ({ page }) => {
  const resume = createResume("斜杠验收", "负责编辑器的可用性测试。\n\n---");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await installAIStreamFixture(page);
  await page.route("**/api/platform/auth/session", (route) => route.fulfill({ json: { user: { id: "user", wallet: "0x1234", vip: false, admin: false } } }));
  await page.route("**/api/platform/status", (route) => route.fulfill({ json: { database: true, config: { ai: {
    polish: { enabled: true, name: "测试服务", inputLimit: 2000, revision: "a".repeat(64) },
  } } } }));
  const requests: unknown[] = [];
  let release: (() => void) | undefined;
  await page.route("**/api/platform/ai", async (route) => {
    const input = route.request().postDataJSON();
    requests.push(input);
    if (requests.length === 1) {
      // 等待用户停止后再返回，验证旧结果不会重新出现在面板。
      await new Promise<void>((resolve) => { release = resolve; });
      await route.fulfill({ json: { text: "已停止的旧结果" } });
      return;
    }
    // 手机尺寸下第一次发送时模拟额度用尽，验证错误色和后续重试。
    if (requests.length === 3)
      return route.fulfill({
        contentType: "text/event-stream",
        body: `data: ${JSON.stringify({ type: "error", status: 429, code: "REQUEST_FAILED", message: "今日 AI 次数已用完" })}\n\n`,
      });
    if (input.writingMode === "ask") return route.fulfill({
      contentType: "text/event-stream",
      headers: { "x-ai-stream-fixture": "1" },
      body: [
        JSON.stringify({ type: "delta", text: "- 用行动和结果说明贡献。" }),
        JSON.stringify({ type: "delta", text: "\n- **补充可量化的影响。**" }),
        JSON.stringify({ type: "done" }),
      ].map((event) => `data: ${event}\n\n`).join(""),
    });
    return route.fulfill({ json: { text: input.writingMode === "ask" ? "用行动和结果说明贡献。" : "整理测试反馈并跟踪修复进度。" } });
  });
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const line = rich.locator(":scope > p").last();
  const first = rich.locator(":scope > p").first();
  const trigger = page.getByRole("button", { name: "打开斜杠命令" });
  await line.click({ position: { x: 1, y: 8 } });
  await expect(trigger).toContainText("开始写作");
  await expect(line).toHaveText("");
  await page.keyboard.insertText("/");
  const commands = page.getByRole("listbox", { name: "插入命令" });
  await expect(page.getByText("输入关键词筛选", { exact: true })).toBeVisible();
  await expect(commands.getByRole("group", { name: "AI", exact: true })).toBeVisible();
  await expect(commands.getByRole("group", { name: "样式", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(commands).toHaveCount(0);
  await expect(line).toHaveText("/");
  await page.keyboard.press("Backspace");
  await first.click();
  await page.keyboard.press("End");
  await page.keyboard.insertText("/");
  await commands.getByRole("option", { name: "继续写作" }).click();
  const continuation = page.getByRole("dialog", { name: "继续写作" });
  await expect(continuation).toContainText("负责编辑器的可用性测试。");
  expect(requests).toHaveLength(0);
  await continuation.getByRole("button", { name: "确认生成" }).click();
  await expect(continuation.getByRole("status")).toContainText("AI 正在生成");
  await expect.poll(() => requests.length).toBe(1);
  await continuation.getByRole("button", { name: "停止生成" }).click();
  release?.();
  await expect(continuation.getByRole("status")).toContainText("已停止生成");
  await expect(continuation).not.toContainText("已停止的旧结果");
  await expect(first).toHaveText("负责编辑器的可用性测试。");
  await continuation.getByRole("button", { name: "确认生成" }).click();
  await expect(continuation).toContainText("整理测试反馈并跟踪修复进度。");
  expect(requests[0]).toMatchObject({ writingMode: "continue", text: "负责编辑器的可用性测试。", consent: true });
  await expect(rich).not.toContainText("整理测试反馈并跟踪修复进度。");
  await continuation.getByRole("button", { name: "插入正文" }).click();
  await expect(continuation).toHaveCount(0);
  await expect(first).toHaveText("负责编辑器的可用性测试。");
  await expect(rich.locator(":scope > p").nth(1)).toHaveText("整理测试反馈并跟踪修复进度。");

  await page.setViewportSize({ width: 390, height: 844 });
  await line.click({ position: { x: 1, y: 8 } });
  await trigger.click();
  const filter = page.getByRole("combobox", { name: "搜索插入命令" });
  await expect(filter).toBeFocused();
  await filter.fill("ask");
  await filter.press("Enter");
  const ask = page.getByRole("dialog", { name: "问 AI" });
  await expect(ask.getByRole("textbox", { name: "问题" })).toBeFocused();
  const bounds = await ask.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  expect(bounds!.height).toBeGreaterThanOrEqual(100);
  const target = (await line.boundingBox())!;
  expect(Math.min(Math.abs(bounds!.y - target.y - target.height), Math.abs(bounds!.y + bounds!.height - target.y))).toBeLessThanOrEqual(12);
  await ask.getByRole("textbox", { name: "问题" }).fill("怎么突出我的贡献？");
  await ask.getByRole("combobox", { name: "语气" }).selectOption("professional");
  expect(requests).toHaveLength(2);
  await ask.getByRole("button", { name: "发送给 AI" }).click();
  const quotaAlert = ask.getByRole("alert");
  await expect(quotaAlert).toHaveText("今日 AI 次数已用完");
  await expect(quotaAlert).toHaveClass(/\btext-danger\b/);
  await ask.getByRole("button", { name: "发送给 AI" }).click();
  await expect(ask.getByLabel("正在生成的建议")).toContainText("用行动和结果说明贡献。");
  await expect(ask.getByRole("button", { name: "插入正文" })).toHaveCount(0);
  await expect(rich).not.toContainText("用行动和结果说明贡献。");
  await page.evaluate(() => window.dispatchEvent(new Event("ai-fixture-finish")));
  await expect(ask.getByLabel("AI 建议").locator("strong")).toHaveText("补充可量化的影响。");
  expect(requests[3]).toMatchObject({ writingMode: "ask", text: "怎么突出我的贡献？", consent: true, inline: { tone: "professional" } });
  await ask.getByRole("button", { name: "插入正文" }).click();
  await expect(rich.locator("li")).toHaveText(["用行动和结果说明贡献。", "补充可量化的影响。"]);
});

/** 已有正文末尾可输入斜杠命令，执行时仅替换命令片段并保留前文。 */
test("V2 斜杠命令可在已有正文后触发", async ({ page }) => {
  const resume = createResume("正文后斜杠验收", "已有文字");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paragraph = rich.locator("p").first();
  await paragraph.click({ position: { x: 100, y: 8 } });
  await page.keyboard.insertText("/标题1");
  const commands = page.getByRole("listbox", { name: "插入命令" });
  await expect(commands.getByRole("option", { name: "一级标题" })).toBeVisible();
  await commands.getByRole("option", { name: "一级标题" }).click();
  await expect(rich.locator("h1")).toHaveText("已有文字");
  await expect(rich).not.toContainText("/标题1");
});

/** 双击使用原生选词，验证局部格式、空行入口、编号与纸张预览使用同一份内容。 */
test("V2 双击正文打开选区工具，局部字体和列表编号进入预览", async ({ page }) => {
  const resume = createResume("选区验收", "Portfolio\n\n3. 第一项\n4. 第二项");
  await page.addInitScript((value) => {
    if (!localStorage.getItem("moge.library.v1")) {
      localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
    }
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const selection = page.getByRole("toolbar", { name: "选区操作工具栏" });
  await rich.getByText("Portfolio", { exact: true }).dblclick({ position: { x: 24, y: 8 } });
  await expect(selection).toBeVisible();
  await selection.getByRole("button", { name: "选区块类型" }).click();
  const blockMenu = page.getByRole("menu");
  await expect(blockMenu).toBeVisible();
  await expect(blockMenu).toContainText("正文");
  await expect(blockMenu).toHaveCSS("border-top-width", "1px");
  await expect(blockMenu.getByRole("menuitem", { name: "1 级标题" })).toHaveCSS("display", "flex");
  await page.waitForTimeout(160);
  await page.screenshot({ path: "/tmp/editor-v2-selection-dropdown-fixed.png" });
  await page.keyboard.press("Escape");
  await selection.getByRole("button", { name: "加粗", exact: true }).click();
  await selection.getByRole("button", { name: "局部字体", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "衬线", exact: true }).click();
  await expect(rich.locator('[data-resume-font="serif"]')).toHaveText("Portfolio");

  const list = rich.locator("ol");
  await page.keyboard.press("Escape");
  await list.getByText("第一项").click();
  await page.getByRole("button", { name: "编号样式" }).click();
  await page.getByRole("menuitemradio", { name: "I. II. III.", exact: true }).click();
  await expect(list).toHaveAttribute("type", "I");
  await expect(list).toHaveAttribute("start", "3");
  await expect(list).toHaveCSS("list-style-type", "upper-roman");

  await page.setViewportSize({ width: 390, height: 844 });
  await rich.getByText("Portfolio", { exact: true }).dblclick({ position: { x: 24, y: 8 } });
  await expect(selection).toBeVisible();
  const bounds = await selection.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  await page.keyboard.press("Escape");
  await expect(selection).toHaveCount(0);
  // 使用列表后已有的空段落，避免依赖操作系统对 End 键的不同解释。
  await rich.locator(":scope > p").last().click({ position: { x: 3, y: 8 } });
  await page.getByRole("button", { name: "打开斜杠命令" }).click();
  const filter = page.getByRole("combobox", { name: "搜索插入命令" });
  await expect(filter).toBeFocused();
  await filter.fill("分割线");
  await expect(page.getByRole("option", { name: "分割线" })).toBeVisible();
  await filter.press("Enter");
  await expect(rich.locator("hr")).toHaveCount(1);
  await expect(rich).not.toContainText("分割线");
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  const paper = page.getByTestId("resume-paper");
  await expect(paper.locator("ol")).toHaveAttribute("type", "I");
  await expect(paper.locator("ol")).toHaveCSS("list-style-type", "upper-roman");
  await expect(paper.getByText("Portfolio", { exact: true })).toHaveCSS("font-family", /Georgia/);
  await expect.poll(async () => (await localLibrary(page)).resumes.find(({ id }) => id === resume.id)?.markdown).toContain('data-resume-list="I"');
  await page.reload();
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(rich.locator('[data-resume-font="serif"]')).toHaveText("Portfolio");
  await expect(list).toHaveAttribute("type", "I");

  // 手机选区仍可在高亮色板和共用取色器之间切换，并应用拖动得到的颜色。
  await rich.getByText("Portfolio", { exact: true }).dblclick({ position: { x: 24, y: 8 } });
  await selection.getByRole("button", { name: "高亮", exact: true }).click();
  const highlight = page.getByRole("group", { name: "文字颜色与高亮选择" });
  await highlight.getByRole("button", { name: "自定义高亮颜色" }).click();
  await expect(highlight.getByRole("slider", { name: "色相" })).toBeVisible();
  await highlight.getByRole("button", { name: "返回高亮色板" }).click();
  await highlight.getByRole("button", { name: "自定义高亮颜色" }).click();
  await highlight.getByRole("slider", { name: "色相" }).press("Home");
  await highlight.getByRole("button", { name: "应用", exact: true }).click();
  await expect(rich.locator("mark")).toHaveText("Portfolio");
  await expect(highlight).toHaveCount(0);
});

/** 验证全篇上下文、流式生成、浮层避让，以及用户应用前保留正文。 */
test("V2 选区 AI 支持续改、重试和应用", async ({ page }) => {
  const filler = "### 版式测试\n\n".repeat(12);
  const ordered = '7. <span data-resume-list="A"></span>首项保留\n8. 负责 **产品设计** 的改版';
  const resume = createResume("AI 选区验收", filler + "**Portfolio**\n\n第一行<br/>第二行\n\n下一段\n\n" + ordered + "\n\n" + filler + "跨章节参考信息");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await installAIStreamFixture(page);
  await page.route("**/api/platform/auth/session", (route) => route.fulfill({ json: { user: { id: "user", wallet: "0x1234", vip: false, admin: false } } }));
  await page.route("**/api/platform/status", (route) => route.fulfill({ json: { database: true, config: { ai: {
    polish: { enabled: true, name: "测试服务", inputLimit: 1000, revision: "a".repeat(64) },
  } } } }));
  const requests: unknown[] = [];
  await page.route("**/api/platform/ai", (route) => {
    requests.push(route.request().postDataJSON());
    // 结构化建议分两次抵达，先展示已收到的编号，其余位置保留原文。
    const updates = requests.length === 4 ? ["负责", "体验设计", "的改版"]
      : requests.length === 5 ? ["首行优化", "第二行优化", "下一节"]
      : requests.length === 6 ? ["首项保留", "负责", "源码已润色", "的改版"] : null;
    const fragments = updates?.map((text, id) => JSON.stringify({ id, text }));
    // 扩写按完整句子预览，数组结束前不能写入。
    const chunks = requests.length === 8 ? ['["整理改版需求。",', '"和测试同事核对交付记录。"]']
      : fragments && ["[" + fragments.slice(0, 2).join(",") + ",", fragments.slice(2).join(",") + "]"];
    if (chunks) return route.fulfill({
      contentType: "text/event-stream",
      headers: { "x-ai-stream-fixture": "1" },
      body: [
        ...chunks.map((text) => ({ type: "delta", text })),
        { type: "done" },
      ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""),
    });
    if (requests.length >= 9) return route.fulfill({ json: { text: JSON.stringify(["维护验收记录。"]) } });
    if (requests.length === 7) return route.fulfill({ json: { text: "源码已润色" } });
    return route.fulfill({ json: { text: requests.length === 1 ? "作品汇总" : "代表作品" } });
  });
  await page.setViewportSize({ width: 1440, height: 620 });
  await page.goto("/editor/" + resume.id);
  // 源码首行已经在格式栏下方，真实鼠标拖选后仍应显示选区工具。
  const firstSource = page.getByTestId("markdown-source");
  await firstSource.waitFor({ timeout: 15_000 });
  await dragAIText(page, firstSource.locator(".cm-line").first(), "版式测试");
  const firstSourceToolbar = page.getByRole("toolbar", { name: "Markdown 选区操作工具栏" });
  await expect(firstSourceToolbar).toBeVisible();
  expect(requests).toHaveLength(0);
  await page.keyboard.press("Escape");
  // 源码选区只保留 AI 改进菜单，润色在菜单里可选。
  await selectSource(firstSource, "### 版式测试", 0);
  await expect(firstSourceToolbar.getByRole("button", { name: "润色", exact: true })).toHaveCount(0);
  await firstSourceToolbar.getByRole("button", { name: "改进选中文字" }).click();
  await expect(page.getByRole("menuitem", { name: "润色", exact: true })).toBeVisible();
  expect(requests).toHaveLength(0);
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const portfolio = rich.getByText("Portfolio", { exact: true });
  await portfolio.evaluate((item) => {
    // 让选区靠近底部，主菜单向上翻转，语气子菜单经过顶部格式栏。
    const scroll = item.closest(".rich-scroll")!;
    scroll.scrollTop += item.getBoundingClientRect().top - window.innerHeight * 0.68;
  });
  await portfolio.dblclick({ position: { x: 24, y: 8 } });
  await page.getByRole("button", { name: "改进选中文字" }).click();
  const toneMenu = page.getByRole("menuitem", { name: "调整语气" });
  await toneMenu.focus();
  await toneMenu.press("ArrowRight");
  const professional = page.getByRole("menuitem", { name: "专业", exact: true });
  const toolbar = page.getByRole("toolbar", { name: "可视化格式工具栏" });
  // 直接检测子菜单与顶部工具栏交叠处，避免 Playwright 点击时自动滚动绕过遮挡。
  const bar = (await toolbar.boundingBox())!;
  await expect.poll(() => professional.evaluate((item, bar) => {
    const menu = item.closest('[role="menu"]')!.getBoundingClientRect();
    const left = Math.max(menu.left, bar.x);
    const right = Math.min(menu.right, bar.x + bar.width);
    const top = Math.max(menu.top, bar.y);
    const bottom = Math.min(menu.bottom, bar.y + bar.height);
    if (left >= right || top >= bottom) return false;
    return item.closest('[role="menu"]')!.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
  }, bar)).toBe(true);
  await professional.click();
  const dialog = page.getByRole("dialog", { name: "调整语气 · 专业" });
  await expect(dialog).toBeVisible();
  expect(requests).toHaveLength(0);
  await dialog.getByRole("button", { name: "确认生成" }).click();
  await expect(dialog.getByText("作品汇总", { exact: true })).toBeVisible();
  expect(requests[0]).toMatchObject({ text: "Portfolio", consent: true, inline: { improvement: "tone", tone: "professional" } });
  await dialog.getByText("继续修改", { exact: true }).click();
  await dialog.getByRole("textbox", { name: "追加修改要求" }).fill("更简练");
  expect(requests).toHaveLength(1);
  await dialog.getByRole("button", { name: "发送追加要求" }).click();
  await expect(dialog.getByText("代表作品", { exact: true })).toBeVisible();
  expect(requests[1]).toMatchObject({ text: "Portfolio", consent: true, refinement: { suggestion: "作品汇总", instruction: "更简练" } });
  await dialog.getByRole("button", { name: "重试" }).click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests[2]).toEqual(requests[1]);
  await expect(rich).toContainText("Portfolio");
  await dialog.getByRole("button", { name: "应用到选区" }).click();
  await expect(rich.locator("strong").filter({ hasText: "代表作品" })).toHaveCount(1);

  // 第二项预览使用原字母编号，确认后只更新正文，第一项和列表结构保持原样。
  const list = rich.locator("ol");
  const item = list.locator("li").nth(1);
  await item.click();
  await item.evaluate((node) => {
    // 让列表项贴近工具栏，验证生成和变高后的对照面板均可操作。
    const pane = node.closest(".rich-scroll")!;
    const bar = pane.querySelector(".simple-editor-toolbar-row")!;
    pane.scrollTop += node.getBoundingClientRect().top - bar.getBoundingClientRect().bottom - 4;
  });
  await dragAIText(page, item.locator("p"), "负责 产品设计 的改版");
  const visualActions = page.getByRole("toolbar", { name: "选区操作工具栏", exact: true });
  await expect(visualActions.getByRole("button", { name: "润色", exact: true })).toHaveCount(0);
  await visualActions.getByRole("button", { name: "改进选中文字" }).click();
  await page.getByRole("menuitem", { name: "润色", exact: true }).click();
  const listDialog = page.getByRole("dialog", { name: "润色", exact: true });
  await expect(listDialog.getByText("发送的简历上下文")).toHaveCount(0);
  const confirmPolish = listDialog.getByRole("button", { name: "确认生成" });
  await expect(confirmPolish).toBeEnabled();
  expect(requests).toHaveLength(3);
  await confirmPolish.click();
  await expect(listDialog.getByLabel("正在生成的建议")).toContainText("体验设计");
  expect(requests).toHaveLength(4);
  expect(requests[3]).toMatchObject({ text: "负责 产品设计 的改版", context: expect.stringMatching(/代表作品[\s\S]*首项保留[\s\S]*跨章节参考信息/), inline: { improvement: "polish" }, consent: true });
  await expect(item).toHaveText("负责 产品设计 的改版");
  await expect(listDialog.getByRole("button", { name: "应用到选区" })).toHaveCount(0);
  await expectAIVisibleBelowToolbar(listDialog, toolbar, listDialog.getByRole("button", { name: "停止生成" }));
  await page.evaluate(() => window.dispatchEvent(new Event("ai-fixture-finish")));
  const originalList = listDialog.getByLabel("原文", { exact: true }).locator("ol");
  const listPreview = listDialog.getByLabel("AI 建议").locator("ol");
  await expect(originalList).toHaveAttribute("start", "8");
  await expect(originalList.locator("strong")).toHaveText("产品设计");
  await expect(listPreview).toHaveAttribute("start", "8");
  await expect(listPreview).toHaveCSS("list-style-type", "upper-alpha");
  await expect(listPreview.locator("li")).toHaveText("负责 体验设计 的改版");
  const originalListBox = (await originalList.boundingBox())!;
  const listPreviewBox = (await listPreview.boundingBox())!;
  expect(listPreviewBox.x).toBeGreaterThanOrEqual(originalListBox.x + originalListBox.width);
  await expect(listDialog.getByRole("button", { name: "插入下方" })).toHaveCount(0);
  await expect(item).toHaveText("负责 产品设计 的改版");
  const applyPolish = listDialog.getByRole("button", { name: "应用到选区" });
  await expectAIVisibleBelowToolbar(listDialog, toolbar, applyPolish);
  await applyPolish.click();
  await expect(list).toHaveAttribute("start", "7");
  await expect(list).toHaveCSS("list-style-type", "upper-alpha");
  await expect(list.locator("li")).toHaveText(["首项保留", "负责 体验设计 的改版"]);
  await expect(item.locator("strong")).toHaveText("体验设计");

  // 窄屏跨硬换行和段落均可润色，写回后保留两种换行边界。
  await page.setViewportSize({ width: 390, height: 844 });
  const firstParagraph = rich.locator("p").filter({ hasText: "第一行" });
  await firstParagraph.click();
  await rich.evaluate((element) => {
    const paragraphs = element.querySelectorAll("p");
    getSelection()?.setBaseAndExtent(paragraphs[1].firstChild!, 0, paragraphs[2].firstChild!, 3);
  });
  const improve = page.getByRole("button", { name: "改进选中文字" });
  await expect(improve.getByText("AI 改进")).toBeVisible();
  await improve.click();
  await page.getByRole("menuitem", { name: "润色", exact: true }).click();
  const crossDialog = page.getByRole("dialog", { name: "润色", exact: true });
  await crossDialog.getByRole("button", { name: "确认生成" }).click();
  await expect(crossDialog.getByLabel("正在生成的建议")).toContainText("首行优化");
  expect(requests[4]).toMatchObject({ selectionBlocks: [[{ id: 0, text: "第一行" }, { id: 1, text: "第二行" }], [{ id: 2, text: "下一段" }]] });
  await expect(firstParagraph.locator("br")).toHaveCount(1);
  await expect(rich.getByText("下一段", { exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("ai-fixture-finish")));
  await expect(crossDialog.getByLabel("AI 建议").locator("br")).toHaveCount(1);
  await crossDialog.getByRole("button", { name: "应用到选区" }).click();
  await expect(rich.locator("p").filter({ hasText: "首行优化" }).locator("br")).toHaveCount(1);
  await expect(rich.getByText("下一节", { exact: true })).toBeVisible();

  // 源码拖选可覆盖多行列表和粗体标记，应用只替换原来的文字片段。
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  const source = page.getByTestId("markdown-source");
  await selectSource(source, '7. <span data-resume-list="A"></span>首项保留\n8. 负责 **体验设计** 的改版', "selection");
  await page.getByRole("toolbar", { name: "Markdown 选区操作工具栏" })
    .getByRole("button", { name: "改进选中文字" }).click();
  await page.getByRole("menuitem", { name: "润色", exact: true }).click();
  const sourceDialog = page.getByRole("dialog", { name: "润色" });
  await expect(sourceDialog.getByText("发送的简历上下文")).toHaveCount(0);
  const confirmSource = sourceDialog.getByRole("button", { name: "确认生成" });
  await expect(confirmSource).toBeEnabled();
  expect(requests).toHaveLength(5);
  await confirmSource.click();
  await expect.poll(() => requests.length).toBe(6);
  await expect(sourceDialog.getByLabel("正在生成的建议")).toContainText("首项保留");
  await expect.poll(() => sourceValue(source)).toContain("8. 负责 **体验设计** 的改版");
  await page.evaluate(() => window.dispatchEvent(new Event("ai-fixture-finish")));
  const originalSource = sourceDialog.getByLabel("原文", { exact: true });
  await expect(originalSource).toContainText("8. 负责 **体验设计** 的改版");
  await expect(sourceDialog.getByLabel("AI 建议")).toContainText("8. 负责 **源码已润色** 的改版");
  const originalBox = (await originalSource.boundingBox())!;
  const proposalBox = (await sourceDialog.getByLabel("AI 建议").boundingBox())!;
  expect(proposalBox.y).toBeGreaterThanOrEqual(originalBox.y + originalBox.height);
  const applySource = sourceDialog.getByRole("button", { name: "应用到选区" });
  await expectAIVisibleBelowToolbar(sourceDialog, page.getByRole("toolbar", { name: "Markdown 格式工具栏" }), applySource);
  await applySource.click();
  expect(requests[5]).toMatchObject({ context: expect.stringContaining("跨章节参考信息"), selectionBlocks: [[{ id: 0, text: "首项保留" }], [{ id: 1, text: "负责" }, { id: 2, text: "体验设计" }, { id: 3, text: "的改版" }]] });
  await expect.poll(() => sourceValue(source)).toContain("首行优化<br/>第二行优化");
  await expect.poll(() => sourceValue(source)).toContain('7. <span data-resume-list="A"></span>首项保留\n8. 负责 **源码已润色** 的改版');

  // 模型只复述原选区时显示明确状态，禁用写回入口。
  await selectSource(source, "源码已润色", "selection");
  await page.getByRole("toolbar", { name: "Markdown 选区操作工具栏" })
    .getByRole("button", { name: "改进选中文字" }).click();
  await page.getByRole("menuitem", { name: "润色", exact: true }).click();
  await confirmSource.click();
  await expect(sourceDialog.getByRole("status")).toHaveText("这次润色没有修改文字。");
  await expect(sourceDialog.getByRole("button", { name: "应用到选区" })).toBeDisabled();
  await sourceDialog.getByRole("button", { name: "舍弃" }).click();

  // 窄屏源码扩写在实际编号下预览和应用新增列表项。
  await selectSource(source, "源码已润色", "selection");
  await page.getByRole("toolbar", { name: "Markdown 选区操作工具栏" })
    .getByRole("button", { name: "改进选中文字" }).click();
  await page.getByRole("menuitem", { name: "扩写", exact: true }).click();
  const expansionDialog = page.getByRole("dialog", { name: "扩写", exact: true });
  await expect(expansionDialog.getByText("发送的简历上下文")).toHaveCount(0);
  await expansionDialog.getByRole("button", { name: "确认生成" }).click();
  const applyExpansion = expansionDialog.getByRole("button", { name: "应用到选区" });
  const expansionPreview = expansionDialog.getByLabel("AI 建议");
  await expect(expansionDialog.getByLabel("正在生成的建议")).toContainText("9. 整理改版需求。");
  await expect(applyExpansion).toHaveCount(0);
  expect(requests[7]).toMatchObject({ text: "源码已润色", context: expect.stringContaining("跨章节参考信息"), inline: { improvement: "expand" } });
  await page.evaluate(() => window.dispatchEvent(new Event("ai-fixture-finish")));
  await expect(expansionDialog.getByLabel("原文", { exact: true })).toContainText("源码已润色");
  await expect(expansionPreview).toContainText("9. 整理改版需求。");
  await expect(expansionPreview).toContainText("10. 和测试同事核对交付记录。");
  expect(await sourceValue(source)).not.toContain("整理改版需求。");
  await applyExpansion.click();
  await expect.poll(() => sourceValue(source)).toContain("8. 负责 **源码已润色** 的改版\n9. 整理改版需求。\n10. 和测试同事核对交付记录。");

  // 桌面可视化扩写使用同一协议，并以一次编辑事务追加句子。
  await page.setViewportSize({ width: 1440, height: 750 });
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const newItem = list.locator("li").nth(2);
  await newItem.scrollIntoViewIfNeeded();
  await dragAIText(page, newItem.locator("p"), "整理改版需求");
  await visualActions.getByRole("button", { name: "改进选中文字" }).click();
  await page.getByRole("menuitem", { name: "扩写", exact: true }).click();
  await expansionDialog.getByRole("button", { name: "确认生成" }).click();
  await expect(expansionPreview.locator("ol")).toHaveAttribute("start", "9");
  await expect(expansionPreview.locator("ol")).toHaveCSS("list-style-type", "upper-alpha");
  await expect(expansionPreview.locator("li")).toHaveText(["整理改版需求。", "维护验收记录。"]);
  await applyExpansion.click();
  await expect(list.locator("li")).toHaveText(["首项保留", "负责 源码已润色 的改版", "整理改版需求。", "维护验收记录。", "和测试同事核对交付记录。"]);
  await expect(item.locator("strong")).toHaveText("源码已润色");
});

/** 用实际鼠标拖选触发编辑器的原生选区事件；DOM Range 只用于读取坐标。 */
async function dragAIText(page: Page, line: Locator, text: string) {
  await expect(line).toBeVisible();
  const [start, end] = await line.evaluate((element, value) => {
    const first = element.textContent?.indexOf(value) ?? -1;
    if (first < 0) throw new Error(`找不到待拖选的文字：${value}`);
    const last = first + value.length;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let offset = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const next = offset + (node.textContent?.length ?? 0);
      if (offset <= first && first < next) range.setStart(node, first - offset);
      if (offset < last && last <= next) {
        range.setEnd(node, last - offset);
        const { left, right, top, height } = range.getBoundingClientRect();
        return [{ x: left + 1, y: top + height / 2 }, { x: right - 1, y: top + height / 2 }];
      }
      offset = next;
    }
    throw new Error(`无法定位待拖选文字的结束位置：${value}`);
  }, text);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
}

/** 按真实工具栏和按钮位置验收避让与层级，点击前直接检查命中结果。 */
async function expectAIVisibleBelowToolbar(panel: Locator, toolbar: Locator, action: Locator) {
  const bottom = await toolbar.evaluate((node) => node.closest(".simple-editor-toolbar-row")!.getBoundingClientRect().bottom);
  await expect.poll(() => panel.evaluate((node, edge) => node.getBoundingClientRect().top >= edge, bottom)).toBe(true);
  await expect.poll(() => action.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
}

/** 验证双模式切换、工具栏反馈，以及刷新后仍保留编辑结果。 */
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
  await page.goto("/editor/" + resume.id);

  const sourceToolbar = page.getByRole("toolbar", { name: "Markdown 格式工具栏" });
  const sourceItalic = sourceToolbar.getByRole("button", { name: "斜体", exact: true });
  // 同一按钮在悬停前后应有区别，避免把默认灰底误认成悬停。
  const transparent = /^rgba\(\d+, \d+, \d+, 0\)$/;
  await expect(sourceItalic).toHaveCSS("background-color", transparent);
  await sourceItalic.hover();
  await expect(sourceItalic).toHaveCSS("background-color", "rgb(240, 241, 243)");
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await expect(
    // 两种模式各有一条工具栏，这里验证当前可视化模式。
    page.getByRole("toolbar", { name: "可视化格式工具栏", exact: true }),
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
    page.getByRole("toolbar", { name: "Markdown 格式工具栏", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("markdown-source")).toContainText(
    "**V2 保留原有编辑能力。**",
  );
  // 源码工具栏用光标之前的标记判断状态，因此选区包含闭合的星号。
  await selectSource(page.getByTestId("markdown-source"), "**V2 保留原有编辑能力。**");
  const sourceBold = sourceToolbar.getByRole("button", { name: "粗体", exact: true });
  await expect(sourceBold).toHaveCSS("background-color", "rgb(240, 241, 243)");
  await expect(sourceItalic).toHaveCSS("background-color", transparent);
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

/** 验证面板关闭时不依赖样式隐藏，重新打开时仍能恢复查询。 */
test("V2 查找面板只在打开时渲染", async ({ page }) => {
  const resume = createResume("查找面板验收", "# 林墨\n\n负责体验设计。");
  await page.addInitScript((value) => {
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({ version: 1, history: {}, resumes: [value] }),
    );
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();

  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const trigger = page.getByRole("button", { name: "查找和替换", exact: true });
  const panel = page.locator('.tiptap-search-replace[role="dialog"]');
  const query = panel.getByRole("textbox", { name: "查找", exact: true });
  await expect(rich).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  // 直接检查 DOM，防止开发环境样式重新加载时把关闭的面板露出来。
  await expect(panel).toHaveCount(0);

  await trigger.click();
  await expect(query).toBeFocused();
  await query.fill("体验");
  await query.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // 在窄屏正文中重新打开并查看保留的关键词。测试项目模拟 Windows，使用 Ctrl+F。
  await page.setViewportSize({ width: 390, height: 844 });
  await rich.press("Control+f");
  await expect(query).toBeFocused();
  await expect(query).toHaveValue("体验");
  await panel.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(panel).toHaveCount(0);
});

/** 验证右侧目录定位，以及两种模式的顶部章节标签都不显示高亮标记。 */
test("V2 右侧目录显示章节短线并支持跳转", async ({ page }) => {
  const resume = createResume(
    "目录样式验收",
    "## 工作经历\n\n" + "负责体验设计。\n\n".repeat(35) +
      '## <mark data-resume-background="#fef9c3">阿斯顿</mark>\n\n学校经历。',
  );
  await page.addInitScript((value) => {
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({ version: 1, history: {}, resumes: [value] }),
    );
  }, resume);
  await page.goto("/editor/" + resume.id);
  const section = page.getByRole("navigation", { name: "简历章节导航" })
    .getByRole("button", { name: "阿斯顿", exact: true });
  await expect(section).toHaveText("阿斯顿");
  await page.getByRole("radio", { name: "可视化", exact: true }).click();

  const toc = page.getByRole("navigation", { name: "文档目录" });
  const trigger = toc.getByRole("button", { name: "文档目录" });
  // 短线是空元素，目录仍在 DOM 里时也可能因缺失样式而看不见。
  await expect(toc.locator(".simple-toc-mark").first()).toHaveCSS("height", "2px");
  await trigger.hover();
  await toc.getByRole("button", { name: "阿斯顿", exact: true }).click();
  const heading = page.getByRole("textbox", { name: "可视化简历编辑区" })
    .getByRole("heading", { name: "阿斯顿", exact: true });
  await expect(heading).toBeInViewport();
  await heading.click();
  await expect(section).toHaveText("阿斯顿");
  await expect(section).toHaveAttribute("aria-current", "location");
  await expect(heading.locator("mark")).toHaveText("阿斯顿");
});

for (const touch of [false, true]) {
  test.describe(touch ? "触屏块拖动" : "鼠标块拖动", () => {
    test.use(touch ? { hasTouch: true, viewport: { width: 390, height: 844 } } : {});

    /** 从六点手柄移动已有背景色的段落，验证拖影、落点和松手后的节点选区。 */
    test("六点手柄拖动预览并保留整块选区", async ({ page }) => {
      const resume = createResume("块拖动验收", "第一段\n\n<mark data-resume-background=\"#ffe066\">有色段落</mark>\n\n最后一段");
      await page.addInitScript(value => {
        localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
      }, resume);
      await page.goto("/editor/" + resume.id);
      await page.getByRole("radio", { name: "可视化", exact: true }).click();
      const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
      const source = rich.locator("p").filter({ hasText: "有色段落" });
      const target = rich.getByText("第一段", { exact: true });
      // 编辑器 DOM 用 data-color 表示原稿中 data-resume-background 保存的颜色。
      await expect(source.locator("mark")).toHaveAttribute("data-color", "#ffe066");
      if (touch) await source.tap();
      else await source.hover();
      const handle = page.getByRole("button", { name: "块操作", exact: true });
      await expect(handle).toBeVisible();
      const from = (await handle.boundingBox())!;
      const to = (await target.boundingBox())!;
      const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
      const end = { x: to.x + 12, y: to.y + 3 };
      const cdp = await page.context().newCDPSession(page);
      if (touch) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [end] });
      } else {
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(end.x, end.y, { steps: 5 });
      }
      await expect(page.locator(".simple-block-drag-preview")).toHaveText("有色段落");
      await expect(page.locator(".simple-block-drop-line")).toBeVisible();
      if (touch) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      else await page.mouse.up();
      await expect(rich.locator("p").first()).toHaveText("有色段落");
      await expect(source).toHaveClass(/ProseMirror-selectednode/);
      await expect(source.locator("mark")).toHaveAttribute("data-color", "#ffe066");
      await expect(page.locator(".simple-block-drag-preview, .simple-block-drop-line")).toHaveCount(0);
      await target.click();
      await expect(source).not.toHaveClass(/ProseMirror-selectednode/);
    });
  });
}

/** 章内的六点手柄双击高亮整章，拖放后正文、子标题和预览一起排序。 */
test("双击六点手柄可选中并拖动整章", async ({ page }) => {
  const resume = createResume(
    "章节拖放",
    "# 林墨\n\n## 工作经历\n\n**工程交付**\n\n### 相关职责\n\n测试并发布。\n\n## 项目经验\n\n负责系统重构。\n",
  );
  await page.addInitScript((document) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [document] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByLabel("可视化简历编辑区");
  const handle = page.getByRole("button", { name: "块操作", exact: true });
  const source = rich.getByText("工程交付", { exact: true });
  const target = rich.getByText("负责系统重构。", { exact: true });
  await source.hover();
  await handle.dblclick();
  await expect(rich.locator(".simple-chapter-selected")).toHaveText([
    "工作经历", "工程交付", "相关职责", "测试并发布。",
  ]);
  await expect(page.getByRole("menu")).toHaveCount(0);
  const grip = (await handle.boundingBox())!;
  const destination = (await target.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(destination.x + 20, destination.y + destination.height - 1, { steps: 8 });
  await expect(page.locator(".simple-block-drag-preview")).toContainText("测试并发布。");
  await expect(page.locator(".simple-block-drop-line")).toBeVisible();
  await page.mouse.up();
  await expect(rich.locator("h2")).toHaveText(["项目经验", "工作经历"]);
  await expect(rich.locator(".simple-chapter-selected strong")).toHaveText("工程交付");
  await expect(page.getByTestId("resume-paper")).toContainText(/项目经验.*工作经历.*相关职责/s);
  await page.keyboard.press("Escape");
  await expect(rich.locator(".simple-chapter-selected")).toHaveCount(0);
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  // 读取 CodeMirror 的实际文本，验证章节结构和行间空白都保留。
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toMatch(
    /## 项目经验\s+负责系统重构。\s+## 工作经历\s+\*\*工程交付\*\*\s+### 相关职责/,
  );
});

/** 顶层章节可通过可视化六点手柄整章放入双栏的空栏。 */
test("V2 可视化编辑器可将整章拖入双栏", async ({ page }) => {
  const resume = createResume("章节拖入双栏", [
    "## 工作经历", "工作正文", "## 个人优势", "优势正文", "::: columns",
    "::: column-left", "## 技能", "技能正文", "::: column-right", "", "::: end-columns",
  ].join("\n\n"));
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();

  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const source = rich.getByText("优势正文", { exact: true });
  const handle = page.getByRole("button", { name: "块操作", exact: true });
  const right = rich.locator(':scope > [data-columns="true"] > [data-column="right"]');
  await source.hover();
  await handle.dblclick();
  await expect(rich.locator(".simple-chapter-selected")).toHaveText(["个人优势", "优势正文"]);

  const from = (await handle.boundingBox())!;
  const to = (await right.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await expect(page.locator(".simple-block-drop-line")).toHaveAttribute("data-editor-layout-drop", "right");
  await page.mouse.up();

  await expect(rich.locator(":scope > h2")).toHaveText("工作经历");
  await expect(right.locator("h2")).toHaveText(["个人优势"]);
  await expect(right.getByText("优势正文", { exact: true })).toBeVisible();
  await expect(rich.locator('[data-column="left"] h2')).toHaveText("技能");
  await expect(page.getByTestId("resume-paper").locator(".resume-two-column h2")).toHaveText(["技能", "个人优势"]);
});

/** 栏内整章保留六点操作，且能从顶部章节栏和浮动目录定位、排序与添加。 */
test("V2 双栏内可用菜单和双击选中整章", async ({ page }) => {
  const resume = createResume("栏内整章", [
    "## 栏外章节", "栏外正文", "::: columns", "::: column-left",
    "## 左栏章节", "左栏正文", "::: column-right",
    "## 右栏第一章", "右栏内容甲", "## 右栏第二章", "右栏内容乙", "::: end-columns",
  ].join("\n\n"));
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const right = rich.locator('[data-column="right"]');
  await expect(rich.locator(":scope > h2")).toHaveText("栏外章节");
  const selected = rich.locator(".simple-chapter-selected");
  const heading = right.getByRole("heading", { name: "右栏第一章" });
  const grip = page.getByRole("button", { name: "块操作", exact: true });
  await heading.hover();
  await grip.click();
  await page.getByRole("menuitem", { name: "选中整章", exact: true }).click();
  await expect(selected).toHaveText(["右栏第一章", "右栏内容甲"]);
  await page.keyboard.press("Escape");
  await expect(selected).toHaveCount(0);

  await right.getByText("右栏内容甲").hover();
  await grip.dblclick();
  await expect(selected).toHaveText(["右栏第一章", "右栏内容甲"]);
  const from = (await grip.boundingBox())!;
  const to = (await right.getByText("右栏内容乙").boundingBox())!;
  const toolbar = page.getByRole("toolbar", { name: "可视化格式工具栏" }).locator("..");
  const toolbarBounds = (await toolbar.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, toolbarBounds.y + toolbarBounds.height / 2, { steps: 8 });
  const chapterPreview = page.locator(".simple-block-drag-preview");
  await expect(chapterPreview).toContainText("右栏第一章");
  await expect.poll(async () => (await chapterPreview.boundingBox())!.y).toBeGreaterThanOrEqual(toolbarBounds.y + toolbarBounds.height);
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await expect(page.locator(".simple-block-drop-line")).toBeVisible();
  await page.mouse.up();
  await expect(right.locator("h2")).toHaveText(["右栏第二章", "右栏第一章"]);
  await expect(selected).toHaveText(["右栏第一章", "右栏内容甲"]);
  await expect(page.getByTestId("resume-paper").locator(".resume-two-column h2")).toHaveText(["左栏章节", "右栏第二章", "右栏第一章"]);

  const navigation = page.getByRole("navigation", { name: "简历章节导航" });
  const first = navigation.getByRole("button", { name: "右栏第一章", exact: true });
  await first.click();
  await expect(first).toHaveAttribute("aria-current", "location");
  await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe("右栏第一章");

  const toc = page.getByRole("navigation", { name: "文档目录" });
  await toc.getByRole("button", { name: "文档目录" }).hover();
  await toc.getByRole("button", { name: "右栏第二章", exact: true }).click();
  await expect(right.getByRole("heading", { name: "右栏第二章" })).toBeInViewport();
  await navigation.getByRole("button", { name: "上移当前章节" }).click();
  await expect(right.locator("h2")).toHaveText(["右栏第一章", "右栏第二章"]);
  await expect(navigation.getByRole("button", { name: "上移当前章节" })).toBeDisabled();

  // 让顶部标签拖影实际与工具栏重叠，验证它是最上层的可见元素。
  const chipGrip = (await first.locator("[data-section-grip]").boundingBox())!;
  const chipToolbar = (await toolbar.boundingBox())!;
  await page.mouse.move(chipGrip.x + chipGrip.width / 2, chipGrip.y + chipGrip.height / 2);
  await page.mouse.down();
  await page.mouse.move(chipGrip.x + 34, chipToolbar.y - 10, { steps: 8 });
  const chipPreview = page.locator(".editor-section-drag-preview");
  await expect(chipPreview).toBeVisible();
  await expect.poll(() => chipPreview.evaluate((element) => {
    const toolbar = document.querySelector(".rich-scroll .simple-editor-toolbar-row")!.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    const x = bounds.left + 4;
    const y = bounds.top + 4;
    if (x < toolbar.left || x >= toolbar.right || y < toolbar.top || y >= toolbar.bottom) return false;
    element.style.pointerEvents = "auto";
    const hit = document.elementFromPoint(x, y);
    element.style.pointerEvents = "";
    return element.contains(hit);
  })).toBe(true);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(chipPreview).toHaveCount(0);

  // 从栏内最后一章添加，验证结束围栏之前能直接写入新章正文。
  await navigation.getByRole("button", { name: "右栏第二章", exact: true }).click();
  await navigation.getByRole("button", { name: "添加章节", exact: true }).click();
  await page.getByRole("dialog", { name: "添加章节" }).getByRole("button", { name: "荣誉奖项", exact: true }).click();
  await expect(rich).toBeFocused();
  await page.keyboard.insertText("新章正文");
  await expect(right.locator("h2")).toHaveText(["右栏第一章", "右栏第二章", "荣誉奖项"]);
  await expect(right.locator("p").last()).toHaveText("新章正文");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await first.click();
  const source = page.getByTestId("markdown-source");
  await expect.poll(async () => (await sourceSnapshot(source)).selected).toBe("## 右栏第一章");
  await expect.poll(() => sourceValue(source)).toMatch(/## 荣誉奖项\n\n新章正文\n::: end-columns/);
});

/** 验证桌面和手机的栏内左右布局各占一行，外层可拖动调宽。 */
test("V2 双栏内的左右布局固定换行并可整组拖动", async ({ page }) => {
  const digits = "2".repeat(30);
  const resume = createResume("栏内左右布局", "## 栏外章节\n\n::: columns-flow\n前文\n\n栏内正文\n::: end-columns-flow\n\n::: columns\n::: column-left\n独立左栏\n::: column-right\n" + digits + "\n\n::: left\n内左侧\n:::\n::: right\n内右侧123123123123123123123123123123123123123123123123123123123123\n:::\n::: end-columns\n\n::: left\n栏外左侧\n:::\n::: right\n栏外右侧\n:::");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const flow = rich.locator(":scope > [data-columns-flow]");
  await flow.getByText("前文", { exact: true }).hover();
  await page.getByRole("button", { name: "在此插入内容" }).click();
  await page.getByRole("option", { name: "左右布局", exact: true }).click();
  const left = flow.locator(':scope > [data-layout="left"]');
  const right = flow.locator(':scope > [data-layout="right"]');
  await expect(left).toContainText("左侧内容");
  await expect(right).toContainText("右侧内容");
  await expect(rich.locator(":scope > [data-layout]")).toHaveCount(2);
  const leftBox = (await left.boundingBox())!;
  const rightBox = (await right.boundingBox())!;
  expect(rightBox.y).toBeGreaterThanOrEqual(leftBox.y + leftBox.height);
  expect(rightBox.x).toBeCloseTo(leftBox.x, 0);
  expect(rightBox.width).toBeCloseTo(leftBox.width, 0);
  await expect(right).toHaveCSS("text-align", "right");
  const grip = left.getByRole("button", { name: "拖动左栏" });
  await grip.dblclick();
  await expect(flow.locator(".simple-layout-selected")).toHaveText(["左侧内容", "右侧内容"]);
  await expect(left).toHaveCSS("outline-color", "rgb(79, 110, 229)");
  await expect(right).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  // 在流排里调整整组顺序，两个布局块仍然相邻。
  const from = (await grip.boundingBox())!;
  const to = (await flow.getByText("栏内正文", { exact: true }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 2, { steps: 8 });
  await expect(page.locator(".simple-block-drop-line")).toBeVisible();
  await expect(page.locator(".simple-block-drag-preview")).not.toHaveClass(/simple-layout-drag-row/);
  await page.mouse.up();
  await expect(flow.locator(":scope > p + .simple-layout-left + .simple-layout-right")).toHaveCount(1);
  await expect.poll(() => left.evaluate((lane) => lane.previousElementSibling?.textContent)).toBe("栏内正文");

  const paper = page.getByTestId("resume-paper");
  const nestedRow = paper.locator(".resume-flow-columns > .resume-row");
  await expect(nestedRow.locator(":scope > div:not(.resume-column-resizer)")).toHaveText(["左侧内容", "右侧内容"]);
  // 纸面仍并排，栏内调宽不影响栏外布局的比例。
  const paperSides = nestedRow.locator(":scope > div:not(.resume-column-resizer)");
  const paperLeft = (await paperSides.first().boundingBox())!;
  const paperRight = (await paperSides.last().boundingBox())!;
  expect(paperRight.y).toBeCloseTo(paperLeft.y, 0);
  expect(paperRight.x).toBeGreaterThan(paperLeft.x + paperLeft.width);
  const nestedResize = nestedRow.getByRole("separator");
  const outerResize = paper.locator(".resume-row:not(.resume-embedded-row)").getByRole("separator");
  await expect(nestedResize).toHaveAttribute("aria-valuenow", "50");
  await nestedResize.press("ArrowRight");
  await expect(nestedResize).not.toHaveAttribute("aria-valuenow", "50");
  await expect(outerResize).toHaveAttribute("aria-valuenow", "50");

  // 普通正文双栏也能调比例，栏内未单独调过的左右布局仍然等宽。
  const double = paper.locator(".resume-two-column");
  const doubleResize = double.getByRole("separator", { name: "双栏比例", exact: true });
  const innerLayout = double.getByRole("separator", { name: "左右布局比例", exact: true });
  // 独立双栏与局部左右布局都采用同一枚短标记。
  await expect(paper.locator(".resume-flow-columns")).toHaveCSS("column-rule-style", "none");
  await expect(double.locator(':scope > [data-column="left"]')).toHaveCSS("border-right-width", "0px");
  for (const divider of [doubleResize, innerLayout]) {
    await expect.poll(() => divider.evaluate((handle) => {
      const marker = getComputedStyle(handle, "::after");
      return [marker.width, marker.height];
    })).toEqual(["3px", "18px"]);
  }
  await doubleResize.press("ArrowRight");
  await expect(doubleResize).toHaveAttribute("aria-valuenow", "51");
  await expect(innerLayout).toHaveAttribute("aria-valuenow", "50");

  // 正文与纸面使用同一比例，短把手位于实际的两栏边缘之间。
  const visualDouble = rich.locator(':scope > [data-columns="true"]');
  const visualDivider = visualDouble.getByRole("separator", { name: "可视化双栏比例" });
  const visualLanes = visualDouble.locator(":scope > [data-column]");
  await expect(visualDivider).toHaveAttribute("aria-valuenow", "51");
  await expect(visualLanes.first()).toHaveCSS("border-right-width", "0px");
  const leftLaneWidth = (await visualLanes.first().boundingBox())!.width;
  await visualDivider.press("ArrowRight");
  await expect(doubleResize).toHaveAttribute("aria-valuenow", "52");
  const [leftLane, rightLane, visualHandle] = await Promise.all([
    visualLanes.first().boundingBox(), visualLanes.last().boundingBox(), visualDivider.boundingBox(),
  ]);
  expect(leftLane!.width).toBeGreaterThan(leftLaneWidth);
  expect(visualHandle!.x + visualHandle!.width / 2).toBeCloseTo((leftLane!.x + leftLane!.width + rightLane!.x) / 2, 0);

  /** 读取右栏实际渲染的数字行，而非段落容器的尺寸。 */
  const digitLines = () => visualLanes.last().getByText(digits, { exact: true }).evaluate((paragraph) => {
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    return range.getClientRects().length;
  });
  expect(await digitLines()).toBe(1);

  // 按住手柄拖宽左栏，右栏正文应立即随栏位右移并换行。
  const startX = visualHandle!.x + visualHandle!.width / 2;
  const startY = visualHandle!.y + visualHandle!.height / 2;
  const distance = 0.22 * (leftLane!.width + rightLane!.width);
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + distance, startY, { steps: 5 });
  await expect(visualDivider).toHaveAttribute("aria-valuenow", "74");
  await expect.poll(digitLines).toBeGreaterThan(1);
  expect((await visualLanes.last().boundingBox())!.x).toBeGreaterThan(rightLane!.x + distance - 3);
  // 浏览器将虚线相对中间轨道的偏移解析为像素，确认拖动期间仍穿过手柄中心。
  const rule = await visualDouble.evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return {
      content: style.content,
      border: style.borderInlineStartStyle,
      centerOffset: Number.parseFloat(style.left) + Number.parseFloat(style.marginLeft)
        + Number.parseFloat(style.borderLeftWidth) / 2,
      track: style.gridColumnStart,
    };
  });
  expect(rule).toMatchObject({ content: '""', border: "dashed", track: "2" });
  const [draggedLeft, draggedHandle] = await Promise.all([visualLanes.first().boundingBox(), visualDivider.boundingBox()]);
  expect(draggedLeft!.x + draggedLeft!.width + rule.centerOffset).toBeCloseTo(draggedHandle!.x + draggedHandle!.width / 2, 0);
  await page.mouse.up();
  await expect(doubleResize).toHaveAttribute("aria-valuenow", "74");
  const [resizedLeft, resizedRight, resizedHandle] = await Promise.all([
    visualLanes.first().boundingBox(), visualLanes.last().boundingBox(), visualDivider.boundingBox(),
  ]);
  expect(resizedHandle!.x + resizedHandle!.width / 2).toBeCloseTo((resizedLeft!.x + resizedLeft!.width + resizedRight!.x) / 2, 0);

  // 双栏中的左右布局固定上下排列，顶层仍保留可拖动的栏缝。
  const visualRight = visualDouble.locator(':scope > [data-column="right"]');
  const innerLeft = visualRight.locator(':scope > .simple-layout-left');
  const innerRight = visualRight.locator(':scope > .simple-layout-right');
  const visualOuterDivider = rich.locator(":scope > .simple-layout-left")
    .getByRole("separator", { name: "可视化左右布局比例" });
  await expect(visualOuterDivider).toBeVisible();
  await expect(visualRight.getByRole("separator", { name: "可视化左右布局比例" })).toHaveCount(0);

  /** 确认两段各占一行，且都使用所属正文栏的完整宽度。 */
  async function expectStackedLayouts() {
    const [upper, lower] = await Promise.all([innerLeft.boundingBox(), innerRight.boundingBox()]);
    expect(lower!.y).toBeGreaterThanOrEqual(upper!.y + upper!.height);
    expect(lower!.x).toBeCloseTo(upper!.x, 0);
    expect(lower!.width).toBeCloseTo(upper!.width, 0);
    await expect.poll(() => innerRight.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  }

  await expectStackedLayouts();
  await expect(innerLayout).toHaveAttribute("aria-valuenow", "50");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectStackedLayouts();
  await expect(innerRight).toHaveCSS("text-align", "right");
  await expect.poll(() => innerRight.locator("p").evaluate((paragraph) => {
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    return range.getClientRects().length;
  })).toBeGreaterThan(1);

  // 手机正文常显手柄，拖动后的比例也同步到单独纸面。
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await expect(visualDivider).toHaveCSS("opacity", "1");
  await visualDivider.scrollIntoViewIfNeeded();
  const divider = (await visualDivider.boundingBox())!;
  const touch = { x: divider.x + divider.width / 2, y: divider.y + divider.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...touch, x: touch.x + 20 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(async () => Number(await visualDivider.getAttribute("aria-valuenow"))).toBeGreaterThan(74);
  const mobileRatio = await visualDivider.getAttribute("aria-valuenow");
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(doubleResize).toHaveAttribute("aria-valuenow", mobileRatio!);
});

for (const touch of [false, true]) {
  test.describe(touch ? "触屏左右布局拖放" : "鼠标左右布局拖放", () => {
    test.use(touch ? { hasTouch: true, viewport: { width: 390, height: 844 } } : {});

    /** 整组左右布局跨双栏移动时保持格式，并在原栏移空后保留空段落。 */
    test("V2 左右布局可整组拖进双栏再拖出", async ({ page }) => {
      const resume = createResume("布局整组进出双栏",
        "::: left\n**左侧内容**\n:::\n::: right\n右侧内容\n:::\n\n::: columns\n::: column-left\n栏内正文\n::: column-right\n\n::: end-columns\n\n栏外段落");
      await page.addInitScript((value) => {
        localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
      }, resume);
      await page.goto("/editor/" + resume.id);
      await page.getByRole("radio", { name: "可视化", exact: true }).click();
      const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
      const grip = rich.getByRole("button", { name: "拖动左栏", exact: true });
      const right = rich.locator(':scope > [data-columns] > [data-column="right"]');
      const paper = page.getByTestId("resume-paper");
      const cdp = touch ? await page.context().newCDPSession(page) : null;

      /** 从已选中的布局把手拖到当前目标，覆盖鼠标和真实触屏事件。 */
      async function dragLayout(destination: Locator) {
        const from = (await grip.boundingBox())!;
        const to = (await destination.boundingBox())!;
        const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
        const end = { x: to.x + to.width / 2, y: to.y + to.height - 3 };
        if (cdp) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [end] });
        } else {
          await page.mouse.move(start.x, start.y);
          await page.mouse.down();
          await page.mouse.move(end.x, end.y, { steps: 8 });
        }
        await expect(page.locator(".simple-block-drop-line")).toBeVisible();
        if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        else await page.mouse.up();
      }

      if (touch) {
        await grip.tap();
        await grip.tap();
      } else await grip.dblclick();
      await expect(rich.locator(".simple-layout-selected")).toHaveText(["左侧内容", "右侧内容"]);
      await dragLayout(right);
      await expect(right.locator(":scope > .simple-layout-selected")).toHaveText(["左侧内容", "右侧内容"]);
      await expect(right.locator("strong")).toHaveText("左侧内容");
      await expect(paper.locator(".resume-two-column .resume-row")).toHaveText("左侧内容右侧内容");
      await expect(right.locator(":scope > p")).toHaveCount(0);

      await dragLayout(rich.getByText("栏外段落", { exact: true }));
      await expect(rich.locator(":scope > .simple-layout-selected")).toHaveText(["左侧内容", "右侧内容"]);
      await expect(right.locator(":scope > p")).toHaveText([""]);
      await expect(paper.locator(".resume-two-column .resume-row")).toHaveCount(0);
      await expect(paper.locator(".resume-row strong")).toHaveText("左侧内容");
    });
  });
}

/** 纸面双栏操作写回可视化正文与 Markdown，同一块的格式和左右布局保持完整。 */
test("V2 纸面与可视化编辑共用独立双栏", async ({ page }) => {
  const markdown = [
    "## 双栏实例", "", "::: columns", "::: column-left", "**左栏正文**", "",
    "::: left", "甲内容", ":::", "::: right", "乙内容", ":::",
    "::: column-right", "::: end-columns",
  ].join("\n");
  const resume = createResume("纸面双栏联动", markdown);
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paper = page.getByTestId("resume-paper");
  const paperRight = paper.locator('.resume-two-column > [data-column="right"]');
  const richRight = rich.locator('[data-columns] > [data-column="right"]');
  const group = paper.getByRole("button", { name: "拖动整组左右布局", exact: true });
  const source = (await group.boundingBox())!;
  const destination = (await paperRight.boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(destination.x + destination.width / 2, destination.y + destination.height / 2, { steps: 8 });
  await expect(paperRight).toHaveAttribute("data-drop-highlight", "column");
  await page.mouse.up();
  await expect(richRight.locator(":scope > [data-layout]")).toHaveText(["甲内容", "乙内容"]);

  // 键盘换栏沿用纸面的 Enter 操作，保留源段落的加粗样式。
  await paper.getByRole("button", { name: "拖动**左栏正文**", exact: true }).press("Enter");
  await expect(richRight.locator(":scope > p > strong")).toHaveText("左栏正文");
  await expect(paperRight.locator("strong")).toHaveText("左栏正文");
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toMatch(
    /::: column-right\n::: left\n甲内容\n:::\s+::: right\n乙内容\n:::\s+\*\*左栏正文\*\*\n::: end-columns/,
  );

  // 窄屏切到纸面后仍可换栏，返回编辑即可看到同一结果。
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await paper.getByRole("button", { name: "拖动**左栏正文**", exact: true }).press("Enter");
  await expect(paper.locator('.resume-two-column > [data-column="left"] strong')).toHaveText("左栏正文");
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toContain("::: column-left\n**左栏正文**");
});

/** 右侧预览的整组把手覆盖左右两侧，也能把整组拖进空栏和拖回正文。 */
test("V2 纸面整组左右布局高亮并进出双栏", async ({ page }) => {
  const resume = createResume("纸面整组拖放", [
    "::: left", "**甲内容**", ":::", "::: right", "乙内容", ":::", "",
    "::: columns", "::: column-left", "左栏已有正文", "::: column-right", "::: end-columns", "", "栏外正文",
  ].join("\n"));
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paper = page.getByTestId("resume-paper");
  const row = paper.locator('[data-paper-drop="layout-group"]');
  const grip = row.getByRole("button", { name: "拖动整组左右布局", exact: true });
  const columns = paper.locator(".resume-two-column");
  const right = columns.locator(':scope > [data-column="right"]');
  const richRight = rich.locator(':scope > [data-columns] > [data-column="right"]');

  /** 直接操作纸面把手，并在松手前核对来源和目标高亮。 */
  async function moveGroup(destination: Locator, highlight: Locator, kind: "column" | "after") {
    await row.hover();
    const from = (await grip.boundingBox())!;
    const to = (await destination.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await expect(row).toHaveAttribute("data-paper-dragging", "");
    await expect(row).toHaveCSS("outline-style", "solid");
    await expect(row.locator(':scope > [data-paper-drop="row"]')).toHaveText(["甲内容", "乙内容"]);
    await expect(highlight).toHaveAttribute("data-drop-highlight", kind);
    await page.mouse.up();
  }

  await moveGroup(right, right, "column");
  await expect(richRight.locator(":scope > [data-layout]")).toHaveText(["甲内容", "乙内容"]);
  await expect(richRight.locator("strong")).toHaveText("甲内容");
  await expect(right.locator('[data-paper-drop="layout-group"]')).toHaveCount(1);

  await moveGroup(paper.getByText("栏外正文", { exact: true }), columns, "after");
  await expect(richRight.locator(":scope > p")).toHaveText([""]);
  await expect(rich.locator(":scope > [data-layout]")).toHaveText(["甲内容", "乙内容"]);
  await expect(row.locator("strong")).toHaveText("甲内容");
});

/** 页眉姓名和旧左右布局中的职位可直接拖进同一组独立双栏。 */
test("V2 纸面姓名和职位可分别拖进和拖出双栏", async ({ page }) => {
  const resume = createResume("姓名职位拖进双栏", [
    "# 林墨", "", "::: left", "**全栈工程师**", ":::", "::: right", "联系信息", ":::", "",
    "::: columns", "::: column-left", "::: column-right", "右栏正文", "::: end-columns", "",
    "## 工作经历", "", "工作正文",
  ].join("\n"));
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paper = page.getByTestId("resume-paper");
  const columns = paper.locator(".resume-two-column");
  const paperLeft = columns.locator(':scope > [data-column="left"]');
  const paperRight = columns.locator(':scope > [data-column="right"]');
  const rightBlock = paperRight.locator('[data-paper-drop="column-item"]', { hasText: "右栏正文" });

  /** 用真实指针拖放，检查空栏和正文块落点的提示。 */
  async function drag(from: Locator, to: Locator, highlight: "before" | "column") {
    const source = (await from.boundingBox())!;
    const x = source.x + source.width / 2;
    const y = source.y + source.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y);
    await expect(to).toBeVisible();
    const target = (await to.boundingBox())!;
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 4, { steps: 8 });
    await expect(to).toHaveAttribute("data-drop-highlight", highlight);
    await page.mouse.up();
  }

  await drag(paper.getByRole("button", { name: "拖动林墨", exact: true }), rightBlock, "before");
  await expect(paperRight.getByRole("heading", { level: 1, name: "林墨" })).toBeVisible();
  await drag(paper.getByRole("button", { name: "拖动**全栈工程师**", exact: true }), paperLeft, "column");
  await expect(paperLeft.locator("strong")).toHaveText("全栈工程师");
  await expect(paper.getByText("联系信息", { exact: true })).toBeVisible();
  await expect(rich.locator('[data-columns] > [data-column="right"] h1')).toHaveText("林墨");
  await expect(rich.locator('[data-columns] > [data-column="left"] strong')).toHaveText("全栈工程师");
  await expect(rich.locator(":scope > h2")).toHaveText("工作经历");
  await expect(rich.locator("h1")).toHaveCount(1);

  // 姓名移回原页眉，职位跟随同一纸面落点返回通栏，空左栏继续保留。
  const top = paper.locator('[data-paper-drop="header-lane"][data-drop-top]');
  await drag(paperRight.getByRole("button", { name: "拖动林墨", exact: true }), top, "column");
  await expect(rich.locator(":scope > h1")).toHaveText("林墨");
  await drag(paperLeft.getByRole("button", { name: "拖动**全栈工程师**", exact: true }), top, "column");
  await expect(rich.locator(":scope > p > strong")).toHaveText("全栈工程师");
  await expect(rich.locator('[data-columns] > [data-column="left"] p')).toHaveText([""]);
  await expect(paperRight.getByText("右栏正文", { exact: true })).toBeVisible();
  const work = paper.locator('[data-paper-drop="section"][data-drop-start]', { hasText: "工作正文" });
  await drag(paperRight.getByRole("button", { name: "拖动右栏正文", exact: true }), work, "before");
  await expect(rich.locator(":scope > p").filter({ hasText: "右栏正文" })).toHaveCount(1);
  await expect(rich.locator('[data-columns] > [data-column="right"] p')).toHaveText([""]);
});

/** 从右侧纸面首次拖章节换栏时，左侧创建可编辑双栏；反向换栏仍移动整章。 */
test("V2 从纸面拖章节创建同一组可编辑双栏", async ({ page }) => {
  const resume = createResume("从纸面创建双栏", "# 姓名\n\n## 工作经历\n\n工作正文\n\n## 专业技能\n\n**技能正文**");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paper = page.getByTestId("resume-paper");
  const main = paper.locator('[data-resume-column="main"]');
  const grip = paper.getByRole("button", { name: "拖动专业技能", exact: true });
  const start = (await grip.boundingBox())!;
  const target = (await main.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width * 0.84, start.y + start.height / 2, { steps: 8 });
  await expect(paper.locator("[data-paper-drop-virtual]")).toHaveAttribute("data-drop-highlight", "column");
  await page.mouse.up();

  const columns = rich.locator(':scope > [data-columns="true"]');
  const right = columns.locator('[data-column="right"]');
  await expect(columns.locator('[data-column="left"] h2')).toHaveText("工作经历");
  await expect(right.locator("h2")).toHaveText("专业技能");
  await expect(right.locator("strong")).toHaveText("技能正文");
  await expect(rich.locator(":scope > h1")).toHaveText("姓名");
  await expect(paper.locator('.resume-two-column [data-column="right"] strong')).toHaveText("技能正文");

  // 从纸面右栏放回左栏，标题和正文一起移动，左侧保留可继续填写的右栏。
  const from = (await grip.boundingBox())!;
  const to = (await paper.locator('.resume-two-column [data-column="left"]').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 3, { steps: 8 });
  await expect(paper.locator(".resume-two-column [data-drop-highlight]")).toBeVisible();
  await page.mouse.up();
  await expect(columns.locator('[data-column="left"] h2')).toHaveText(["工作经历", "专业技能"]);
  await expect(columns.locator('[data-column="left"] strong')).toHaveText("技能正文");
  await expect(right.locator(":scope > p")).toHaveText([""]);

  // 整章把手也能落在双栏外缘，标题和段落一起回到外层正文。
  const frame = paper.locator(".resume-two-column");
  const chapterGrip = (await grip.boundingBox())!;
  const frameBounds = (await frame.boundingBox())!;
  await page.mouse.move(chapterGrip.x + chapterGrip.width / 2, chapterGrip.y + chapterGrip.height / 2);
  await page.mouse.down();
  await page.mouse.move(frameBounds.x + frameBounds.width / 2, frameBounds.y + frameBounds.height * 0.8, { steps: 8 });
  await expect(frame).toHaveAttribute("data-drop-highlight", "after");
  await page.mouse.up();
  await expect(rich.locator(":scope > h2")).toHaveText("专业技能");
  await expect(rich.locator(":scope > p > strong")).toHaveText("技能正文");
  await expect(columns.locator('[data-column="left"] h2')).toHaveText("工作经历");
});

/** 验证细线节点仍可见选中态，并可通过通用块手柄移动。 */
test("V2 分割线高亮并可拖动", async ({ page }) => {
  const resume = createResume("分割线拖动验收", "第一段\n\n---\n\n最后一段");
  await page.addInitScript(value => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const rule = rich.locator(":scope > hr");
  await expect(rule).toHaveCount(1);
  const focusColor = await rich.evaluate(element => getComputedStyle(element).caretColor);
  const ruleBounds = (await rule.boundingBox())!;
  // 命中可视细线偏上的透明区域，验证不必精确点中 1px 实线。
  await page.mouse.click(ruleBounds.x + ruleBounds.width / 2, ruleBounds.y + 4);
  await expect(rule).toHaveClass(/ProseMirror-selectednode/);
  await expect(rule).toHaveCSS("outline-width", "1px");
  await expect(rule).toHaveCSS("outline-color", focusColor);
  await rule.hover();
  const handle = page.getByRole("button", { name: "块操作", exact: true });
  await expect(handle).toBeVisible();
  await expect.poll(async () => {
    const ruleBox = (await rule.boundingBox())!;
    const handleBox = (await handle.boundingBox())!;
    return Math.abs((ruleBox.y + ruleBox.height / 2) - (handleBox.y + handleBox.height / 2));
  }).toBeLessThan(1);
  const from = (await handle.boundingBox())!;
  const to = (await rich.getByText("第一段", { exact: true }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 12, to.y + 2, { steps: 8 });
  await expect(page.locator(".simple-block-drag-preview")).toBeVisible();
  await expect(page.locator(".simple-block-drop-line")).toBeVisible();
  await page.mouse.up();
  await expect(rich.locator(":scope > hr").first()).toBeVisible();
  await expect(rich.locator(":scope > hr").first()).toHaveClass(/ProseMirror-selectednode/);
  expect(await rich.evaluate(root => {
    const ruleNode = root.querySelector(":scope > hr");
    const firstParagraph = [...root.children].find(element => element.textContent === "第一段");
    return !!ruleNode && !!firstParagraph && !!(ruleNode.compareDocumentPosition(firstParagraph) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);
});

/** 验证左右两边同步单元格选区，并对同一张表分别执行合并和拆分。 */
test("纸面表格与可视化正文双向高亮并调整结构", async ({ page }) => {
  const resume = createResume("纸面表格", "## 项目\n\n| 项目 | 职责 | 周期 |\n| --- | --- | ---: |\n| 官网 | 设计 | 2 周 |\n| 会员 | 开发 | 4 周 |");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paper = page.locator("#editor-paper");
  const leftOutline = page.locator(".simple-table-selection");
  const rightOutline = page.locator(".paper-table-selection");

  /** 同步高亮应围住所选单元格，允许表格边框造成少量像素差。 */
  async function expectOutlineAt(outline: Locator, cell: Locator) {
    await expect(outline).toBeVisible();
    await expect.poll(async () => {
      const box = (await outline.boundingBox())!;
      const target = (await cell.boundingBox())!;
      return Math.max(Math.abs(box.x - target.x), Math.abs(box.y - target.y));
    }).toBeLessThan(3);
  }

  await rich.getByRole("cell", { name: "设计", exact: true }).click();
  await expectOutlineAt(rightOutline, paper.getByRole("cell", { name: "设计", exact: true }));
  await expect(rightOutline).toHaveCSS("border-top-width", "2px");
  await expect(rightOutline).toHaveCSS("border-top-color", await rich.evaluate((node) => getComputedStyle(node).caretColor));
  // 框选两个单元格时，同一 AI 改进菜单仍然可访问。
  const design = (await rich.getByRole("cell", { name: "设计", exact: true }).boundingBox())!;
  const development = (await rich.getByRole("cell", { name: "开发", exact: true }).boundingBox())!;
  await page.mouse.move(design.x + design.width / 2, design.y + design.height / 2);
  await page.mouse.down();
  await page.mouse.move(development.x + development.width / 2, development.y + development.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(rich.locator(".selectedCell")).toHaveCount(2);
  await page.getByRole("button", { name: "改进选中文字" }).click();
  await expect(page.getByRole("menuitem", { name: "润色", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await paper.getByRole("cell", { name: "官网", exact: true }).click();
  await expectOutlineAt(leftOutline, rich.getByRole("cell", { name: "官网", exact: true }));
  await paper.getByRole("cell", { name: "开发", exact: true }).click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "预览单元格操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "合并选中单元格" }).click();
  const merged = rich.locator('td[colspan="2"][rowspan="2"]');
  const paperMerged = paper.locator('td[colspan="2"][rowspan="2"]');
  await expect(merged.locator("p")).toHaveText(["官网", "设计", "会员", "开发"]);
  await expect(paperMerged.locator("p")).toHaveText(["官网", "设计", "会员", "开发"]);
  await expectOutlineAt(rightOutline, paperMerged);

  await merged.getByText("官网", { exact: true }).click();
  await page.getByRole("button", { name: "单元格操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "拆分单元格" }).click();
  await expect(merged).toHaveCount(0);
  await expect(paperMerged).toHaveCount(0);

  await paper.getByRole("cell", { name: "4 周", exact: true }).hover();
  await page.getByRole("button", { name: "在预览表格底部添加一行" }).click();
  await expect(rich.getByRole("row")).toHaveCount(4);
  await expect(paper.getByRole("row")).toHaveCount(4);

  await paper.getByText("官网", { exact: true }).click();
  const resize = page.getByRole("separator", { name: "调整预览表格第 1 列宽" });
  await resize.press("ArrowRight");
  await expect(paper.locator("colgroup col")).toHaveCount(3);
  await expect(rich.locator("td[colwidth]").first()).toHaveCount(1);
  // 拖动后纸面和正文仍按同一组逻辑列宽渲染。
  const previous = await rich.locator("td[colwidth]").first().getAttribute("colwidth");
  const grip = (await resize.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 4);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 16, grip.y + 4, { steps: 4 });
  await page.mouse.up();
  await expect(rich.locator("td[colwidth]").first()).not.toHaveAttribute("colwidth", previous!);
});

test.describe("触屏表格", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  /** 触屏在预览中扩选并合并，切回可视化正文时保留合并后的选区。 */
  test("触屏可在纸面扩大表格选区并合并", async ({ page }) => {
    const resume = createResume("触屏表格", "| 项目 | 职责 |\n| --- | --- |\n| 甲 | 乙 |");
    await page.addInitScript((value) => {
      localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
    }, resume);
    await page.goto("/editor/" + resume.id);
    await page.getByRole("radio", { name: "可视化", exact: true }).tap();
    await page.getByRole("radio", { name: "预览", exact: true }).tap();
    const paper = page.locator("#editor-paper");
    const first = paper.getByRole("cell", { name: "甲", exact: true });
    await expect(first).toHaveAttribute("tabindex", "0");
    await first.tap();
    const menu = page.getByRole("button", { name: "预览单元格操作" });
    await menu.tap();
    const merge = page.getByRole("menuitem", { name: "合并选中单元格" });
    await expect(merge).toBeDisabled();
    await page.getByRole("menuitem", { name: "扩大单元格选区" }).tap();
    await page.getByRole("menuitem", { name: "向右选一列" }).tap();
    await menu.tap();
    await merge.tap();
    await expect(paper.locator('td[colspan="2"]')).toContainText("乙");
    await page.getByRole("radio", { name: "编辑", exact: true }).tap();
    const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
    await expect(rich.locator('td[colspan="2"].selectedCell')).toContainText("乙");
  });
});

/** 验证悬停另一格时输入框仍贴着光标，以及纸张预览保留表格对齐方式。 */
test("表格输入选框与行列悬停独立，选图时可就地对齐", async ({ page, baseURL }, testInfo) => {
  const image = new URL("/brand/folded-order.png", baseURL).href;
  const resume = createResume("表格与图片", `## 项目经历\n\n| 项目 | 岗位 | 周期 |\n| --- | --- | ---: |\n| 官网改版 | 交互设计 | 6 周 |\n| 会员服务 | 产品设计 | 8 周 |\n\n![项目图](${image} "moge:image:v1:left:200|项目示意图")`);
  await page.addInitScript(value => localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] })), resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const cell = rich.getByRole("cell", { name: "产品设计" });
  await cell.click();
  await rich.getByRole("columnheader", { name: "项目", exact: true }).hover();
  const outline = page.locator(".simple-table-selection");
  await expect(outline).toBeVisible();
  await expect(outline).toHaveCSS("border-top-width", "2px");
  // 读取正文实际光标颜色，主题调整后选框应同步变化。
  const focusColor = await rich.evaluate(element => getComputedStyle(element).caretColor);
  await expect(outline).toHaveCSS("border-top-color", focusColor);
  const origin = (await cell.boundingBox())!;
  await expect.poll(async () => Math.abs((await outline.boundingBox())!.x - origin.x)).toBeLessThan(2);
  const dot = page.getByRole("button", { name: "单元格操作", exact: true });
  await dot.hover();
  await expect(dot.locator("span.simple-table-cell-dots")).toHaveCSS("opacity", "1");
  await rich.locator(".tableWrapper").locator("..").screenshot({ path: testInfo.outputPath("table-edit.png") });
  await dot.click();
  await expect(page.getByRole("menu").last()).toBeVisible();
  await page.keyboard.press("Escape");
  // 窄屏复用同一正文，检查图片动作和纸张预览均可访问。
  await page.setViewportSize({ width: 390, height: 844 });
  const img = rich.getByAltText("项目图");
  await img.click();
  const tools = page.getByRole("group", { name: "正文图片操作" });
  await tools.getByRole("button", { name: "图片右对齐" }).click();
  await expect(tools.getByRole("button", { name: "图片右对齐" })).toHaveAttribute("aria-pressed", "true");
  const frame = rich.locator("[data-resize-wrapper]");
  // 选框移到会随图片旋转的媒体容器上。
  await expect(frame.locator("[data-resize-media]")).toHaveCSS("outline-width", "2px");
  await expect(frame.locator("[data-resize-media]")).toHaveCSS("outline-color", focusColor);
  // 右对齐时从左侧把手向内拖动，松手后宽度写回图片节点。
  const grip = (await frame.locator('[data-resize-handle="bottom-left"]').boundingBox())!;
  const before = (await img.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 40, grip.y + grip.height / 2, { steps: 4 });
  await page.mouse.up();
  const resized = (await img.boundingBox())!;
  expect(resized.width).toBeLessThan(before.width - 30);
  expect(resized.width / resized.height).toBeCloseTo(before.width / before.height, 1);
  await tools.getByRole("button", { name: "图片说明" }).click();
  const caption = rich.getByRole("textbox", { name: "图片说明" });
  await caption.fill("项目首页 | 设计稿");
  await caption.press("Enter");
  expect(Math.abs((await frame.boundingBox())!.width - resized.width)).toBeLessThan(2);
  await expect(rich.locator('[data-resize-container][data-node="image"]')).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.screenshot({ path: testInfo.outputPath("image-selected.png") });
  const download = page.waitForEvent("download");
  await tools.getByRole("button", { name: "下载图片" }).click();
  expect((await download).suggestedFilename()).toContain("简历图片");
  // 从图片本体拖到首个块前，检查原生插入线使用实际主题色和块阴影。
  const heading = (await rich.getByRole("heading", { name: "项目经历" }).boundingBox())!;
  await page.mouse.move(resized.x + resized.width / 2, resized.y + resized.height / 2);
  await page.mouse.down();
  await page.mouse.move(heading.x + 3, heading.y - 3, { steps: 12 });
  await page.mouse.move(heading.x + 4, heading.y - 3);
  const drop = page.locator(".simple-native-drop.prosemirror-dropcursor-block");
  await expect(drop).toBeVisible();
  expect(await drop.evaluate(el => getComputedStyle(el, "::after").boxShadow)).toContain(focusColor);
  await page.mouse.up();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  const paper = page.locator(".resume-paper:visible").first().getByRole("table");
  await expect(page.locator(".resume-paper:visible").first().getByRole("figure", { name: "项目首页 | 设计稿" })).toBeVisible();
  await expect(page.locator(".resume-paper:visible").first().getByAltText("项目图")).toHaveAttribute("width", String(Math.round(resized.width)));
  await expect(paper.getByRole("cell", { name: "6 周" })).toHaveCSS("text-align", "right");
  await expect(paper.getByRole("cell", { name: "产品设计" })).toHaveCSS("border-left-width", "0px");
  await paper.screenshot({ path: testInfo.outputPath("table-preview.png") });
  await testInfo.attach("纸张表格", { path: testInfo.outputPath("table-preview.png") });
  // 回到编辑态仍可使用原有删除操作。
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await img.click();
  await tools.getByRole("button", { name: "删除图片" }).click();
  await expect(img).toHaveCount(0);
});

/** 正文图片浮在下一段之上，可直接移动和任意旋转，方向与位置保存到纸面。 */
test("正文图片可衬于文字上方并旋转翻转", async ({ page, baseURL }) => {
  const src = new URL("/brand/folded-order.png", baseURL).href;
  const resume = createResume("图片方向", `# 林墨\n\n![项目图](${src} "moge:image:v1:center:140|原始标题")\n\n下一段正文`);
  await page.addInitScript((value) => {
    if (!localStorage.getItem("moge.library.v1")) {
      localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
    }
  }, resume);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/editor/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const image = rich.getByAltText("项目图");
  const next = rich.getByText("下一段正文", { exact: true });
  await image.click();
  const tools = page.getByRole("group", { name: "正文图片操作" });
  // 居中的窄图与工具栏横向重合，确保工具栏不会遮住左上折角。
  await rich.getByRole("button", { name: "从左上角自由旋转图片" }).click({ trial: true });
  const overlay = tools.getByRole("button", { name: "衬于文字上方" });
  await overlay.click();
  await expect(overlay).toHaveAttribute("aria-pressed", "true");
  const before = (await image.boundingBox())!;
  const text = (await next.boundingBox())!;
  expect(text.y).toBeLessThan(before.y + before.height);
  expect(await image.evaluate((element, y) => {
    const bounds = element.getBoundingClientRect();
    return element === document.elementFromPoint(bounds.left + 10, y + 3);
  }, text.y)).toBe(true);

  const transform = tools.getByRole("button", { name: "旋转与翻转图片" });
  await transform.click();
  await page.getByRole("menuitem", { name: "向右旋转 90°" }).click();
  await expect(image).toHaveCSS("rotate", "90deg");
  // 快捷操作完成后关闭菜单，并保留选图状态和菜单入口焦点。
  await expect(transform).toHaveAttribute("aria-expanded", "false");
  await expect(transform).toBeFocused();
  await transform.press("Enter");
  await page.getByRole("menuitem", { name: "水平翻转" }).click();
  await expect(image).toHaveCSS("scale", "1 -1");
  await expect(transform).toHaveAttribute("aria-expanded", "false");
  const frame = rich.locator("[data-resize-media]");
  expect((await frame.boundingBox())!.width).toBeCloseTo((await image.boundingBox())!.width, 0);

  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect.poll(() => sourceValue(page.getByTestId("markdown-source"))).toContain("moge:image:v3:center:140:0:1:90:10:|原始标题");
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  const paper = page.getByTestId("resume-paper");
  const previewImage = paper.locator(".resume-image-overlay").getByAltText("项目图");
  await expect(previewImage).toHaveCSS("rotate", "90deg");
  await expect(previewImage).toHaveCSS("scale", "1 -1");
  await expect(previewImage).toHaveAttribute("title", "原始标题");
  // 打印继续使用相同浮层与图片方向。
  await page.emulateMedia({ media: "print" });
  await expect(previewImage).toHaveCSS("rotate", "90deg");

  await page.emulateMedia({ media: "screen" });
  // 窄屏的预览页先切回编辑，再进入可视化模式。
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await image.scrollIntoViewIfNeeded();
  const anchored = (await image.boundingBox())!;
  const paragraph = (await next.boundingBox())!;
  await page.mouse.move(anchored.x + anchored.width / 2, anchored.y + anchored.height / 2);
  await page.mouse.down();
  await page.mouse.move(anchored.x + anchored.width / 2 + 42, anchored.y + anchored.height / 2 + 28, { steps: 8 });
  // 移动途中图片跟手，正文锚点不改变位置。
  const moving = (await image.boundingBox())!;
  expect(moving.x - anchored.x).toBeCloseTo(42, 0);
  expect(moving.y - anchored.y).toBeCloseTo(28, 0);
  expect((await next.boundingBox())!.y).toBeCloseTo(paragraph.y, 0);
  await page.mouse.up();

  // 两个小折角同时出现，右下角可以抓住并拖动。
  await expect(rich.getByRole("button", { name: "从左上角自由旋转图片" })).toBeVisible();
  const grip = rich.getByRole("button", { name: "从右下角自由旋转图片" });
  await expect(grip).toBeVisible();
  const corner = (await grip.boundingBox())!;
  const centerX = moving.x + moving.width / 2;
  const centerY = moving.y + moving.height / 2;
  const dx = corner.x + corner.width / 2 - centerX;
  const dy = corner.y + corner.height / 2 - centerY;
  const radians = 37 * Math.PI / 180;
  await page.mouse.move(centerX + dx, centerY + dy);
  await page.mouse.down();
  await page.mouse.move(centerX + dx * Math.cos(radians) - dy * Math.sin(radians),
    centerY + dx * Math.sin(radians) + dy * Math.cos(radians), { steps: 8 });
  await expect(frame).toHaveCSS("rotate", /3[6-8](?:\.\d+)?deg/);
  const turned = (await image.boundingBox())!;
  expect(turned.x + turned.width / 2).toBeCloseTo(centerX, 0);
  expect(turned.y + turned.height / 2).toBeCloseTo(centerY, 0);
  await page.mouse.up();

  await page.getByRole("radio", { name: "预览", exact: true }).click();
  const previewFrame = paper.locator(".resume-image-overlay .resume-image-quarter-turn");
  const previewWrapper = paper.locator(".resume-image-overlay .resume-captioned-image");
  await expect(previewFrame).toHaveCSS("rotate", /3[6-8](?:\.\d+)?deg/);
  await expect(previewWrapper).toHaveCSS("translate", "42px 28px");
  await page.reload();
  const previewMode = page.getByRole("radio", { name: "预览", exact: true });
  if (!(await previewMode.isChecked())) await previewMode.click();
  await expect(previewWrapper).toHaveCSS("translate", "42px 28px");
  await expect(previewFrame).toHaveCSS("rotate", /3[6-8](?:\.\d+)?deg/);
});

/** 用真实 V2 编辑器续写已分栏的文档，验证主栏继续流动并分页。 */
test("V2 继承模板分栏并自动分页", async ({ page }) => {
  test.setTimeout(90_000);
  const resume = createResume("模板分栏验收", "# 姓名\n\n## 工作经历\n\n第一段经历\n\n## 专业技能<!--resume:sidebar-->\n\n技能清单", { sidebarWidth: 37 });
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  const paper = page.getByTestId("resume-paper");
  const sidebar = paper.locator('[data-resume-column="sidebar"]');
  const main = paper.locator('[data-resume-column="main"]');
  await expect(sidebar.getByRole("heading", { name: "专业技能" })).toBeVisible();
  const pageCount = page.locator(".page-size-label:visible");
  await expect(pageCount).toContainText("· 1 页");
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByLabel("可视化简历编辑区");
  await rich.focus();
  // 定位到原经历段尾，避免点击时的滚动跟随让选区跳到页首。
  await rich.getByText("第一段经历", { exact: true }).evaluate((paragraph) =>
    getSelection()?.collapse(paragraph, paragraph.childNodes.length),
  );
  // 追加几段足够长的经历，触发真实纸面的换行与分页测量。
  for (let index = 1; index <= 4; index++) {
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(`补充经历 ${index} · ` + "与团队完成设计和交付，持续跟进多个阶段的验收。".repeat(24));
  }
  await expect(main).toContainText("补充经历 4");
  await expect(sidebar).toHaveText(/专业技能\s*技能清单/);
  await expect(pageCount).toContainText(/· [2-9] 页/);
});

/** 验证纸面每组章节双栏和局部双栏独立调整，并将比例保存到简历外观。 */
test("V2 纸面每组左右栏宽度独立保存", async ({ page }) => {
  const resume = createResume(
    "独立栏宽验收",
    [
      "# 姓名",
      "",
      "## 第一组经历",
      "第一组左栏内容。",
      "## 第一组技能<!--resume:sidebar-->",
      "第一组右栏内容。",
      "",
      "::: left",
      "局部布局一左栏。",
      ":::",
      "::: right",
      "局部布局一右栏。",
      ":::",
      "",
      "## 第二组经历",
      "第二组左栏内容。",
      "## 第二组技能<!--resume:sidebar-->",
      "第二组右栏内容。",
      "",
      "::: left",
      "局部布局二左栏。",
      ":::",
      "::: right",
      "局部布局二右栏。",
      ":::",
      "",
      "## 补充经历",
      ...Array.from({ length: 45 }, (_, index) => `补充经历 ${index + 1}。\n`),
    ].join("\n"),
  );
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  await page.getByRole("button", { name: "连续排版", exact: true }).click();

  const separators = page.locator(".resume-column-resizer");
  await expect(separators).toHaveCount(3);
  await expect.poll(() => separators.evaluateAll((items) => items.map((item) => Number(item.getAttribute("aria-valuenow"))))).toEqual([50, 50, 50]);
  await expect.poll(() => page.locator(".resume-row > div:nth-child(2)").first().evaluate((column) => getComputedStyle(column).textAlign)).toBe("right");
  const before = await separators.evaluateAll((items) => items.map((item) => Number(item.getAttribute("aria-valuenow"))));
  const first = (await separators.nth(0).boundingBox())!;
  const firstX = first.x + first.width / 2;
  const firstY = first.y + first.height / 2;
  await page.mouse.move(firstX, firstY);
  await page.mouse.down();
  await page.mouse.move(firstX + 35, firstY, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Number(await separators.nth(0).getAttribute("aria-valuenow"))).not.toBe(before[0]);
  const after = await separators.evaluateAll((items) => items.map((item) => Number(item.getAttribute("aria-valuenow"))));
  expect(after.slice(1)).toEqual(before.slice(1));

  // 顶层左右布局的分隔线只调整命中的这一组。
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const leftRow = rich.locator(":scope > .simple-layout-left").first();
  const rowDivider = leftRow.getByRole("separator", { name: "可视化左右布局比例" });
  await leftRow.hover();
  const rowBefore = (await leftRow.boundingBox())!;
  const rowHandle = (await rowDivider.boundingBox())!;
  const rowX = rowHandle.x + rowHandle.width / 2;
  const rowY = rowHandle.y + rowHandle.height / 2;
  await page.mouse.move(rowX, rowY);
  await page.mouse.down();
  await page.mouse.move(rowX + 36, rowY, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await leftRow.boundingBox())!.width).toBeGreaterThan(rowBefore.width + 30);
  const newRatio = await rowDivider.getAttribute("aria-valuenow");
  // 纸面先排章节栏再排局部内容，按正文定位对应布局，不依赖手柄的 DOM 顺序。
  const paperRow = page.getByTestId("resume-paper").locator(".resume-row").filter({ hasText: "局部布局一左栏。" })
    .getByRole("separator", { name: "左右布局比例" });
  await expect(paperRow).toHaveAttribute("aria-valuenow", newRatio!);
  const resized = await separators.evaluateAll((items) => items.map((item) => Number(item.getAttribute("aria-valuenow"))));
  expect(resized.filter((ratio, index) => ratio !== after[index])).toEqual([Number(newRatio)]);

  await page.reload();
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  const restored = await page.locator(".resume-column-resizer").evaluateAll((items) => items.map((item) => Number(item.getAttribute("aria-valuenow"))));
  expect(restored).toEqual(resized);

  // 分页副本的分隔条也能拖动，切回连续排版后保留新比例。
  await page.getByRole("button", { name: "分页预览", exact: true }).click();
  const pagedDivider = page.locator('[data-paged-column-resize="0"]').first();
  await expect(pagedDivider).toHaveAttribute("aria-valuenow", String(restored[0]));
  await pagedDivider.hover();
  const pagedBounds = (await pagedDivider.boundingBox())!;
  const pagedX = pagedBounds.x + pagedBounds.width / 2;
  const pagedY = pagedBounds.y + pagedBounds.height / 2;
  await page.mouse.move(pagedX, pagedY);
  await page.mouse.down();
  await page.mouse.move(pagedX - 24, pagedY, { steps: 4 });
  await page.mouse.up();
  await expect(pagedDivider).not.toHaveAttribute("aria-valuenow", String(restored[0]));
  const pagedRatio = await pagedDivider.getAttribute("aria-valuenow");
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  await expect(separators.first()).toHaveAttribute("aria-valuenow", pagedRatio!);
});

/** 源码先选中被碰到的完整围栏；可视化从栏内跨出时只移动光标。 */
test("V2 删除在排版边界保留结构，显式删除后可撤销", async ({ page }) => {
  const layout = "::: left\n左栏正文\n:::";
  const right = "::: right\n右栏正文\n:::";
  const parallel = '\`\`\`moge-parallel-v1\n{"items":["并排甲","并排乙"]}\n\`\`\`';
  const columns = "::: columns\n::: column-left\n双栏甲\n::: column-right\n双栏乙\n::: end-columns";
  const markdown = ["前段", layout, right, parallel, columns, "后段"].join("\n\n");
  const resume = createResume("排版删除验收", markdown);
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor/" + resume.id);
  const source = page.getByTestId("markdown-source");
  await selectSource(source, "::: left");
  await source.press("ArrowLeft");
  await page.keyboard.down("Delete");
  await expect.poll(async () => (await sourceSnapshot(source)).selected).toBe(layout);
  await page.keyboard.down("Delete");
  await page.keyboard.up("Delete");
  expect(await sourceValue(source)).toBe(markdown);
  await source.press("Delete");
  await expect.poll(() => sourceValue(source)).not.toContain("::: left");
  await source.press("ControlOrMeta+z");
  await expect.poll(() => sourceValue(source)).toBe(markdown);
  await selectSource(source, "moge-parallel-v1");
  await source.press("ArrowRight");
  await source.press("Delete");
  await expect.poll(async () => (await sourceSnapshot(source)).selected).toBe(parallel);
  await selectSource(source, "::: column-right");
  await source.press("ArrowLeft");
  await source.press("Delete");
  await expect.poll(async () => (await sourceSnapshot(source)).selected).toBe(columns);

  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const leftBlock = rich.locator("[data-layout=left]");
  const rightBlock = rich.locator("[data-layout=right]");
  /** 等原生光标位置进入 ProseMirror 选区后再模拟删除按键。 */
  async function placeCaret(paragraph: Locator, offset: number) {
    await paragraph.click();
    await paragraph.evaluate((element, offset) => getSelection()?.collapse(element.firstChild!, offset), offset);
    await expect.poll(() => paragraph.evaluate((element, offset) => {
      const editor = (element.closest(".tiptap") as TiptapEditorHTMLElement).editor;
      if (!editor) return false;
      const { $head, empty } = editor.state.selection;
      return empty && $head.depth > 0 && $head.parentOffset === offset && editor.view.nodeDOM($head.before()) === element;
    }, offset)).toBe(true);
  }

  await placeCaret(rightBlock.locator("p"), 0);
  await page.keyboard.press("Backspace");
  await expect(leftBlock).toHaveText("左栏正文");
  await expect(rightBlock).toHaveText("右栏正文");
  await expect.poll(() => leftBlock.evaluate((element) => element.contains(getSelection()?.focusNode ?? null))).toBe(true);
  await placeCaret(rich.getByText("前段", { exact: true }), 2);
  await page.keyboard.down("Delete");
  await expect(leftBlock).toHaveClass(/ProseMirror-selectednode/);
  await page.keyboard.down("Delete");
  await page.keyboard.up("Delete");
  await expect(leftBlock).toHaveClass(/ProseMirror-selectednode/);
  await page.keyboard.press("Delete");
  await expect(leftBlock).toHaveCount(0);
  await expect(rightBlock).toHaveText("右栏正文");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(leftBlock).toHaveText("左栏正文");

  // 并排格和独立双栏也保留各自的内容，删除键只跨到相邻文字位置。
  for (const [first, second] of [["并排甲", "并排乙"], ["双栏甲", "双栏乙"]]) {
    const origin = rich.getByText(first, { exact: true });
    const target = rich.getByText(second, { exact: true });
    await placeCaret(origin, first.length);
    await page.keyboard.press("Delete");
    await expect(origin).toBeVisible();
    await expect(target).toBeVisible();
    await expect.poll(() => target.evaluate((element) => element.contains(getSelection()?.focusNode ?? null))).toBe(true);
  }
});
