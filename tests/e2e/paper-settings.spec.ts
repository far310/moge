import { test, expect, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createResume, defaultAppearance } from "@/features/resume/model/model";
import { getPaperSize, paperSizes, paperColors } from "@/features/resume/rendering/paper";
import { localLibrary } from "./helpers/local-library";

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

/** 自定义色值与图片可刷新恢复；同时覆盖桌面导出与手机装饰图管理。 */
test("自定义纸张底色、吸色笔和多张纸面图片", async ({ page }) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    // 浏览器的系统取色界面无法由无头测试操作，模拟它返回的六位屏幕色。
    Object.defineProperty(window, "EyeDropper", {
      configurable: true,
      value: class {
        async open() { return { sRGBHex: "#123abc" }; }
      },
    });
  });
  await openEditor(page);
  const paper = page.getByTestId("resume-paper");
  const settings = page.getByRole("dialog", { name: "简历设置", exact: true });
  await page.getByRole("button", { name: "展开排版设置", exact: true }).click();
  await settings.getByRole("button", { name: "自定义底色" }).click();
  await settings.getByRole("button", { name: "吸色笔" }).click();
  const hex = settings.getByRole("textbox", { name: "十六进制色值" });
  await expect(hex).toHaveValue(/#123abc/i);
  await hex.fill("#604020");
  await hex.press("Tab");
  await settings.getByRole("button", { name: "应用", exact: true }).click();
  await expect(paper).toHaveCSS("background-color", "rgb(96, 64, 32)");

  /** 用不同的纯色位图检查导出中的图层顺序。 */
  async function imageFile(name: string, color: string) {
    const base64 = await page.evaluate((fill) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 20;
      const context = canvas.getContext("2d")!;
      context.fillStyle = fill;
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL().split(",")[1];
    }, color);
    return { name, mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
  }

  await expect(settings.getByText(/PNG、JPG、WebP.+单张不超过 2 MB/)).toBeVisible();
  await settings.locator('input[type="file"]').setInputFiles(await imageFile("背景.png", "#d3e7f2"));
  const changeBackground = settings.getByRole("button", { name: "更换背景图" });
  const removeBackground = settings.getByRole("button", { name: "移除背景图" });
  const containBackground = settings.getByRole("radio", { name: "完整显示" });
  await expect(changeBackground).toBeVisible();
  await containBackground.scrollIntoViewIfNeeded();
  // 桌面和窄屏都检查三个控件同行，而且最右侧选项仍落在设置面板内。
  const desktopViewport = page.viewportSize()!;
  for (const viewport of [desktopViewport, { width: 320, height: 844 }]) {
    await page.setViewportSize(viewport);
    const [change, remove, fit, drawer] = await Promise.all(
      [changeBackground, removeBackground, containBackground, settings].map((item) => item.boundingBox()),
    );
    expect(change!.x + change!.width).toBeLessThanOrEqual(remove!.x);
    expect(remove!.x + remove!.width).toBeLessThanOrEqual(fit!.x);
    expect(fit!.x + fit!.width).toBeLessThanOrEqual(Math.min(viewport.width, drawer!.x + drawer!.width));
    for (const box of [remove!, fit!]) {
      expect(Math.abs(box.y + box.height / 2 - change!.y - change!.height / 2)).toBeLessThan(3);
    }
  }
  const background = paper.locator("[data-paper-images] > div");
  await containBackground.click();
  await page.setViewportSize(desktopViewport);
  await settings.getByRole("slider", { name: "背景缩放" }).press("ArrowRight");
  await settings.getByRole("slider", { name: "背景垂直位置" }).press("ArrowRight");
  await settings.getByRole("slider", { name: "背景不透明度" }).press("ArrowLeft");
  await expect(background).toHaveCSS("background-size", "contain");
  await expect(background).toHaveCSS("background-position", "50% 51%");
  await expect(background).toHaveCSS("scale", "1.05");
  await expect(background).toHaveCSS("opacity", "0.99");
  await expect.poll(async () => (await localLibrary(page)).resumes[0].appearance.paperBackgroundStyle)
    .toEqual({ fit: "contain", zoom: 105, x: 50, y: 51, opacity: 99 });
  await settings.getByRole("button", { name: "重置背景图样式" }).click();
  await expect(background).toHaveCSS("background-size", "cover");
  await settings.getByRole("button", { name: "关闭简历设置" }).click();
  await page.getByRole("button", { name: "装饰图片", exact: true }).click();
  const decorations = page.getByRole("dialog", { name: "装饰图片" });
  await expect(decorations.getByText(/单张不超过 2 MB · 最多 8 张/)).toBeVisible();
  await decorations.locator('input[type="file"]').setInputFiles([
    await imageFile("蓝色.png", "#2748cd"),
    await imageFile("绿色.png", "#25a076"),
    { name: "类型不符.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") },
    { name: "超过大小.png", mimeType: "image/png", buffer: Buffer.alloc(2 * 1024 * 1024 + 1) },
  ]);
  await expect(decorations.getByRole("status").filter({ hasText: /不支持该文件类型/ }))
    .toContainText("单张图片不能超过 2 MB");
  await expect(decorations.getByRole("button", { name: "移除装饰图 绿色.png" })).toBeVisible();
  await expect(paper.locator("[data-decoration-id]")).toHaveCount(0);
  await decorations.getByRole("button", { name: "确认装饰图片" }).click();
  const blue = paper.getByRole("img", { name: /^装饰图 蓝色/ });
  await expect(blue).toBeVisible();
  const before = (await blue.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 - 12, before.y + before.height / 2 + 9, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await blue.boundingBox())!.x).toBeLessThan(before.x - 8);
  await blue.focus();
  const resize = paper.getByRole("button", { name: "从右边拉伸装饰图 蓝色.png" });
  await resize.press("Shift+ArrowRight");
  await expect.poll(async () => (await blue.boundingBox())!.width).toBeGreaterThan(before.width + 3);
  await expect.poll(async () => (await localLibrary(page)).resumes[0].appearance.paperDecorations?.length).toBe(2);
  // 图像本身在文字下方，固定后透明命中层也不再接收拖动。
  await expect(paper.locator(".resume-decoration-photo[aria-hidden=true]").first()).toHaveCSS("z-index", "-1");
  const hitTarget = paper.locator(".resume-decoration-photo[data-movable]").first();
  await blue.focus();
  const pin = paper.getByRole("button", { name: "固定装饰图 蓝色.png" });
  const pinBefore = (await pin.boundingBox())!;
  const pinImage = (await blue.boundingBox())!;
  expect(pinBefore.y + pinBefore.height <= pinImage.y || pinBefore.y >= pinImage.y + pinImage.height).toBe(true);
  await pin.click();
  const unlock = paper.getByRole("button", { name: "解锁装饰图 蓝色.png" });
  await expect(unlock).toHaveAttribute("aria-pressed", "true");
  expect((await unlock.boundingBox())!.x).toBeCloseTo(pinBefore.x, 0);
  await expect(resize).toHaveCount(0);
  await expect(paper.locator(".resume-decoration-photo[data-image-hit-target]").first()).toHaveCSS("pointer-events", "none");
  await unlock.click();
  await expect(hitTarget).toBeVisible();

  // 已上传的两张图片可分别设定层级，默认下层不会随其他图片一起变更。
  await page.getByRole("button", { name: "装饰图片", exact: true }).click();
  const greenLayer = decorations.getByRole("radiogroup", { name: "绿色.png的层级" });
  await expect(greenLayer.getByRole("radio", { name: "文字下方" })).toBeChecked();
  await greenLayer.getByRole("radio", { name: "文字上方" }).click();
  await decorations.getByRole("button", { name: "确认装饰图片" }).click();
  await expect(paper.locator('img[aria-hidden=true][data-decoration-layer="front"]')).toHaveCSS("z-index", "1");
  await expect(paper.locator('img[aria-hidden=true][data-decoration-layer="behind"]')).toHaveCSS("z-index", "-1");

  await page.getByRole("button", { name: "导出简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "准备好，出发。" });
  await dialog.getByRole("radio", { name: /高清长图/ }).check();
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "导出并下载", exact: true }).click();
  const png = await readFile((await (await pending).path())!);
  const pixels = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = "data:image/png;base64," + base64;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return [0.5, 0.14, 0.85].map((x) =>
      [...context.getImageData(Math.round(image.width * x), Math.round(image.height * 0.12), 1, 1).data]);
  }, png.toString("base64"));
  expect(pixels).toEqual([[211, 231, 242, 255], [37, 160, 118, 255], [39, 72, 205, 255]]);
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await blue.dblclick();
  await expect(decorations.getByRole("button", { name: "选择替换图片" })).toBeVisible();
  await decorations.getByRole("button", { name: "取消", exact: true }).click();

  await page.getByTestId("markdown-source").fill("# 林墨\n\n" +
    Array.from({ length: 110 }, (_, index) => `第 ${index + 1} 项项目说明。\n\n`).join(""));
  const pagedImages = page.locator(".editor-paper-sheet .editor-paper-background > [data-paper-images] > div");
  await expect(pagedImages.nth(1)).toHaveCSS("background-size", "cover");
  const secondBlue = page.locator(".editor-paper-sheet").nth(1).getByRole("img", { name: /^装饰图 蓝色/ });
  await expect(secondBlue).toBeVisible();
  const secondBefore = (await secondBlue.boundingBox())!;
  await secondBlue.press("Shift+ArrowLeft");
  await expect.poll(async () => (await secondBlue.boundingBox())!.x).toBeLessThan(secondBefore.x - 3);
  await secondBlue.focus();
  await page.locator(".editor-paper-sheet").nth(1).getByRole("button", { name: "固定装饰图 蓝色.png" }).click();
  const pageCount = await pagedImages.count();
  for (const side of ["front", "behind"]) {
    await expect(page.locator(`.editor-paper-sheet img[aria-hidden=true][data-decoration-layer="${side}"]`))
      .toHaveCount(pageCount);
  }
  await page.getByRole("button", { name: "导出简历", exact: true }).click();
  await dialog.getByRole("radio", { name: /PDF 文档/ }).check();
  const nextDownload = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "导出并下载", exact: true }).click();
  const pdf = await readFile((await (await nextDownload).path())!);
  expectPdfSize(pdf, 210, 297);
  expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(pageCount);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(paper).toHaveCSS("background-color", "rgb(96, 64, 32)");
  await expect(page.locator(".editor-paper-sheet").first().getByRole("button", { name: "解锁装饰图 蓝色.png" })).toBeVisible();
  await page.getByRole("button", { name: "装饰图片", exact: true }).click();
  await expect(greenLayer.getByRole("radio", { name: "文字上方" })).toBeChecked();
  await decorations.getByRole("button", { name: "移除装饰图 绿色.png" }).click();
  await decorations.getByRole("button", { name: "确认装饰图片" }).click();
  await expect(page.locator(".editor-paper-sheet").first().locator("[data-decoration-id]")).toHaveCount(1);
});

