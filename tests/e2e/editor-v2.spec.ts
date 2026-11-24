import { expect, test, type Locator } from "@playwright/test";
import { localLibrary } from "./helpers/local-library";
import { selectSource, sourceValue } from "./helpers/markdown-source";
import { createResume } from "@/features/resume/model/model";

/** Markdown 硬换行、连续 Shift+Enter 和预览共用同一种可往返的语法。 */
test("V2 硬换行连续保留在预览和源码中", async ({ page }) => {
  const resume = createResume("换行验收", "第一行<br/><br/>第二行\n\n`<br/>`");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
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
  await page.goto("/editor-v2/" + resume.id);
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
  await expect(page.getByTestId("resume-paper").locator(".resume-row > div")).toHaveText(["第一行", "第二行"]);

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

/** 验证窄屏整行拖动和桌面整组插入，两个 Markdown 围栏始终相邻。 */
test("左右栏同排，栏内正文工具和整组操作互不覆盖", async ({ page }) => {
  const resume = createResume("布局拖动", "# 林墨\n\n::: left\n**左栏内容**\n:::\n::: right\n电话号码\n:::\n\n最后一段");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/editor-v2/" + resume.id);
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
  await page.goto("/editor-v2/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  const paper = page.getByTestId("resume-paper");
  const leftGrip = rich.getByRole("button", { name: "拖动左栏" });
  const rightGrip = rich.getByRole("button", { name: "拖动右栏" });
  const alignment = page.getByRole("toolbar", { name: "可视化格式工具栏" }).getByRole("button", { name: "对齐方式" });
  const paperRight = paper.getByText("右栏日期", { exact: true });
  const richRight = rich.getByText("右栏日期", { exact: true });
  const editorLane = '[data-layout="right"]';
  const paperLane = '.resume-row > div:last-child';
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

  // 不用手柄时，对齐也可以只作用于光标所在的右栏段落。
  await richRight.click({ position: { x: 10, y: 8 } });
  await expect(rightGrip).toHaveAttribute("aria-pressed", "false");
  await alignment.click();
  await page.getByRole("menuitem", { name: "右对齐", exact: true }).click();
  await expect(richRight).toHaveCSS("text-align", "right");
  await expect(paperRight).toHaveCSS("text-align", "right");
  expect((await readLaneAlignment(paperRight, paperLane)).textEnd).toBeCloseTo(0, 0);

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
  await page.goto("/editor-v2/" + resume.id);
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

/** 桌面和窄屏共同验证两个 AI 入口、发送边界、审核和插入；不调用真实模型。 */
test("V2 斜杠菜单就地续写和问 AI，支持停止", async ({ page }) => {
  const resume = createResume("斜杠验收", "负责编辑器的可用性测试。\n\n---");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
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
    return route.fulfill({ json: { text: input.writingMode === "ask" ? "用行动和结果说明贡献。" : "整理测试反馈并跟踪修复进度。" } });
  });
  await page.goto("/editor-v2/" + resume.id);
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
  await expect(continuation.getByRole("alert")).toContainText("已停止生成");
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
  await expect(ask).toContainText("用行动和结果说明贡献。");
  expect(requests[2]).toMatchObject({ writingMode: "ask", text: "怎么突出我的贡献？", consent: true, inline: { tone: "professional" } });
  await ask.getByRole("button", { name: "插入正文" }).click();
  await expect(rich).toContainText("用行动和结果说明贡献。");
});

/** 已有正文末尾可输入斜杠命令，执行时仅替换命令片段并保留前文。 */
test("V2 斜杠命令可在已有正文后触发", async ({ page }) => {
  const resume = createResume("正文后斜杠验收", "已有文字");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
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
  await page.goto("/editor-v2/" + resume.id);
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
});

/** 模拟平台请求，验证 AI 重试和续改均为显式提交，只有应用才改正文。 */
test("V2 选区 AI 支持续改、重试和应用", async ({ page }) => {
  const resume = createResume("AI 选区验收", "**Portfolio**");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.route("**/api/platform/auth/session", (route) => route.fulfill({ json: { user: { id: "user", wallet: "0x1234", vip: false, admin: false } } }));
  await page.route("**/api/platform/status", (route) => route.fulfill({ json: { database: true, config: { ai: {
    polish: { enabled: true, name: "测试服务", inputLimit: 1000, revision: "a".repeat(64) },
  } } } }));
  const requests: unknown[] = [];
  await page.route("**/api/platform/ai", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { text: requests.length === 1 ? "作品汇总" : "代表作品" } });
  });
  await page.goto("/editor-v2/" + resume.id);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await rich.getByText("Portfolio", { exact: true }).dblclick({ position: { x: 24, y: 8 } });
  await page.getByRole("button", { name: "改进选中文字" }).click();
  const toneMenu = page.getByRole("menuitem", { name: "调整语气" });
  await toneMenu.focus();
  await toneMenu.press("ArrowRight");
  await page.getByRole("menuitem", { name: "专业", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "调整语气 · 专业" });
  await expect(dialog).toBeVisible();
  expect(requests).toHaveLength(0);
  await dialog.getByRole("button", { name: "确认生成" }).click();
  await expect(dialog.getByText("作品汇总", { exact: true })).toBeVisible();
  expect(requests[0]).toMatchObject({ text: "Portfolio", consent: true, inline: { improvement: "tone", tone: "professional" } });
  await dialog.getByRole("textbox", { name: "追加修改要求" }).fill("更简练");
  expect(requests).toHaveLength(1);
  await dialog.getByRole("button", { name: "发送追加要求" }).click();
  await expect(dialog.getByText("代表作品", { exact: true })).toBeVisible();
  expect(requests[1]).toMatchObject({ text: "Portfolio", consent: true, refinement: { suggestion: "作品汇总", instruction: "更简练" } });
  await dialog.getByRole("button", { name: "重试" }).click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests[2]).toEqual(requests[1]);
  await expect(rich).toContainText("Portfolio");
  await dialog.getByRole("button", { name: "替换选区" }).click();
  await expect(rich.locator("strong")).toHaveText("代表作品");
});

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
  await page.goto("/editor-v2/" + resume.id);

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
  await page.goto("/editor-v2/" + resume.id);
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
  await page.goto("/editor-v2/" + resume.id);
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
      await page.goto("/editor-v2/" + resume.id);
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
  await page.goto("/editor-v2/" + resume.id);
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

