import {
  expect,
  sourceValue,
  sourceSnapshot,
  selectSource,
} from "./helpers/markdown-source";
import { test } from "@playwright/test";
import { Server } from "@hocuspocus/server";
import { createResume } from "@/features/resume/model/model";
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
