import { test, type Page } from "@playwright/test";
import { Server } from "@hocuspocus/server";
import * as Y from "yjs";
import { createResume } from "@/features/resume/model/model";
import { fromResume, project } from "@/features/editor/collaboration/content";
import { referenceTemplates } from "@/features/templates/config/reference-templates";
import { expect } from "./helpers/markdown-source";

/** 在内存中模拟云端原稿与增量接口。 */
async function soloFixture(page: Page, realtime = false,
  resume = createResume("单人云端原稿", "# 林墨\n\n原来的工作经历。"),
) {
  const doc = fromResume(resume);
  const fixture = {
    doc,
    resume,
    epoch: 1,
    revision: 1,
    offline: false,
    joins: 0,
    sockets: 0,
    syncs: 0,
    collaborative: false,
    websocketURL: "",
    shares: [] as { mode: string; enabled: boolean; token: string }[],
  };
  page.on("websocket", (socket) => {
    if (!socket.url().includes("/_next/")) fixture.sockets++;
  });
  await page.route("**/api/platform/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/auth/session"))
      return route.fulfill({
        json: {
          user: {
            id: "solo-owner",
            wallet: "0x1234567890123456789012345678901234567890",
            vip: false,
            admin: false,
            credits: 0,
          },
        },
      });
    if (path.endsWith("/status"))
      return route.fulfill({
        json: {
          database: true,
          collaboration: realtime,
          wallet: true,
          storage: true,
          config: {},
        },
      });
    if (path.endsWith("/join")) {
      fixture.joins++;
      return route.fulfill({
        json: {
          token: "test-ticket",
          room: resume.id + ":" + fixture.epoch,
          epoch: fixture.epoch,
          owner: true,
          readonly: false,
          wallet: "0x1234567890123456789012345678901234567890",
          url: fixture.websocketURL,
        },
      });
    }
    if (path.endsWith("/sync")) {
      fixture.syncs++;
      if (fixture.offline)
        return route.fulfill({
          status: 503,
          json: { message: "云端暂时不可用", code: "UNAVAILABLE" },
        });
      const input = request.postDataJSON();
      if (input.epoch !== fixture.epoch)
        return route.fulfill({
          status: 409,
          json: { message: "原稿版本已变更", code: "EPOCH" },
        });
      Y.applyUpdate(doc, Buffer.from(input.update, "base64"));
      return route.fulfill({
        json: {
          update: Buffer.from(
            Y.encodeStateAsUpdate(doc, Buffer.from(input.vector, "base64")),
          ).toString("base64"),
          vector: Buffer.from(Y.encodeStateVector(doc)).toString("base64"),
          epoch: fixture.epoch,
          revision: ++fixture.revision,
          collaborative: fixture.collaborative,
        },
      });
    }
    if (path.endsWith("/resumes/" + resume.id))
      return route.fulfill({
        json: {
          resume: project(doc, resume),
          owner: true,
          collaborative: fixture.collaborative,
          state: fixture.collaborative
            ? undefined
            : Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
          epoch: fixture.epoch,
          revision: fixture.revision,
        },
      });
    if (path.endsWith("/shares")) {
      if (request.method() === "POST") {
        const input = request.postDataJSON();
        fixture.shares = fixture.shares.filter((s) => s.mode !== input.mode);
        fixture.shares.push({ ...input, token: input.mode + "-token" });
        if (input.mode === "edit") {
          fixture.collaborative = input.enabled;
          fixture.epoch++;
        }
      }
      return route.fulfill({ json: fixture.shares });
    }
    if (path.endsWith("/analytics"))
      return route.fulfill({ json: { totals: [], sources: [] } });
    return route.fulfill({ json: [] });
  });
  return fixture;
}

