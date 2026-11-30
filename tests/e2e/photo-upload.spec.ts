import { localLibrary } from "./helpers/local-library";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { defaultAppearance } from "@/features/resume/model/model";

async function openEditor(page: Page, mobile = false) {
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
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
            id: "photo-editor",
            title: "证件照交互验收",
            markdown:
              "# 林墨\n产品设计师\n\n## 工作经历\n让复杂的信息变得清楚。",
            appearance,
            plugins: ["photo"],
            createdAt: now,
            updatedAt: now,
          },
        ],
      }),
    );
  }, defaultAppearance);
  await page.goto("/editor-v2/photo-editor");
  await expect(page.getByTestId("markdown-source")).toBeVisible({
    timeout: 30000,
  });
  if (mobile)
    await page.getByRole("radio", { name: "预览", exact: true }).click();
}

async function imageFile(page: Page, width = 640, height = 320) {
  const source = await page.evaluate(
    ({ width, height }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#c5d9ef";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#536fa1";
      ctx.fillRect(0, 0, width / 3, height);
      ctx.fillStyle = "#f6ddbc";
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, height / 4, 0, Math.PI * 2);
      ctx.fill();
      return canvas.toDataURL("image/png");
    },
    { width, height },
  );
  return {
    source,
    file: {
      name: "portrait.png",
      mimeType: "image/png",
      buffer: Buffer.from(source.split(",")[1], "base64"),
    },
  };
}

async function saved(page: Page) {
  return (await localLibrary(page)).resumes[0].appearance;
}

async function upload(page: Page) {
  const { source, file } = await imageFile(page);
  await page.getByRole("button", { name: "上传证件照", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "上传证件照", exact: true });
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(
    dialog.getByRole("img", { name: "证件照原图预览" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "确认使用", exact: true }).click();
  await expect(dialog).toBeHidden();
  const photo = page.locator("#editor-paper > .resume-photo");
  await expect(photo).toBeVisible();
  await expect
    .poll(async () =>
      photo.evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(640);
  return source;
}

async function dragBy(page: Page, locator: Locator, dx: number, dy: number) {
  const rect = (await locator.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    rect.x + rect.width / 2 + dx,
    rect.y + rect.height / 2 + dy,
    { steps: 8 },
  );
  await page.mouse.up();
}

test("上传窗口默认保留原文件，取消不修改，裁剪由用户主动选择", async ({
  page,
}) => {
  await openEditor(page);
  let fileChoosers = 0;
  page.on("filechooser", () => fileChoosers++);
  await page.getByRole("button", { name: "上传证件照", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "上传证件照", exact: true });
  await expect(dialog).toBeVisible();
  expect(fileChoosers).toBe(0);
  await expect(dialog.getByRole("button", { name: "确认使用" })).toBeDisabled();
  const { source, file } = await imageFile(page);
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "wrong.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("bad"),
  });
  await expect(dialog.getByRole("alert")).toHaveText(
    "请选择 PNG、JPG 或 WebP 图片",
  );
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ ...file, buffer: Buffer.alloc(1024 * 1024 + 1) });
  await expect(dialog.getByRole("alert")).toContainText("不能超过 1 MB");
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ ...file, buffer: Buffer.from("not an image") });
  await expect(dialog.getByRole("alert")).toContainText("图片无法读取");
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(
    dialog.getByRole("img", { name: "证件照原图预览" }),
  ).toBeVisible();
  await expect(dialog.getByRole("slider")).toHaveCount(0);
  expect((await saved(page)).photo).toBe("");
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  expect((await saved(page)).photo).toBe("");
  await upload(page);
  expect((await saved(page)).photo).toBe(source);
  const photo = page.locator("#editor-paper > .resume-photo");
  // 首次上传放大纸面尺寸，横图仍按原始比例显示。
  await expect(photo).toHaveCSS("width", "120px");
  await expect(photo).toHaveCSS("height", "60px");
  await page.getByRole("button", { name: "更换证件照", exact: true }).click();
  await expect(
    dialog.getByRole("img", { name: "证件照原图预览" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "裁剪照片", exact: true }).click();
  const zoom = dialog.getByRole("slider", { name: "照片缩放" });
  await zoom.focus();
  await zoom.press("ArrowRight");
  await dialog.getByRole("button", { name: "使用原图", exact: true }).click();
  await dialog.getByRole("button", { name: "确认使用", exact: true }).click();
  expect((await saved(page)).photo).toBe(source);
  await page.getByRole("button", { name: "更换证件照", exact: true }).click();
  await dialog.getByRole("button", { name: "裁剪照片", exact: true }).click();
  await zoom.focus();
  await zoom.press("ArrowRight");
  await dialog.getByRole("button", { name: "确认使用", exact: true }).click();
  await expect
    .poll(async () =>
      photo.evaluate((img: HTMLImageElement) => [
        img.naturalWidth,
        img.naturalHeight,
      ]),
    )
    .toEqual([295, 413]);
  expect((await saved(page)).photo).not.toBe(source);
});