/** 验证细线节点仍可见选中态，并可通过通用块手柄移动。 */
test("V2 分割线高亮并可拖动", async ({ page }) => {
  const resume = createResume("分割线拖动验收", "第一段\n\n---\n\n最后一段");
  await page.addInitScript(value => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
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

/** 验证悬停另一格时输入框仍贴着光标，以及纸张预览保留表格对齐方式。 */
test("表格输入选框与行列悬停独立，选图时可就地对齐", async ({ page, baseURL }, testInfo) => {
  const image = new URL("/brand/folded-order.png", baseURL).href;
  const resume = createResume("表格与图片", `## 项目经历\n\n| 项目 | 岗位 | 周期 |\n| --- | --- | ---: |\n| 官网改版 | 交互设计 | 6 周 |\n| 会员服务 | 产品设计 | 8 周 |\n\n![项目图](${image} "moge:image:v1:left:200|项目示意图")`);
  await page.addInitScript(value => localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] })), resume);
  await page.goto("/editor-v2/" + resume.id);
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
  const dot = page.getByRole("button", { name: "单元格操作" });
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
  await expect(frame).toHaveCSS("outline-width", "2px");
  await expect(frame).toHaveCSS("outline-color", focusColor);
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

/** 用真实 V2 编辑器续写已分栏的文档，验证主栏继续流动并分页。 */
test("V2 继承模板分栏并自动分页", async ({ page }) => {
  test.setTimeout(90_000);
  const resume = createResume("模板分栏验收", "# 姓名\n\n## 工作经历\n\n第一段经历\n\n## 专业技能<!--resume:sidebar-->\n\n技能清单", { sidebarWidth: 37 });
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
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
    ].join("\n"),
  );
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);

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

  await page.reload();
  const restored = await page.locator(".resume-column-resizer").evaluateAll((items) => items.map((item) => Number(item.getAttribute("aria-valuenow"))));
  expect(restored).toEqual(after);
});
