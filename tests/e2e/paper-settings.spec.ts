import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { defaultAppearance } from "@/features/resume/model/model";
import { getPaperSize, paperSizes, paperColors } from "@/features/resume/rendering/paper";

async function openEditor(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((appearance) => {
    if (localStorage.getItem("moge.library.v1")) return;
    const now = new Date().toISOString();
    localStorage.setItem(
      "moge.library.v1",
      JSON.stringify({
        version: 1,
        history: {},
        resumes: [
          {
            id: "paper-settings",
            title: "纸张设置验收",
            appearance,
            markdown:
              "# 林墨\n产品设计师\n\n## 工作经历\n负责产品体验设计。\n\n## 项目经验\n设计简历编辑器。\n",
            plugins: ["fit"],
            createdAt: now,
            updatedAt: now,
          },
        ],
      }),
    );
  }, defaultAppearance);
  await page.goto("/editor-v2/paper-settings");
  await expect(page.getByTestId("markdown-source")).toBeVisible({
    timeout: 30000,
  });
}

async function choosePaper(page: Page, label: string) {
  const drawer = page.getByRole("dialog", { name: "简历设置", exact: true });
  const opened = !(await drawer.isVisible());
  if (opened)
    await page
      .getByRole("button", { name: "展开排版设置", exact: true })
      .click();
  await page.getByRole("button", { name: /纸张大小/ }).click();
  await page.getByRole("option", { name: new RegExp(`^${label} ·`) }).click();
  if (opened)
    await drawer
      .getByRole("button", { name: "关闭简历设置", exact: true })
      .click();
}

function expectPdfSize(bytes: Buffer, widthMm: number, heightMm: number) {
  const mediaBox = /\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/.exec(
    bytes.toString("latin1"),
  );
  expect(mediaBox).not.toBeNull();
  expect(Number(mediaBox![1])).toBeCloseTo((widthMm * 72) / 25.4, 0);
  expect(Number(mediaBox![2])).toBeCloseTo((heightMm * 72) / 25.4, 0);
}