/** 用单栏长简历验证分张显示、自由布局与分页预览切换，以及导出与打印页数。 */
test("单栏长简历逐页预览、导出与打印", async ({ page }) => {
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
  await expect(page.locator(".page-size-label")).toContainText(/· [2-9] 页/);
  const pageLabel = await page.locator(".page-size-label").innerText();
  const count = Number(/· (\d+) 页/.exec(pageLabel)![1]);
  const sheets = page.locator(".editor-paper-sheet");
  await expect(sheets).toHaveCount(count);
  await expect(sheets.last()).toHaveAttribute("data-page", String(count));
  const first = (await sheets.first().boundingBox())!;
  const second = (await sheets.nth(1).boundingBox())!;
  expect(first.height / first.width).toBeCloseTo(210 / 148, 2);
  expect(second.height).toBeCloseTo(first.height, 1);
  expect(second.y).toBeGreaterThan(first.y + first.height);
  // 所有经历标题都完整显示，并且在分张之间没有遗漏或重复。
  const headings = await sheets.evaluateAll((pages) => pages.flatMap((sheet) => {
    const clip = sheet.firstElementChild!.getBoundingClientRect();
    return Array.from(sheet.querySelectorAll("h2"))
      .filter((heading) => {
        const bounds = heading.getBoundingClientRect();
        return bounds.top >= clip.top - 1 && bounds.bottom <= clip.bottom + 1;
      })
      .map((heading) => heading.textContent);
  }));
  expect(headings).toEqual(Array.from({ length: 55 }, (_, i) => '项目 ' + (i + 1)));
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  await expect(sheets).toHaveCount(0);
  await expect(page.getByTestId("resume-paper")).toBeVisible();
  // 连续排版模式下打印仍然按计算好的页界分张。
  const printed = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expectPdfSize(printed, 148, 210);
  expect(printed.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(count);
  await page.getByRole("button", { name: "分页预览", exact: true }).click();
  await expect(sheets).toHaveCount(count);
  await page.getByRole("button", { name: "导出简历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "准备好，出发。" });
  await expect(dialog).toBeVisible();
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "导出并下载", exact: true }).click();
  const longPdf = await readFile((await (await pending).path())!);
  expectPdfSize(longPdf, 148, 210);
  expect(longPdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(
    count,
  );
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  // 常规分页预览使用原六点手柄重排章节，结果写回连续纸面。
  const paper = page.getByTestId("resume-paper");
  const regularGrip = sheets.first().getByRole("button", { name: "拖动项目 2", exact: true });
  const destination = sheets.first().locator('[data-paper-drop="section"][data-drop-start]').filter({
    has: page.getByRole("heading", { name: "项目 3", exact: true, includeHidden: true }),
  });
  await regularGrip.scrollIntoViewIfNeeded();
  const start = (await regularGrip.boundingBox())!;
  const drop = (await destination.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(drop.x + drop.width / 2, drop.y + drop.height * 0.8, { steps: 8 });
  await expect(destination).toHaveAttribute("data-drop-highlight", "after");
  await page.mouse.up();
  await expect(paper.locator("h2").nth(1)).toHaveText("项目 3");

  // 纸间空白不是落点，即使拖动中已经命中过有效章节。
  await regularGrip.scrollIntoViewIfNeeded();
  const movedGrip = (await regularGrip.boundingBox())!;
  await page.mouse.move(movedGrip.x + movedGrip.width / 2, movedGrip.y + movedGrip.height / 2);
  await page.mouse.down();
  const earlier = (await destination.boundingBox())!;
  await page.mouse.move(earlier.x + earlier.width / 2, earlier.y + earlier.height * 0.2, { steps: 6 });
  await expect(destination).toHaveAttribute("data-drop-highlight", "before");
  await page.locator(".paper-scroll").evaluate((node) => {
    const first = node.querySelector(".editor-paper-sheet")!;
    node.scrollTop += first.getBoundingClientRect().bottom - node.getBoundingClientRect().top - 80;
  });
  const firstPage = (await sheets.first().boundingBox())!;
  const secondPage = (await sheets.nth(1).boundingBox())!;
  await page.mouse.move(
    secondPage.x + secondPage.width / 2,
    (firstPage.y + firstPage.height + secondPage.y) / 2,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect(paper.locator("h2").nth(2)).toHaveText("项目 2");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(sheets.last()).toBeVisible();
  await expect(sheets).toHaveCount(count);
  // 窄屏的切换随页脚显示，纸张滚动区没有单独的切换行。
  const previewFooter = page.locator(".preview-panel .editor-pane-footer");
  await expect(previewFooter.getByRole("button", { name: "连续排版", exact: true })).toHaveText("分页");
  await page.getByRole("radio", { name: "编辑", exact: true }).click();
  // 手机端收起预览时继续计算最新页数，导出弹窗直接显示结果。
  await source.fill("# 林墨\n\n## 工作经历\n负责产品体验设计。");
  await page.getByRole("button", { name: "导出简历", exact: true }).click();
  await expect(dialog.locator(".export-summary")).toContainText("A5 · 1 页");
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(page.locator(".page-size-label")).toContainText("· 1 页");
  await expect(sheets).toHaveCount(0);
});

/** 验证分页自由布局的跨页拖动、调宽、固定，以及编辑装饰的输出边界。 */
test("分页自由布局可以移动、调宽和固定章节", async ({ page }) => {
  await openEditor(page);
  await choosePaper(page, "A5");
  await page.getByTestId("markdown-source").fill(
    "# 林墨\n\n" + Array.from({ length: 25 }, (_, i) =>
      `## 项目 ${i + 1}\n负责产品设计与工程实现。\n`,
    ).join("\n"),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  const paper = page.getByTestId("resume-paper");
  const sheets = page.locator(".editor-paper-sheet");
  await expect(sheets.nth(1)).toBeVisible();
  // 手机预览可以在分页状态开启自由布局，并沿用原移动手柄。
  const freeLayout = page.getByText("自由布局", { exact: true });
  await freeLayout.click();
  const moveLabel = { name: "自由移动项目 1", exact: true };
  const move = sheets.first().getByRole("button", moveLabel);
  await expect(move).toBeVisible({ timeout: 5000 });
  await move.scrollIntoViewIfNeeded();
  const grip = (await move.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.locator(".paper-scroll").evaluate((node) => {
    const first = node.querySelector(".editor-paper-sheet")!;
    node.scrollTop += first.getBoundingClientRect().bottom - node.getBoundingClientRect().top - 80;
  });
  const nextPage = (await sheets.nth(1).boundingBox())!;
  const targetX = nextPage.x + nextPage.width * 0.7;
  await page.mouse.move(targetX, nextPage.y + 180, { steps: 8 });
  const dragging = sheets.nth(1).locator("[data-section-dragging]");
  await expect(dragging).toContainText("项目 1");
  await expect(sheets.nth(1).locator(".editor-paper-slice")).toHaveCSS("z-index", "20");
  const movingGrip = (await dragging.locator('[data-free-action="move"]').boundingBox())!;
  expect(Math.abs(movingGrip.x + movingGrip.width / 2 - targetX)).toBeLessThanOrEqual(1);
  await page.mouse.up();
  const placed = paper.locator("[data-section-position]");
  await expect(placed).toContainText("项目 1");
  const position = await placed.getAttribute("data-section-y");
  const movedPage = sheets.nth(1);
  // 分页中的尺寸把手同样保存到原章节，再用图钉把位置和尺寸一起固定。
  const width = movedPage.getByRole("button", { name: "调整项目 1框宽", exact: true });
  const edge = (await width.boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 + 15, edge.y + edge.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(placed).toHaveAttribute("style", /--resume-free-section-width: \d+px/);
  const pin = movedPage.getByRole("button", { name: "固定项目 1", exact: true });
  await pin.click();
  await expect(movedPage.getByRole("button", moveLabel)).toBeDisabled();
  await expect.poll(async () => (await localLibrary(page)).resumes[0].appearance.sectionPositions?.['["项目 1",0]'])
    .toMatchObject({ locked: true, widthPx: expect.any(Number) });
  const frame = movedPage.locator("[data-section-position] > .resume-free-section-glass");
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute("data-export-ignore", "true");
  await expect(movedPage.locator("[data-section-position]")).toHaveCSS("padding", "6px");
  await page.emulateMedia({ media: "print" });
  await expect(frame).toBeHidden();
  await expect(movedPage.locator("[data-section-position]")).toHaveCSS("padding", "0px");
  await expect(movedPage.getByRole("button", { name: "解锁项目 1", exact: true })).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  // 固定状态和位置随视图共享，解锁后继续使用连续纸面的移动手柄。
  await expect(paper.getByRole("button", moveLabel)).toBeDisabled();
  await expect(placed).toHaveAttribute("data-section-y", position!);
  await paper.getByRole("button", { name: "解锁项目 1", exact: true }).click();
  await expect(paper.getByRole("button", moveLabel)).toBeEnabled();
});

/** 验证底层把手被遮住，以及跨层叠上下文拖动时活动章位于最上层。 */
test("自由布局重叠时隐藏底层缩放把手", async ({ page }) => {
  const resume = createResume(
    "玻璃框叠放",
    "# 林墨\n\n## 底层\n\n底层正文。\n\n# 第二组\n\n## 上层\n\n上层正文。\n\n## 后续项目\n\n" +
      Array.from({ length: 40 }, (_, index) => `第 ${index + 1} 段项目说明。\n\n`).join(""),
    {
      paperSize: "a5",
      sectionPositions: {
        '["底层",0]': { x: 0.2, y: 150, widthPx: 160, height: 120 },
        '["上层",0]': { x: 0.2, y: 150, widthPx: 160, height: 120 },
      },
    },
  );
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.goto("/editor-v2/" + resume.id);
  await page.getByText("自由布局", { exact: true }).click();
  const firstSheet = page.locator(".editor-paper-sheet").first();
  const lower = { name: "调整底层框宽", exact: true, includeHidden: true };
  const upper = { name: "调整上层框宽", exact: true };
  await expect(firstSheet.getByRole("button", lower)).toHaveCount(1);
  await expect(firstSheet.getByRole("button", lower)).toBeHidden();
  await expect(firstSheet.getByRole("button", upper)).toBeVisible();
  const lowerToolbar = { name: "自由移动底层", exact: true, includeHidden: true };
  await expect(firstSheet.getByRole("button", lowerToolbar)).toHaveCount(1);
  await expect(firstSheet.getByRole("button", lowerToolbar)).toBeHidden();
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  const paper = page.getByTestId("resume-paper");
  await expect(paper.getByRole("button", lower)).toBeHidden();
  await expect(paper.getByRole("button", upper)).toBeVisible();

  // 模拟模板为两组内容建立不同层级，拖动底层章节进入上层章节的范围。
  await page.addStyleTag({ content: `
    .resume-section-flow:has([data-free-section-key*="底层"]) { z-index: 1; }
    .resume-section-flow:has([data-free-section-key*="上层"]) { z-index: 2; pointer-events: none; }
    .resume-section-flow:has([data-free-section-key*="上层"]) [data-section-position] { pointer-events: auto; }
  ` });
  const lowerMove = paper.getByRole("button", { name: "自由移动底层", exact: true });
  const upperMove = paper.getByRole("button", { name: "自由移动上层", exact: true });
  for (let i = 0; i < 4; i++) await upperMove.press("Shift+ArrowLeft");
  await lowerMove.hover();
  const from = (await lowerMove.boundingBox())!;
  const scale = await paper.evaluate((node) => node.getBoundingClientRect().width / (node as HTMLElement).offsetWidth);
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 96 * scale, y, { steps: 6 });
  const active = paper.locator("[data-section-dragging]");
  await expect(active).toContainText("底层正文。");
  const upperToolbar = paper.locator(".resume-free-section-tools").filter({
    has: page.getByRole("button", { name: "自由移动上层", exact: true, includeHidden: true }),
  });
  await expect(upperToolbar).toHaveCSS("opacity", "0");
  await expect(active.locator(".resume-free-section-tools")).toHaveCSS("opacity", "1");
  await expect(active.getByRole("button", { name: "固定底层", exact: true, includeHidden: true })).toBeHidden();
  expect(await active.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.65));
  })).toBe(true);
  await page.mouse.up();
  await expect(active).toHaveCount(0);
  await expect(upperToolbar).toHaveCSS("opacity", "1");
});

/** 点击原位块只提升该块，其他已移动的块在重叠处保持原有前后顺序。 */
test("自由布局置顶原位章节时保留其他块的层级", async ({ page }) => {
  const resume = createResume("原位章节层级",
    "# 林墨\n\n## 原位章\n\n原位章正文。\n\n## 先移动\n\n先移动的正文。\n\n" +
      "# 第二组\n\n## 后移动\n\n后移动的正文。\n\n## 项目\n\n" +
      Array.from({ length: 45 }, (_, index) => `第 ${index + 1} 项说明。\n\n`).join(""),
    {
      paperSize: "a5",
      sectionPositions: {
        '["原位章",0]': { height: 150 },
        '["先移动",0]': { x: 0.2, y: 150, widthPx: 220, height: 220 },
        '["后移动",0]': { x: 0.32, y: 170, widthPx: 200, height: 190 },
      },
    },
  );
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/editor-v2/" + resume.id);
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await page.getByText("自由布局", { exact: true }).click();

  /** 在原位块之外的重叠区实测顶层元素，并验证原位块自身有完整的前景背景。 */
  async function selectInPlace(view: Locator) {
    const inPlace = view.locator("[data-free-section-key]", { hasText: "原位章正文" });
    const earlier = view.locator("[data-free-section-key]", { hasText: "先移动的正文" });
    const later = view.locator("[data-free-section-key]", { hasText: "后移动的正文" });
    await expect(inPlace).toBeVisible();
    await expect(inPlace).not.toHaveAttribute("data-section-position");
    const [inPlaceBox, earlierBox, laterBox] = (await Promise.all([
      inPlace.boundingBox(), earlier.boundingBox(), later.boundingBox(),
    ])).map((box) => box!);
    const point = {
      x: (laterBox.x + Math.min(earlierBox.x + earlierBox.width, laterBox.x + laterBox.width)) / 2,
      y: (inPlaceBox.y + inPlaceBox.height + Math.min(earlierBox.y + earlierBox.height, laterBox.y + laterBox.height)) / 2,
    };
    /** 直接读取重叠点的命中块，避免只检查计算的 z-index 数值。 */
    const topAtOverlap = () => page.evaluate(({ x, y }) =>
      document.elementFromPoint(x, y)?.closest("[data-free-section-key]")?.getAttribute("data-free-section-key"), point);
    // 分别按两种顺序叠放，原位块外的重叠点始终保留最近选中的已移动块。
    for (const [x, top] of [[laterBox.x + laterBox.width - 8, later], [earlierBox.x + 8, earlier]] as const) {
      await page.mouse.click(x, point.y);
      await expect(top).toHaveAttribute("data-free-section-front");
      const key = await top.getAttribute("data-free-section-key");
      expect(await topAtOverlap()).toBe(key);
      await inPlace.locator("h2").click({ position: { x: 5, y: 5 } });
      await expect(inPlace).toHaveAttribute("data-free-section-front");
      expect(await topAtOverlap()).toBe(key);
    }
    const frame = inPlace.locator(".resume-free-section-glass");
    await expect(frame).toBeVisible();
    await expect(frame).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(view.getByRole("button", { name: "自由移动先移动", includeHidden: true })).toBeHidden();
  }

  await selectInPlace(page.locator(".editor-paper-sheet").first());
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  await selectInPlace(page.getByTestId("resume-paper"));
});

/** 手机分页和桌面连续纸面都将左右页眉朝移动手柄收紧并整体移动。 */
test("左右页眉作为一块置顶并拖动", async ({ page }) => {
  const key = '["header","row",0]';
  const resume = createResume("左右页眉自由布局",
    "::: left\n# 林墨\n:::\n::: right\n产品设计师\n:::\n\n## 作品\n\n" +
      Array.from({ length: 45 }, (_, index) => `第 ${index + 1} 项作品说明。\n\n`).join(""),
    { paperSize: "a5" },
  );
  await page.addInitScript((value) => {
    localStorage.setItem("moge.library.v1", JSON.stringify({ version: 1, history: {}, resumes: [value] }));
  }, resume);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/editor-v2/" + resume.id);
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await page.getByText("自由布局", { exact: true }).click();
  const first = page.locator(".editor-paper-sheet").first();
  const paper = page.getByTestId("resume-paper");
  const group = '[data-free-section-key]:has(> .resume-row)';
  const front = "[data-free-section-front]";
  const position = paper.locator(group);
  const moveLabel = { name: "自由移动整组左右布局", exact: true };
  const sides = first.locator(`${group} > .resume-row > div:not([role="separator"])`);
  await expect(sides).toHaveText(["林墨", "产品设计师"]);
  await expect(first.getByRole("button", moveLabel)).toHaveCount(1);
  await expect(first.getByRole("button", { name: /^自由移动(林墨|产品设计师)$/ })).toHaveCount(0);

  // 点击两侧都选择同一个外框，纸面始终只有一个页眉置顶块。
  for (const side of await sides.all()) {
    await side.click({ position: { x: 8, y: 8 } });
    await expect(first.locator(front)).toHaveCount(1);
    await expect(first.locator(front)).toContainText("林墨");
    await expect(first.locator(front)).toContainText("产品设计师");
  }

  /** 第一次拖动向右侧图标收紧，再次拖动时沿用内容宽度。 */
  async function move(view: typeof first) {
    const previousY = await position.getAttribute("data-section-y");
    const row = view.locator(`${group} > .resume-row`);
    const handle = view.getByRole("button", moveLabel);
    await handle.scrollIntoViewIfNeeded();
    const before = (await row.boundingBox())!;
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, box.y + box.height / 2 + 55, { steps: 6 });
    const dragging = view.locator("[data-section-dragging]");
    await expect(dragging).toContainText("产品设计师");
    const grip = (await dragging.locator('[data-free-action="move"]').boundingBox())!;
    expect(Math.abs(grip.x + grip.width / 2 - x)).toBeLessThanOrEqual(1);
    await page.mouse.up();
    await expect(position).toHaveAttribute("data-section-y", /^\d+$/);
    const after = (await row.boundingBox())!;
    if (previousY === null) {
      expect(after.width).toBeLessThan(before.width / 2);
      expect(after.x).toBeGreaterThan(before.x);
    } else {
      await expect(position).not.toHaveAttribute("data-section-y", previousY);
      expect(Math.abs(after.width - before.width)).toBeLessThan(1);
    }
  }
  await move(first);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  await expect(paper.locator(front)).toContainText("林墨");
  await expect(paper.locator(front)).toContainText("产品设计师");
  await move(paper);
  const y = Number(await position.getAttribute("data-section-y"));
  await expect.poll(async () => (await localLibrary(page)).resumes[0].appearance.sectionPositions)
    .toEqual({ [key]: expect.objectContaining({ y }) });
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
