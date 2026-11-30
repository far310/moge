import {
  expect,
  sourceValue,
  sourceSnapshot,
  selectSource,
} from "./helpers/markdown-source";
import { test } from "@playwright/test";
import { Server } from "@hocuspocus/server";
import { createResume } from "@/features/resume/model/model";
import { formatSkillProgress } from "@/features/resume/markdown/skill-progress";
import { fromResume, project } from "@/features/editor/collaboration/content";
import * as Y from "yjs";

const longMarkdown =
  "# 林墨\n\n" +
  Array.from(
    { length: 80 },
    (_, i) => `第${i + 1}项经历：负责产品体验设计与项目交付。\n`,
  ).join("\n");

test("Markdown 工具栏格式操作保留光标、滚动和插入位置", async ({ page }) => {
  const resume = createResume("源码滚动测试", longMarkdown);
  await page.addInitScript((resume) => {
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({ version: 1, history: {}, resumes: [resume] }),
    );
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  const source = page.getByTestId("markdown-source");
  await expect(source).toBeVisible();
  const before = await selectSource(source, "第21项经历", 800);
  await page
    .getByRole("toolbar", { name: "Markdown 格式工具栏" })
    .getByRole("button", { name: "粗体", exact: true })
    .click();
  await expect(source).toHaveMarkdown(/\*\*第21项经历\*\*/);
  await expect
    .poll(async () => Math.abs((await sourceSnapshot(source)).scrollTop - 800))
    .toBeLessThan(2);
  expect(before).toBe(800);
  expect((await sourceSnapshot(source)).selected).toBe("第21项经历");
  await source.press("ControlOrMeta+z");
  await expect(source).toHaveMarkdown(longMarkdown);
  await source.press("ControlOrMeta+Shift+z");
  await expect(source).toHaveMarkdown(/\*\*第21项经历\*\*/);

  const originalSource = await source.elementHandle();
  const position = await sourceSnapshot(source);
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  expect(await originalSource!.evaluate((element) => element.isConnected)).toBe(
    true,
  );
  const restored = await sourceSnapshot(source);
  expect([restored.from, restored.to, restored.scrollTop]).toEqual([
    position.from,
    position.to,
    position.scrollTop,
  ]);
  // CodeMirror renders the visible lines rather than a DOM node for every line.
  expect(await source.locator(".cm-line").count()).toBeLessThan(
    longMarkdown.split("\n").length,
  );
  await expect(source.locator(".cm-line span").first()).toBeAttached();
});

/** 验证跨章节选区格式叠加、标记删除和手写 HTML 共用真实编辑入口。 */
test("Markdown 跨段格式、配对删除与静态 HTML", async ({ page }) => {
  const chapter = "## 代表项目\n\n- 项目内容";
  const html = 'HTML <kbd title="快捷键">Ctrl</kbd>\n\n<details><summary>更多信息</summary><p>项目附注</p></details>';
  const compact = "## 项目经验\n### ACP 智能视觉检测系统\n`React` `TypeScript` `Python` `OpenCV`\n"
    + "- 搭建可视化检测工作台，支持实时图像分析、结果标注和报表导出。\n"
    + "- 设计模块化数据处理流程，协助团队将人工复检时间减少 **60%**。\n"
    + "<div></div>\n## *<u>*<u>**教育背景**</u>*</u>*";
  const resume = createResume("Markdown 格式测试", "# 林墨\n\n" + chapter + "\n\n" + html + "\n\n" + compact);
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  const source = page.getByTestId("markdown-source");
  const toolbar = page.getByRole("toolbar", { name: "Markdown 格式工具栏" });
  await expect(source).toBeVisible();
  await selectSource(source, chapter);
  for (const label of ["粗体", "斜体", "下划线"]) {
    const button = toolbar.getByRole("button", { name: label, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    const selected = (await sourceSnapshot(source)).selected;
    expect(selected).toMatch(/^## .*代表项目.*\n\n- .*项目内容.*$/);
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  const colors = toolbar.getByRole("button", { name: "文字颜色和高亮", exact: true });
  await colors.click();
  await page.getByRole("button", { name: "蓝色", exact: true }).first().click();
  await colors.click();
  await page.getByRole("button", { name: "白色", exact: true }).click();
  const formattedChapter = (await sourceSnapshot(source)).selected;
  expect(formattedChapter).toMatch(/^## .*代表项目.*\n\n- .*项目内容.*<\/[^>]+>$/);
  // 重新选中已有章节时，工具栏应从源码恢复格式和颜色。
  await selectSource(source, "林墨");
  await expect(toolbar.getByRole("button", { name: "粗体", exact: true })).toHaveAttribute("aria-pressed", "false");
  await selectSource(source, formattedChapter);
  for (const label of ["粗体", "斜体", "下划线"]) {
    await expect(toolbar.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  await colors.click();
  await expect(page.getByRole("button", { name: "蓝色", exact: true }).first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "白色", exact: true })).toHaveAttribute("aria-pressed", "true");
  await colors.press("Escape");
  await expect(page.locator(".editor-section-chip").filter({ hasText: "教育背景" })).toHaveAttribute("aria-label", "教育背景");
  await expect(source).toHaveMarkdown(/## .*代表项目.*\n\n- .*项目内容/);
  const formatted = await sourceValue(source);
  const paper = page.getByTestId("resume-paper");
  const paperHeading = paper.locator("h2").filter({ hasText: "代表项目" });
  const paperItem = paper.locator("li").filter({ hasText: "项目内容" });
  for (const tag of ["strong", "em", "u", "mark"]) {
    await expect(paperHeading.locator(tag)).toHaveText("代表项目");
    await expect(paperItem.locator(tag)).toHaveText("项目内容");
  }
  await expect(paperHeading.locator("strong")).toHaveCSS("color", "rgb(37, 107, 152)");
  await expect(paperHeading.locator("mark")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(paper.locator("kbd")).toHaveText("Ctrl");
  await expect(paper.locator("summary")).toHaveText("更多信息");
  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const rich = page.locator(".rich-content");
  for (const tag of ["strong", "em", "u", "mark"]) {
    await expect(rich.locator("h2").filter({ hasText: "代表项目" }).locator(tag)).toHaveText("代表项目");
  }
  await expect(rich.locator("kbd")).toHaveText("Ctrl");
  await expect(rich.locator("summary")).toHaveText("更多信息");
  await expect(rich.locator("h3")).toHaveText("ACP 智能视觉检测系统");
  await expect(rich.locator("code").filter({ hasText: "OpenCV" })).toHaveCount(1);
  await expect(rich.locator("li strong").filter({ hasText: "60%" })).toHaveCount(1);
  await expect(rich.locator("h2").filter({ hasText: "教育背景" })).toHaveText("教育背景");
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  await expect(source).toHaveMarkdown(formatted);
  // 定位到项目高亮的结束标签，旧标题中的标记不参与删除。
  await selectSource(source, "</mark>");
  await source.press("ArrowLeft");
  await source.press("Delete");
  await expect(source).toHaveMarkdown(/^## (?!.*data-resume-background).*代表项目/m);
  await expect(paperHeading.locator("mark")).toHaveCount(0);
  await expect(paper.locator("li mark")).toHaveText("项目内容");
  await source.press("ControlOrMeta+z");
  await expect(source).toHaveMarkdown(formatted);
});

/** 验证带多种行内格式的标题在整行、反向和只选正文时均回显级别。 */
test("Markdown 选中带格式的二级标题时回显标题级别", async ({ page }) => {
  const title = "## <u>***教育背景***</u>";
  const resume = createResume("标题回显测试", "# 林墨\n\n" + title + "\n\n学校与专业");
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  const source = page.getByTestId("markdown-source");
  const toolbar = page.getByRole("toolbar", { name: "Markdown 格式工具栏" });
  const heading = toolbar.getByRole("button", { name: "标题", exact: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await selectSource(source, title + "\n");
  await expect(heading).toHaveAttribute("data-active-state", "on");
  await heading.click();
  await expect(page.getByRole("menuitem", { name: "标题 2", exact: true })).toHaveAttribute("data-active-state", "on");
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 1440, height: 1000 });
  await selectSource(source, "教育背景");
  await expect(heading).toHaveAttribute("data-active-state", "on");
  for (const label of ["粗体", "斜体", "下划线"]) {
    await expect(toolbar.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  // Shift+Home 将光标移到 ## 前，使选区方向反转。
  await source.press("ArrowRight");
  await source.press("End");
  await source.press("Shift+Home");
  await expect.poll(async () => (await sourceSnapshot(source)).selected).toBe(title);
  await expect(heading).toHaveAttribute("data-active-state", "on");
  await selectSource(source, "学校与专业");
  await expect(heading).toHaveAttribute("data-active-state", "off");
});

/** 回归已有高亮选区，以及字号菜单与粘性工具栏重叠时的鼠标交互。 */
test("已有章节高亮回显，浮动字号菜单勾号与文字同行", async ({ page }) => {
  const title = "## ==教育背景==";
  const chapter = title + "\n\n==学习经历==";
  const filler = "排版测试段落。\n\n".repeat(16);
  const resume = createResume(
    "选区样式测试",
    "# 林墨\n\n" + chapter + "\n\n未标记正文\n\n" + filler + "## 字号测试\n\n" + filler,
  );
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  const source = page.getByTestId("markdown-source");
  const colors = page.getByRole("toolbar", { name: "Markdown 格式工具栏" })
    .getByRole("button", { name: "文字颜色和高亮", exact: true });
  await selectSource(source, chapter + "\n\n未标记正文");
  await expect(colors).toHaveAttribute("aria-pressed", "true");
  await expect(colors.locator(".simple-color-trigger-icon")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await selectSource(source, chapter);
  await expect(colors.locator(".simple-color-trigger-icon")).toHaveCSS("background-color", "rgb(254, 249, 195)");
  await colors.click();
  const highlight = page.getByRole("region", { name: "高亮颜色", exact: true });
  await expect(highlight.getByRole("button", { name: "黄色", exact: true })).toHaveAttribute("aria-pressed", "true");
  await colors.press("Escape");

  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const heading = page.locator(".rich-content h2").filter({ hasText: "字号测试" });
  const sticky = page.getByRole("toolbar", { name: "可视化格式工具栏" });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 620 });
    await heading.evaluate((node) => {
      // 把选区放在视口下半部，让菜单向上展开并经过粘性工具栏。
      const scroll = node.closest(".rich-scroll")!;
      scroll.scrollTop += node.getBoundingClientRect().top - window.innerHeight * 0.76;
    });
    await heading.click();
    await heading.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
    const size = page.getByRole("toolbar", { name: "选区操作工具栏" })
      .getByRole("button", { name: "字号", exact: true });
    await size.click();
    const inherit = page.getByRole("menuitemradio", { name: "跟随正文", exact: true });
    await expect(inherit).toBeChecked();
    await expect(inherit).toHaveCSS("display", "flex");
    await expect(inherit.locator("svg")).toHaveCSS("width", "16px");
    const menu = page.getByRole("menu").filter({ has: inherit });
    await expect(menu).toHaveAttribute("data-side", "top");
    const bar = (await sticky.boundingBox())!;
    const items = await menu.getByRole("menuitemradio", { name: /px$/ }).all();
    const boxes = await Promise.all(items.map((item) => item.boundingBox()));
    const overlap = boxes.findIndex((box) => box && box.y + box.height / 2 > bar.y
      && box.y + box.height / 2 < bar.y + bar.height
      && box.x + box.width / 2 > bar.x && box.x + box.width / 2 < bar.x + bar.width);
    expect(overlap).toBeGreaterThanOrEqual(0);
    // 在实际重叠处命中菜单，避免点击前的自动滚动绕过遮挡。
    const option = items[overlap];
    await expect.poll(() => option.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    })).toBe(true);
    if (width === 390) {
      const fontSize = (await option.innerText()).replace(" ", "");
      const box = (await option.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(heading.locator("[data-resume-size]")).toHaveCSS("font-size", fontSize);
    } else {
      await size.press("Escape");
    }
  }
});

test("CodeMirror 中文输入、列表续写和 Tab 缩进使用原生编辑事务", async ({
  page,
}) => {
  const resume = createResume("源码输入测试", "# 林墨\n\n- 第一项");
  await page.addInitScript((resume) => {
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({ version: 1, history: {}, resumes: [resume] }),
    );
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  const source = page.getByTestId("markdown-source");
  await expect(source).toBeVisible();
  await source.press("ControlOrMeta+End");
  await source.press("Enter");
  await page.keyboard.insertText("中文经历内容");
  await expect(source).toHaveMarkdown("# 林墨\n\n- 第一项\n- 中文经历内容");
  await source.press("Tab");
  await expect(source).toHaveMarkdown("# 林墨\n\n- 第一项\n  - 中文经历内容");
  await source.press("ControlOrMeta+z");
  await expect(source).toHaveMarkdown("# 林墨\n\n- 第一项\n- 中文经历内容");
  await expect(page.getByTestId("resume-paper")).toContainText("中文经历内容");
});

/** 验证双栏中重复的段落仍按位置匹配，并在移动端切到预览后显示。 */
test("纸面高亮跟随 Markdown 和可视化光标", async ({ page }) => {
  const markdown = [
    "# 林墨", "", "::: columns", "::: column-left", "", "**相同描述**", "",
    "::: column-right", "", "__相同描述__", "", "::: end-columns", "",
    formatSkillProgress({ label: "技能区", value: 80, level: "" }), "",
    "::: align=center", "", "结尾段落", "", "::: endalign",
  ].join("\r\n");
  const resume = createResume("预览高亮测试", markdown);
  await page.addInitScript((resume) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [resume] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  const paper = page.getByTestId("resume-paper");
  const highlight = page.locator(".paper-edit-highlight");
  const right = paper.locator(".resume-two-column").getByText("相同描述", { exact: true }).nth(1).locator("..");
  const tail = paper.getByText("结尾段落", { exact: true });
  /** 比较高亮与目标的屏幕位置，覆盖缩放后的左右栏和纵向位置。 */
  async function expectHighlight(target: typeof right) {
    await expect(highlight).toBeVisible();
    await expect.poll(async () => {
      const [marker, block] = await Promise.all([highlight.boundingBox(), target.boundingBox()]);
      return marker && block ? Math.abs(marker.x - block.x) + Math.abs(marker.y - block.y) : Infinity;
    }).toBeLessThan(2);
  }

  const source = page.getByTestId("markdown-source");
  await expect(source).toBeVisible();
  await selectSource(source, "__相同描述__");
  await expectHighlight(right);
  await selectSource(source, "技能区");
  await expectHighlight(paper.locator(".resume-skill-progress"));
  await selectSource(source, "结尾段落");
  await expectHighlight(tail);

  await page.getByRole("radio", { name: "可视化", exact: true }).click();
  const visual = page.getByLabel("可视化简历编辑区");
  await visual.getByText("相同描述", { exact: true }).nth(1).click();
  await expectHighlight(right);
  await page.keyboard.press("End");
  await page.keyboard.insertText("修改");
  await expectHighlight(paper.locator("p").filter({ hasText: "相同描述修改" }));

  await page.setViewportSize({ width: 390, height: 844 });
  await visual.getByText("结尾段落", { exact: true }).click();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expectHighlight(tail);
  await page.emulateMedia({ media: "print" });
  await expect(highlight).toBeHidden();
});

test("模式切换保留同一可视化实例，不等待云端备份或独占锁", async ({ page }) => {
  const resume = createResume(
    "模式切换测试",
    "# 林墨\n\n## 工作经历\n原来的经历。\n",
  );
  let document: ReturnType<typeof fromResume> | undefined;
  const writes: string[] = [];
  const server = new Server({
    port: 0,
    address: "127.0.0.1",
    quiet: true,
    stopOnSignals: false,
    onLoadDocument: async () => fromResume(resume),
    afterLoadDocument: async ({ document: loaded }) => {
      document = loaded;
    },
  });
  await server.listen();
  await page.route("**/api/platform/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (
      route.request().method() === "POST" &&
      /\/(history|lease|source)$/.test(path)
    )
      writes.push(path);
    if (path.endsWith("/auth/session"))
      return route.fulfill({
        json: {
          user: {
            id: "owner",
            wallet: "0x1234567890123456789012345678901234567890",
            credits: 0,
            vip: false,
            admin: false,
          },
        },
      });
    if (path.endsWith("/status"))
      return route.fulfill({
        json: {
          database: true,
          collaboration: true,
          wallet: true,
          storage: true,
          config: {},
        },
      });
    if (path.endsWith("/join"))
      return route.fulfill({
        json: {
          token: "test-ticket",
          room: resume.id + ":1",
          epoch: 1,
          owner: true,
          readonly: false,
          wallet: "0x1234567890123456789012345678901234567890",
          url: server.webSocketURL,
        },
      });
    if (path.endsWith("/history")) {
      if (route.request().method() === "POST")
        await new Promise((resolve) => setTimeout(resolve, 1200));
      return route.fulfill({ json: [] });
    }
    if (path.endsWith("/lease"))
      return route.fulfill({ json: { token: "lease", resume } });
    if (path.endsWith("/resumes/" + resume.id))
      return route.fulfill({ json: { resume, owner: true } });
    return route.fulfill({ json: [] });
  });
  try {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/editor-v2/" + resume.id);
    const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
    await expect(rich).toBeVisible({ timeout: 30000 });
    const original = await rich.elementHandle();
    const started = Date.now();
    await page.getByRole("radio", { name: "Markdown", exact: true }).click();
    const source = page.getByTestId("markdown-source");
    await expect(source).toBeVisible({ timeout: 600 });
    expect(Date.now() - started).toBeLessThan(900);
    expect(await original!.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    await expect(
      page.getByRole("button", { name: "保存并恢复协作", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "放弃源码修改", exact: true }),
    ).toHaveCount(0);
    await source.fill("# 林墨\n\n## 工作经历\n源码实时修改。\n");
    expect(errors).toEqual([]);
    await expect
      .poll(() => document && project(document, resume).markdown)
      .toContain("源码实时修改");
    const sourceToolbar = page.getByRole("toolbar", { name: "Markdown 格式工具栏" });
    await sourceToolbar
      .getByRole("button", { name: "撤销", exact: true })
      .click();
    await expect(source).toHaveMarkdown(/原来的经历/);
    await sourceToolbar
      .getByRole("button", { name: "重做", exact: true })
      .click();
    await expect(source).toHaveMarkdown(/源码实时修改/);
    const heading = document!.getXmlFragment("default").get(0);
    // Simulate another collaborator adding content while the source view is open.
    const paragraph = new Y.XmlElement("paragraph");
    const text = new Y.XmlText();
    text.insert(0, "协作者补充的内容。");
    paragraph.insert(0, [text]);
    document!.getXmlFragment("default").push([paragraph]);
    await expect(source).toHaveMarkdown(/协作者补充的内容/);
    await source.fill(
      (await sourceValue(source)).replace("源码实时修改", "继续编辑源码"),
    );
    await expect
      .poll(() => project(document!, resume).markdown)
      .toContain("继续编辑源码");
    expect(project(document!, resume).markdown).toContain("协作者补充的内容");
    expect(document!.getXmlFragment("default").get(0)).toBe(heading);
    await page.getByRole("radio", { name: "可视化", exact: true }).click();
    await expect(rich).toContainText("继续编辑源码");
    await expect(rich).toContainText("协作者补充的内容");
    expect(await original!.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    expect(writes).toEqual([]);
  } finally {
    await page.close();
    await server.destroy();
  }
});