test("单人云稿在两种编辑模式保存后刷新仍保留", async ({ page }) => {
  const fixture = await soloFixture(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // 通过工作台的继续编辑链接打开同一份云端原稿。
  await page.route("**/api/platform/resumes", (route) => route.fulfill({
    json: [{
      id: fixture.resume.id,
      resume: fixture.resume,
      revision: 1,
      updatedAt: fixture.resume.updatedAt,
    }],
  }));
  await page.goto("/resumes");
  await page.getByRole("link", { name: "继续编辑", exact: true }).click();
  await expect(page).toHaveURL(`/editor/${fixture.resume.id}`);
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await expect(rich).toBeVisible();
  await rich.click();
  await rich.press("ControlOrMeta+End");
  await page.keyboard.insertText("可视化新增内容。");
  await expect
    .poll(() => project(fixture.doc, fixture.resume).markdown)
    .toContain("可视化新增内容");
  await expect(page.getByText("已保存到云端", { exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "Markdown", exact: true }).click();
  const source = page.getByTestId("markdown-source");
  await expect(source).toHaveMarkdown(/可视化新增内容/);
  await source.fill("# 林墨\n\nMarkdown 保存的新经历。");
  await expect
    .poll(() => project(fixture.doc, fixture.resume).markdown)
    .toContain("Markdown 保存的新经历");
  await expect(page.getByText("已保存到云端", { exact: true })).toBeVisible();
  await page.reload();
  await expect(rich).toContainText("Markdown 保存的新经历");
  expect(fixture.joins).toBe(0);
  expect(fixture.sockets).toBe(0);
  expect(errors).toEqual([]);
  fixture.doc.destroy();
});

/** 云端切换模板时同步新模板标识和清除旧坐标，正文仍是原来的协作内容。 */
test("云端模板标记随文档同步并在刷新后恢复", async ({ page }) => {
  const template = referenceTemplates.find(({ id }) => id === "reference-ribbon-sidebar")!;
  const resume = createResume("云端版式验证", "# 林墨\n\n## 工作经历\n\n原来的工作经历。\n\n## 技能\n\nTypeScript。", {
    sectionPositions: { '["工作经历",0]': { x: 0.1, y: 160 } },
  });
  const fixture = await soloFixture(page, false, resume);
  const original = project(fixture.doc, resume).markdown;
  await page.route("**/api/templates", (route) => route.fulfill({ json: [template] }));
  await page.goto("/editor/" + resume.id);
  const open = page.getByRole("button", { name: "选择模板", exact: true });
  const picker = page.getByRole("dialog", { name: "选择模板" });
  await open.click();
  await picker.getByRole("button", { name: template.name }).click();
  await picker.getByRole("button", { name: "应用版式" }).click();
  await expect.poll(() => project(fixture.doc, resume).appearance.appliedTemplate?.id).toBe(template.id);
  const saved = project(fixture.doc, resume);
  expect(saved.appearance.sectionPositions).toBeUndefined();
  expect(saved.markdown).toBe(original);
  await page.reload();
  await open.click();
  await expect(picker.getByRole("button", { name: template.name })).toHaveAttribute("aria-current", "true");
  fixture.doc.destroy();
});

/** 应用译文只提交 Yjs 增量，备份和未改动的节点都保留。 */
test("逐块翻译通过云端增量写回", async ({ page }) => {
  const resume = createResume("单人云端原稿", "# 林墨\n\n## 工作经历\n\n原来的工作经历。");
  const oldPositions = { [JSON.stringify(["工作经历", 0])]: { widthPx: 160 } };
  resume.appearance.sectionPositions = oldPositions;
  const fixture = await soloFixture(page, false, resume);
  const original = project(fixture.doc, fixture.resume).markdown;
  const heading = fixture.doc.getXmlFragment("default").get(0);
  const backups: string[] = [];
  await page.route("**/api/platform/status", (route) => route.fulfill({ json: {
    database: true, wallet: true, collaboration: false,
    config: { ai: { translate: { enabled: true, name: "测试翻译服务", inputLimit: 10000, revision: "a".repeat(64) } } },
  } }));
  await page.route("**/api/platform/resumes/*/history", (route) => {
    if (route.request().method() === "POST") {
      backups.push(project(fixture.doc, fixture.resume).markdown);
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: [] });
  });
  await page.route("**/api/platform/ai/translate-document", (route) => route.fulfill({ json: {
    translations: [{ id: 0, text: "林墨" }, { id: 1, text: "Experience" }, { id: 2, text: "Previous work experience." }],
  } }));
  await page.goto("/editor/" + fixture.resume.id);
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await expect(rich).toContainText("原来的工作经历。");
  await page.getByRole("button", { name: "翻译简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "翻译简历", exact: true });
  await dialog.getByRole("button", { name: "确认发送并翻译" }).click();
  await dialog.getByRole("button", { name: "应用译文" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => project(fixture.doc, fixture.resume).markdown)
    .toContain("Previous work experience.");
  expect(backups).toEqual([original]);
  expect(fixture.doc.getXmlFragment("default").get(0)).toBe(heading);
  expect(project(fixture.doc, fixture.resume).appearance.sectionPositions).toEqual({
    [JSON.stringify(["Experience", 0])]: { widthPx: 160 },
  });
  await rich.press("ControlOrMeta+z");
  await expect.poll(() => project(fixture.doc, fixture.resume)).toMatchObject({
    markdown: original,
    appearance: { sectionPositions: oldPositions },
  });
  fixture.doc.destroy();
});

test("保存失败保留可编辑原稿，重试成功后才显示已保存", async ({ page }) => {
  const fixture = await soloFixture(page);
  await page.goto("/editor/" + fixture.resume.id);
  const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
  await expect(rich).toBeVisible();
  const editor = await rich.elementHandle();
  fixture.offline = true;
  await rich.click();
  await rich.press("ControlOrMeta+End");
  await page.keyboard.insertText("等待重试的内容。");
  await expect(page.getByText("云端暂时不可用", { exact: true })).toBeVisible();
  await expect(page.getByText("已保存到云端", { exact: true })).toHaveCount(0);
  expect(project(fixture.doc, fixture.resume).markdown).not.toContain(
    "等待重试",
  );
  expect(await editor!.evaluate((element) => element.isConnected)).toBe(true);
  const recoveryKey =
    "moge.cloud-draft.0x1234567890123456789012345678901234567890." +
    fixture.resume.id +
    ".detached";
  expect(
    await page.evaluate((key) => localStorage.getItem(key), recoveryKey),
  ).toContain("等待重试的内容");
  fixture.offline = false;
  await page.getByRole("button", { name: "重新连接", exact: true }).click();
  await expect(page.getByText("已保存到云端", { exact: true })).toBeVisible();
  await expect
    .poll(() => project(fixture.doc, fixture.resume).markdown)
    .toContain("等待重试的内容");
  expect(await editor!.evaluate((element) => element.isConnected)).toBe(true);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), recoveryKey),
  ).toBeNull();
  await page.reload();
  await expect(rich).toContainText("等待重试的内容");
  expect(fixture.joins).toBe(0);
  expect(fixture.sockets).toBe(0);
  fixture.doc.destroy();
});

test("公开预览继续单人保存，开启共同编辑前保存改动再切换实时通道", async ({
  page,
}) => {
  const fixture = await soloFixture(page, true);
  const server = new Server({
    port: 0,
    address: "127.0.0.1",
    quiet: true,
    stopOnSignals: false,
    onLoadDocument: async () => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(fixture.doc));
      return doc;
    },
  });
  await server.listen();
  fixture.websocketURL = server.webSocketURL;
  try {
    await page.goto("/editor/" + fixture.resume.id);
    const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
    await expect(rich).toBeVisible();
    await page.getByRole("button", { name: "分享简历", exact: true }).click();
    await page
      .getByRole("button", { name: "发布并生成链接", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "更新公开版本" }),
    ).toBeVisible();
    expect(fixture.joins).toBe(0);
    expect(fixture.sockets).toBe(0);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "关闭", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await rich.click();
    await rich.press("ControlOrMeta+End");
    await page.keyboard.insertText("开启协作前的最后改动。");
    await page.getByRole("button", { name: "分享简历", exact: true }).click();
    const editSharing = page.getByRole("switch", {
      name: "允许协作者编辑",
      exact: true,
    });
    await editSharing.focus();
    await editSharing.press("Space");
    await expect.poll(() => fixture.joins).toBeGreaterThan(0);
    await expect(page.getByText("已实时同步", { exact: true })).toBeVisible();
    await expect(rich).toContainText("开启协作前的最后改动");
    expect(project(fixture.doc, fixture.resume).markdown).toContain(
      "开启协作前的最后改动",
    );
    expect(fixture.sockets).toBeGreaterThan(0);
    await expect(page.getByText("原稿版本已变更", { exact: true })).toHaveCount(
      0,
    );
  } finally {
    await page.close();
    await server.destroy();
    fixture.doc.destroy();
  }
});