/** 固定状态刷新后保留，分页中解锁可直接拖拽坐标与尺寸。 */
test("证件照图钉固定拖动并可在分页预览解锁", async ({ page }) => {
  await openEditor(page);
  await upload(page);
  const photo = page.locator("#editor-paper > .resume-photo");
  await photo.focus();
  const pin = page.getByRole("button", { name: "固定证件照" });
  const pinBefore = (await pin.boundingBox())!;
  await pin.click();
  await expect(page.getByRole("button", { name: "解锁证件照" })).toHaveAttribute("aria-pressed", "true");
  expect((await page.getByRole("button", { name: "解锁证件照" }).boundingBox())!.x).toBeCloseTo(pinBefore.x, 0);
  const pinned = await photo.boundingBox();
  await dragBy(page, photo, -90, 80);
  expect(await photo.boundingBox()).toEqual(pinned);
  await expect.poll(async () => (await saved(page)).photoLocked).toBe(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "解锁证件照" })).toBeVisible();
  await page.getByTestId("markdown-source").fill("# 林墨\n\n" +
    Array.from({ length: 100 }, (_, index) => `第 ${index + 1} 项说明。\n\n`).join(""));
  const paged = page.locator(".editor-paper-sheet").first().locator("[data-paged-photo]");
  const pagedPhoto = paged.locator(".resume-photo");
  await paged.getByRole("button", { name: "解锁证件照" }).click();
  await expect.poll(async () => (await saved(page)).photoLocked).toBe(false);
  const before = (await pagedPhoto.boundingBox())!;
  await dragBy(page, pagedPhoto, -45, 34);
  await expect.poll(async () => (await pagedPhoto.boundingBox())!.x - before.x).toBeCloseTo(-45, 0);
  await expect.poll(async () => (await pagedPhoto.boundingBox())!.y - before.y).toBeCloseTo(34, 0);
  await pagedPhoto.focus();
  const side = paged.getByRole("button", { name: "从右边拉伸证件照" });
  const movedWidth = (await pagedPhoto.boundingBox())!.width;
  const previousScale = (await saved(page)).photoScale;
  await dragBy(page, side, 13, 0);
  await expect.poll(async () => (await pagedPhoto.boundingBox())!.width - movedWidth).toBeCloseTo(13, 0);
  await expect.poll(async () => (await saved(page)).photoScale).toBeGreaterThan(previousScale);
  const savedPosition = (await saved(page)).photoPosition;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByRole("radio", { name: "预览", exact: true }).click();
  await expect(pagedPhoto).toHaveAttribute("data-movable", "true");
  await pagedPhoto.press("Shift+ArrowLeft");
  await expect.poll(async () => (await saved(page)).photoPosition?.x).toBeCloseTo(savedPosition!.x - 10, 0);
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  await expect(photo).toHaveAttribute("data-movable", "true");
});

