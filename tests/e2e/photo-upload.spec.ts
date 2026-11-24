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
  const size = (await photo.boundingBox())!;
  expect(size.width / size.height).toBeCloseTo(2, 1);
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

test("预览可移动并独立拉伸宽高，八个手柄锚定对边，刷新及导出保留尺寸", async ({
  page,
}) => {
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
  await page.getByRole("button", { name: "放大证件照", exact: true }).click();
  expect((await saved(page)).photoScale).toBeCloseTo(1.1);
  await page.getByRole("button", { name: "缩小证件照", exact: true }).click();
  expect((await saved(page)).photoScale).toBeCloseTo(1);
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
    path: "outputs/ui-review/photo-preview-resize-desktop.png",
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

test("手机上传弹窗完整显示，原图可移动和缩放", async ({ page }) => {
  await openEditor(page, true);
  await upload(page);
  const photo = page.locator("#editor-paper > .resume-photo");
  await photo.focus();
  const size = (await photo.boundingBox())!;
  await page.getByRole("button", { name: "放大证件照", exact: true }).click();
  expect((await photo.boundingBox())!.width).toBeGreaterThan(size.width);
  await dragBy(page, photo, -20, 35);
  expect((await saved(page)).photoPosition).not.toBeNull();
  await page.getByRole("button", { name: "更换证件照", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "上传证件照", exact: true });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "outputs/ui-review/photo-upload-mobile.png" });
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
