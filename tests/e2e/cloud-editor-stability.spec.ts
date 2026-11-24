import { test, expect } from "@playwright/test";
import { Server } from "@hocuspocus/server";
import type { Socket } from "node:net";
import { createResume } from "@/features/resume/model/model";
import { fromResume } from "@/features/editor/collaboration/content";

test("协作令牌轮换保留编辑器、光标和抽屉，断线重连使用最新令牌", async ({
  page,
}) => {
  test.setTimeout(90000);
  const resume = createResume(
    "编辑器稳定性",
    "# 林墨\n\n## 工作经历\n连续编辑测试。",
  );
  resume.id = "editor-stability";
  // 启用 CSS 编写入口以检查与 Yjs 外观状态的双向同步。
  resume.plugins.push("css");
  let joins = 0;
  let epoch = 1;
  const authenticated: string[] = [];
  const sockets = new Set<Socket>();
  const server = new Server({
    port: 0,
    address: "127.0.0.1",
    quiet: true,
    stopOnSignals: false,
    onAuthenticate: async ({ token }) => {
      authenticated.push(token);
      return {};
    },
    onLoadDocument: async () => fromResume(resume),
  });
  server.httpServer.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  await server.listen();
  await page.route("**/api/platform/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/session"))
      return route.fulfill({
        json: {
          user: {
            id: "stability-owner",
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
          wallet: true,
          collaboration: true,
          storage: true,
          config: {},
        },
      });
    // 让该用例从真实协作链接入口加载云端编辑器。
    if (path.endsWith("/collaborate/stability-token"))
      return route.fulfill({ json: { id: resume.id } });
    if (path.endsWith("/join"))
      return route.fulfill({
        json: {
          token: "ticket-" + ++joins,
          room: resume.id + ":" + epoch,
          epoch,
          readonly: false,
          owner: true,
          wallet: "0x1234567890123456789012345678901234567890",
          url: server.webSocketURL,
        },
      });
    if (path.endsWith("/history")) return route.fulfill({ json: [] });
    if (path.endsWith("/resumes/" + resume.id))
      return route.fulfill({ json: { resume, owner: true } });
    return route.fulfill({ json: [] });
  });

  try {
    await page.goto("/c/stability-token");
    await expect(page.getByRole("toolbar", { name: "可视化格式工具栏" })).toBeVisible({ timeout: 30000 });
    const rich = page.getByRole("textbox", { name: "可视化简历编辑区" });
    await expect(rich).toBeVisible({ timeout: 30000 });
    await rich.click();
    await rich.press("ControlOrMeta+End");
    await rich.pressSequentially("光标和输入需要保留");
    const element = await rich.elementHandle();
    const beforeTypingPoll = joins;
    await expect
      .poll(() => joins, { timeout: 12000 })
      .toBeGreaterThan(beforeTypingPoll);
    expect(await element!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(rich).toBeFocused();
    await rich.pressSequentially("继续输入");
    await expect(rich).toContainText("光标和输入需要保留继续输入");

    await page
      .getByRole("button", { name: "展开排版设置", exact: true })
      .click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    const css = drawer.getByRole("textbox", { name: "自定义 CSS", exact: true });
    const cloudAppearance = server.hocuspocus.documents.get(resume.id + ":" + epoch)!.getMap("appearance");
    await css.fill("h2 { letter-spacing: 3px; }");
    await expect.poll(() => cloudAppearance.get("css")).toBe("h2 { letter-spacing: 3px; }");
    // 远端更新同步回已打开的编写区和纸面。
    cloudAppearance.set("css", "h2 { letter-spacing: 4px; }");
    await expect(css).toContainText("letter-spacing: 4px;");
    await expect(page.getByTestId("resume-paper").locator("h2")).toHaveCSS("letter-spacing", "4px");
    const beforeDrawerPoll = joins;
    await expect
      .poll(() => joins, { timeout: 12000 })
      .toBeGreaterThan(beforeDrawerPoll);
    await expect(drawer).toBeVisible();
    expect(await element!.evaluate((el) => el.isConnected)).toBe(true);
    expect(authenticated).toHaveLength(1);

    // Keep the same Y.Doc and editor through a transport reconnect.
    const latestTicket = "ticket-" + joins;
    for (const socket of sockets) socket.destroy();
    await expect
      .poll(() => authenticated.length, { timeout: 15000 })
      .toBeGreaterThan(1);
    expect(authenticated[1]).toBe(latestTicket);
    expect(await element!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(rich).toContainText("光标和输入需要保留继续输入");
    await expect(drawer).toBeVisible();

    // A logical document close also recovers on renewal without resetting UI.
    const beforeClose = authenticated.length;
    server.hocuspocus.closeConnections();
    await expect
      .poll(() => authenticated.length, { timeout: 12000 })
      .toBeGreaterThan(beforeClose);
    expect(await element!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(drawer).toBeVisible();

    // An actual document revision change must still replace the old session.
    epoch++;
    await expect
      .poll(async () => element!.evaluate((el) => el.isConnected), {
        timeout: 12000,
      })
      .toBe(false);
    await expect(rich).toBeVisible();
    await expect(drawer).toHaveCount(0);
  } finally {
    await page.close();
    await server.destroy();
  }
});