test("预览可移动并独立拉伸宽高，八个手柄锚定对边，刷新及导出保留尺寸", async ({
  page,
}, testInfo) => {
  await openEditor(page);
  const original = await upload(page);
  const photo = page.locator("#editor-paper > .resume-photo");
  const before = (await photo.boundingBox())!;
  await dragBy(page, photo, -120, 100);
  const moved = (await photo.boundingBox())!;
  expect(moved.x - before.x).toBeCloseTo(-120, 0);
  expect(moved.y - before.y).toBeCloseTo(100, 0);
  await photo.focus();
  await expect(page.locator(".resume-photo-resize")).toHaveCount(8);
  // 照片共用短手柄样式，横边和四角继续提示各自的拉伸方向。
  await expect.poll(() => page.locator('.resume-photo-resize[data-edge="n"]').evaluate((handle) =>
    getComputedStyle(handle, "::after").rotate)).toBe("90deg");
  await expect.poll(() => page.locator('.resume-photo-resize[data-edge="se"]').evaluate((handle) =>
    getComputedStyle(handle, "::after").rotate)).toBe("-45deg");
  await page.getByRole("button", { name: "放大证件照", exact: true }).click();
  expect((await saved(page)).photoScale).toBeCloseTo(1.6);
  await page.getByRole("button", { name: "缩小证件照", exact: true }).click();
  expect((await saved(page)).photoScale).toBeCloseTo(1.5);
  for (const [edge, dx, dy] of [
    ["e", 12, 0],
    ["s", 0, 6],
    ["w", -12, 0],
    ["n", 0, -6],
    ["se", 8, 11],
    ["sw", -8, 11],
    ["ne", 8, -11],
    ["nw", -8, -11],
  ] as const) {
    await photo.focus();
    const initial = (await photo.boundingBox())!;
    await dragBy(
      page,
      page.locator('.resume-photo-resize[data-edge="' + edge + '"]'),
      dx,
      dy,
    );
    const resized = (await photo.boundingBox())!;
    expect(resized.width - initial.width).toBeCloseTo(Math.abs(dx), 0);
    expect(resized.height - initial.height).toBeCloseTo(Math.abs(dy), 0);
    if (edge.includes("w"))
      expect(resized.x + resized.width).toBeCloseTo(
        initial.x + initial.width,
        0,
      );
    if (edge.includes("n"))
      expect(resized.y + resized.height).toBeCloseTo(
        initial.y + initial.height,
        0,
      );
  }
  const appearance = await saved(page);
  expect(appearance.photo).toBe(original);
  expect(appearance.photoScale).not.toBeCloseTo(
    appearance.photoScaleY ?? appearance.photoScale,
    1,
  );
  expect(await photo.evaluate((img) => getComputedStyle(img).objectFit)).toBe(
    "fill",
  );
  const finalSize = await photo.boundingBox();
  await photo.focus();
  await page.screenshot({
    path: testInfo.outputPath("photo-preview-resize-desktop.png"),
  });
  await page.reload();
  await expect(photo).toBeVisible();
  await expect
    .poll(async () => (await saved(page)).photoScale)
    .toBe(appearance.photoScale);
  expect((await saved(page)).photoScaleY).toBe(appearance.photoScaleY);
  expect((await saved(page)).photoPosition).toEqual(appearance.photoPosition);
  const restored = (await photo.boundingBox())!;
  expect(restored.width).toBeCloseTo(finalSize!.width, 0);
  expect(restored.height).toBeCloseTo(finalSize!.height, 0);
  await page.getByRole("button", { name: "按 100% 显示", exact: true }).click();
  await photo.focus();
  await photo.press("Shift+ArrowLeft");
  await expect
    .poll(async () => (await saved(page)).photoPosition?.x)
    .toBeLessThan(appearance.photoPosition!.x);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".resume-photo-controls")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "导出简历", exact: true }).click();
  const exportDialog = page.getByRole("dialog", {
    name: "准备好，出发。",
    exact: true,
  });
  await exportDialog.getByRole("radio", { name: /高清长图/ }).click();
  const download = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "导出并下载" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