test("排版预设、纸张大小与底色可持久保存，图片和 PDF 使用所选纸张", async ({
  page,
}) => {
  test.setTimeout(90000);
  await openEditor(page);
  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
  const paper = page.getByTestId("resume-paper");
  const density = page.getByRole("group", { name: "排版密度" });
  await expect(density.getByRole("button", { name: "标准" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await density.getByRole("button", { name: "紧凑" }).click();
  await expect(paper).toHaveCSS("font-size", "11px");
  await expect(paper).toHaveCSS("padding-top", "36px");
  await expect(page.getByRole("slider", { name: "行间距" })).toHaveValue(
    "1.45",
  );
  await density.getByRole("button", { name: "舒展" }).click();
  await expect(paper).toHaveCSS("font-size", "13px");
  await page.getByRole("slider", { name: "正文大小" }).press("ArrowLeft");
  await expect(density).toContainText("自定义");
  await expect(density.locator('[aria-pressed="true"]')).toHaveCount(0);
  await density.getByRole("button", { name: "标准" }).click();
  for (const size of paperSizes) {
    await choosePaper(page, size.label);
    const dimensions = getPaperSize(size.id);
    await expect(paper).toHaveCSS("width", `${dimensions.width}px`);
    await expect(paper).toHaveCSS("min-height", `${dimensions.height}px`);
    await expect(
      page.locator(".preview-panel .editor-pane-footer .page-size-label"),
    ).toContainText(
      `${size.label} · ${size.widthMm} × ${size.heightMm} mm · 1 页`,
    );
  }
  for (const color of paperColors) {
    await page.getByText(color.label, { exact: true }).click();
    await expect(paper).toHaveCSS("--resume-paper-color", color.value);
  }
  await choosePaper(page, "A5");
  await page.getByText("米白", { exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
  await expect(paper).toHaveAttribute("data-paper-size", "a5");
  await expect(paper).toHaveCSS("background-color", "rgb(255, 252, 245)");
  await expect(density.getByRole("button", { name: "标准" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.screenshot({
    path: "outputs/ui-review/paper-settings-desktop.png",
  });
  await page.getByRole("button", { name: "关闭简历设置", exact: true }).click();
  await page.getByRole("button", { name: "导出简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "准备好，出发。" });
  await expect(dialog.locator(".export-summary")).toContainText("A5 · 1 页");
  await expect(dialog.locator(".export-summary")).toContainText("米白");
  await dialog.getByRole("radio", { name: /高清长图/ }).check();
  let pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "导出并下载", exact: true }).click();
  const png = await readFile((await (await pending).path())!);
  expect(png.readUInt32BE(16)).toBe(getPaperSize("a5").width * 2);
  expect(png.readUInt32BE(20)).toBe(getPaperSize("a5").height * 2);
  const pixel = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = "data:image/png;base64," + base64;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return [
      ...context.getImageData(image.width - 5, image.height - 5, 1, 1).data,
    ];
  }, png.toString("base64"));
  expect(pixel).toEqual([255, 252, 245, 255]);
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  for (const size of paperSizes) {
    await choosePaper(page, size.label);
    await page.getByRole("button", { name: "导出简历", exact: true }).click();
    await dialog.getByRole("radio", { name: /PDF 文档/ }).check();
    pending = page.waitForEvent("download");
    await dialog
      .getByRole("button", { name: "导出并下载", exact: true })
      .click();
    const pdf = await readFile((await (await pending).path())!);
    expectPdfSize(pdf, size.widthMm, size.heightMm);
    expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
    await dialog.getByRole("button", { name: "关闭", exact: true }).click();
    const printed = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    });
    expectPdfSize(printed, size.widthMm, size.heightMm);
  }
});

test("长文预览页数与所选纸张的 PDF 分页一致", async ({ page }) => {
  test.setTimeout(60000);
  await openEditor(page);
  await choosePaper(page, "A5");
  const source = page.getByTestId("markdown-source");
  await source.fill(
    "# 林墨\n\n" +
      Array.from(
        { length: 55 },
        (_, i) => `## 项目 ${i + 1}\n负责产品设计与工程实现。\n`,
      ).join("\n"),
  );
  await source.press("ControlOrMeta+End");
  await expect(page.locator(".page-size-label")).not.toContainText("1 页");
  const pageLabel = await page.locator(".page-size-label").innerText();
  await page.getByRole("button", { name: "导出简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "准备好，出发。" });
  await expect(dialog).toBeVisible();
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "导出并下载", exact: true }).click();
  const longPdf = await readFile((await (await pending).path())!);
  expectPdfSize(longPdf, 148, 210);
  expect(longPdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(
    Number(/· (\d+) 页/.exec(pageLabel)![1]),
  );
});

test("手机可选择纸张和底色，编辑状态也能按所选尺寸导出", async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "简历设置", exact: true });
  await settings.getByRole("button", { name: "紧凑", exact: true }).click();
  await choosePaper(page, "Letter");
  const blue = settings.getByRole("radio", { name: "淡蓝", exact: true });
  await settings.getByText("淡蓝", { exact: true }).click();
  await blue.focus();
  await blue.press("ArrowLeft");
  await expect(
    settings.getByRole("radio", { name: "浅灰", exact: true }),
  ).toBeChecked();
  await page.screenshot({
    path: "outputs/ui-review/paper-settings-mobile.png",
  });
  await settings.press("Escape");
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(page.getByTestId("resume-paper")).toHaveCSS("width", "816px");
  await expect(page.getByTestId("resume-paper")).toHaveCSS(
    "background-color",
    "rgb(243, 244, 246)",
  );
  await expect(
    page.locator(".preview-panel .editor-pane-footer .page-size-label"),
  ).toHaveText("Letter · 215.9 × 279.4 mm · 1 页");
  await expect(page.locator(".preview-panel .editor-pane-heading")).toHaveCount(
    0,
  );
  await page.screenshot({
    path: "outputs/ui-review/preview-footer-mobile.png",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  await expect(page.locator(".preview-panel")).toBeHidden();
  await page.getByRole("button", { name: "导出简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "准备好，出发。" });
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "导出并下载", exact: true }).click();
  expectPdfSize(await readFile((await (await pending).path())!), 215.9, 279.4);
});

test("从编辑器返回工作台后，打印仍显示我的简历", async ({ page }) => {
  await openEditor(page);
  // 必须用页面中的链接返回：整页刷新会清掉编辑器样式，掩盖跨路由的打印问题。
  await page.getByRole("link", { name: "返回我的简历" }).click();
  await expect(page).toHaveURL(/\/resumes$/);
  const title = page.getByRole("heading", { name: "我的简历", exact: true });
  await expect(title).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(title).toBeVisible();
  await expect(title).toHaveCSS("page", "auto");
});