test("拉宽拉高和整体放大没有倍数或纸张尺寸上限，超大照片刷新后保留", async ({
  page,
}) => {
  await openEditor(page);
  // 超高照片的下边会跨出单页，先显式选中连续预览再验证尺寸无上限。
  const source = page.getByTestId("markdown-source");
  await source.fill("# 林墨\n\n" +
    Array.from({ length: 80 }, (_, index) => `第 ${index + 1} 项说明。\n\n`).join(""));
  await page.getByRole("button", { name: "连续排版", exact: true }).click();
  await source.fill("# 林墨\n产品设计师\n\n## 工作经历\n让复杂的信息变得清楚。");
  const original = await upload(page);
  const photo = page.locator("#editor-paper > .resume-photo");
  await dragBy(page, photo, -450, 30);
  const before = (await photo.boundingBox())!;
  const right = page.locator('.resume-photo-resize[data-edge="e"]');
  const bottom = page.locator('.resume-photo-resize[data-edge="s"]');
  await photo.focus();
  for (let i = 0; i < 90; i++) await right.press("Shift+ArrowRight");
  for (let i = 0; i < 120; i++) await bottom.press("Shift+ArrowDown");
  const large = await saved(page);
  expect(large.photoScale).toBeGreaterThan(10);
  expect(large.photoScaleY).toBeGreaterThan(20);
  const stretched = (await photo.boundingBox())!;
  const paper = (await page.locator("#editor-paper").boundingBox())!;
  expect(stretched.width).toBeGreaterThan(paper.width);
  expect(stretched.height).toBeGreaterThan(paper.height);
  expect(stretched.x).toBeCloseTo(before.x, 0);
  expect(stretched.y).toBeCloseTo(before.y, 0);
  await photo.focus();
  const enlarge = page.getByRole("button", { name: "放大证件照", exact: true });
  await expect(enlarge).toBeEnabled();
  await enlarge.press("Enter");
  expect((await saved(page)).photoScale).toBeGreaterThan(large.photoScale);
  await expect
    .poll(async () => (await saved(page)).photoScaleY)
    .toBeGreaterThan(large.photoScaleY!);
  const final = await photo.boundingBox();
  await page.reload();
  await expect(photo).toBeVisible();
  await expect
    .poll(async () =>
      photo.evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(640);
  expect((await saved(page)).photo).toBe(original);
  const restored = (await photo.boundingBox())!;
  expect(restored.width).toBeCloseTo(final!.width, 0);
  expect(restored.height).toBeCloseTo(final!.height, 0);
});

/** 验证手机纸面上的直角快捷操作、角落触控旋转及刷新保存。 */
test("手机证件照可旋转翻转并保留调整", async ({ page }) => {
  await openEditor(page, true);
  await upload(page);
  const photo = page.locator("#editor-paper > .resume-photo");
  await photo.focus();
  const before = (await photo.boundingBox())!;
  const menu = page.getByRole("button", { name: "旋转与翻转证件照", exact: true });
  await menu.click();
  await page.getByRole("menuitem", { name: "向左旋转 90°" }).click();
  await expect(photo).toHaveCSS("rotate", "270deg");
  const turned = (await photo.boundingBox())!;
  expect(turned.width).toBeCloseTo(before.height, 0);
  expect(turned.height).toBeCloseTo(before.width, 0);
  await photo.focus();
  await menu.click();
  await page.getByRole("menuitem", { name: "垂直翻转" }).click();
  await expect(photo).toHaveCSS("scale", "-1 1");
  await expect.poll(async () => (await saved(page)).photoTransform)
    .toEqual({ rotation: 270, flipX: false, flipY: true });
  await page.reload();
  const preview = page.getByRole("radio", { name: "预览", exact: true });
  if (await preview.isVisible()) await preview.click();
  await expect(photo).toHaveCSS("rotate", "270deg");
  await expect(photo).toHaveCSS("scale", "-1 1");
  await photo.focus();
  const edge = page.getByRole("button", { name: "从右边拉伸证件照" });
  const grip = (await edge.boundingBox())!;
  const restored = (await photo.boundingBox())!;
  expect(grip.x + grip.width / 2).toBeCloseTo(restored.x + restored.width, 0);
  await dragBy(page, edge, 8, 0);
  await expect.poll(async () => (await photo.boundingBox())!.width).toBeGreaterThan(restored.width);

  await photo.focus();
  // 折角沿选框对角线布置，避免图标偏移到缩放柄所在的两侧。
  const oppositeHandle = page.getByRole("button", { name: "从右下角自由旋转证件照" });
  await expect(oppositeHandle).toBeVisible();
  const handle = page.getByRole("button", { name: "从左上角自由旋转证件照" });
  await expect(handle).toBeVisible();
  const corner = (await handle.boundingBox())!;
  const oppositeCorner = (await oppositeHandle.boundingBox())!;
  const sized = (await photo.boundingBox())!;
  expect(corner.x + corner.width).toBeLessThan(sized.x);
  expect(corner.y + corner.height).toBeLessThan(sized.y);
  expect(oppositeCorner.x).toBeGreaterThan(sized.x + sized.width);
  expect(oppositeCorner.y).toBeGreaterThan(sized.y + sized.height);
  const centerX = sized.x + sized.width / 2;
  const centerY = sized.y + sized.height / 2;
  const dx = corner.x + corner.width / 2 - centerX;
  const dy = corner.y + corner.height / 2 - centerY;
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x: centerX + dx, y: centerY + dy }],
  });
  for (const degrees of [-8, -16, -28, -38]) {
    const radians = degrees * Math.PI / 180;
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{
      x: centerX + dx * Math.cos(radians) - dy * Math.sin(radians),
      y: centerY + dx * Math.sin(radians) + dy * Math.cos(radians),
    }] });
  }
  await expect(photo).toHaveCSS("rotate", /23[1-3](?:\.\d+)?deg/);
  const rotating = (await photo.boundingBox())!;
  expect(rotating.x + rotating.width / 2).toBeCloseTo(centerX, 0);
  expect(rotating.y + rotating.height / 2).toBeCloseTo(centerY, 0);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(async () => (await saved(page)).photoTransform).toMatchObject({
    frameAngle: 270, flipX: false, flipY: true,
  });
  await page.reload();
  if (await preview.isVisible()) await preview.click();
  await expect(photo).toHaveCSS("rotate", /23[1-3](?:\.\d+)?deg/);
});

/** 窄屏更换原图后继续使用在纸面上选定的尺寸和位置。 */
test("手机上传弹窗完整显示，换图保留尺寸和位置", async ({ page }, testInfo) => {
  await openEditor(page, true);
  await upload(page);
  const photo = page.locator("#editor-paper > .resume-photo");
  await photo.focus();
  const size = (await photo.boundingBox())!;
  await page.getByRole("button", { name: "放大证件照", exact: true }).click();
  expect((await photo.boundingBox())!.width).toBeGreaterThan(size.width);
  await dragBy(page, photo, -20, 35);
  const adjusted = await saved(page);
  expect(adjusted.photoPosition).not.toBeNull();
  await page.getByRole("button", { name: "更换证件照", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "上传证件照", exact: true });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath("photo-upload-mobile.png") });
  const replacement = await imageFile(page, 800, 400);
  await dialog.locator('input[type="file"]').setInputFiles(replacement.file);
  await expect(dialog.getByRole("img", { name: "证件照原图预览" })).toHaveAttribute("src", replacement.source);
  await dialog.getByRole("button", { name: "确认使用", exact: true }).click();
  await expect(photo).toHaveAttribute("src", replacement.source);
  await expect.poll(async () => (await saved(page)).photo).toBe(replacement.source);
  expect(await saved(page)).toMatchObject({
    photoPosition: adjusted.photoPosition,
    photoScale: adjusted.photoScale,
    photoScaleY: adjusted.photoScaleY,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
