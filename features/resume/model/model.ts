import { sidebarWidth } from "../markdown/section-column";
import type { Appearance, Resume, Snapshot, Library } from "@/types/business/resume/model";
import { z } from "zod";
import { resumeTitle } from "./resume-title";
import { resumeMarkdownLimit } from "../markdown/image";
import { paperSizeIds } from "../rendering/paper";
import { isPaperImage, paperDecorationLimit } from "../rendering/paper-images";
import { normalizeCollectionMarkdown } from "../markdown/collection-import";
export const pluginIds = [
  "check",
  "fit",
  "sync",
  "font",
  "color",
  "photo",
  "spacing",
  "size",
  "css",
] as const;
/** 框的手动宽高以未缩放的像素保存，高度作为正文框的下限。 */
const sectionBoxSize = {
  widthPx: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
};

/** 校验内嵌位图与平台装饰资源，限制单图大小以兼容现有保存通道。 */
const paperImageSchema = z.string().refine(isPaperImage);

/** 证件照和装饰图使用相同的旋转与翻转格式。 */
const paperImageTransform = z.object({
  rotation: z.number().min(0).lt(360),
  flipX: z.boolean(),
  flipY: z.boolean(),
  frameAngle: z.literal([0, 90, 270]).optional(),
});

/** 纸面图片的定位和透明度以百分比保存。 */
const paperPercent = z.number().min(0).max(100);

/** 简历外观随本地、云端、模板及分享快照保存，旧稿可缺省自由布局和纸张图片。 */
export const paperAppearanceSchema = z.object({
  /** 首个独立双栏后的通栏正文另起一页，按渲染后的章节位置换页。 */
  breakAfterOpeningColumns: z.literal(true).optional(),
  theme: z.string().default("moge"),
  // 两个工作区都记录基础样式选项，旧稿按原有主题与纸面版式推断。
  templateBaseStyle: z.enum(["custom", "preset"]).optional(),
  layout: z
    .enum(["classic", "minimal", "line", "serif", "bold", "columns"])
    .optional(),
  // 内置纸样通过固定标识应用专属排版，随简历和发布快照保存。
  // 仅用于读取旧版图集简历，读取后会迁移到普通 Markdown 和外观字段。
  collectionId: z.string().regex(/^[1-5]-\d{3}$/).optional(),
  collectionPrimary: z.string().regex(/^p\d+$/).optional(),
  collectionPhotos: z.record(z.string().regex(/^p\d+$/), z.string()).optional(),
  paperVariant: z.enum(["gold-studio", "formal-line", "navy-sidebar", "blue-card", "campus-pop", "green-story", "ribbon-sidebar", "ink-ribbon", "consultant"]).nullable().optional(),
  // 旧字段仍表示右栏占比，放宽取值后可让左右任一栏较宽。
  sidebarWidth: z.number().int().min(sidebarWidth.min).max(sidebarWidth.max).optional(),
  // 整页侧栏可以从原稿章节生成，null 表示恢复普通流排。
  templateSidebar: z.enum(["left", "right"]).nullable().optional(),
  // 按纸面布局实例保存左栏比例，并保留旧稿左右布局原先继承的比例。
  columnWidths: z
    .record(z.string(), z.number().int().min(100 - sidebarWidth.max).max(100 - sidebarWidth.min))
    .optional(),
  // 固定状态随已放置章节保存；只调尺寸的章节继续留在原有排版中。
  sectionPositions: z.record(z.string(), z.union([
    z.object({
      x: z.number().min(0).max(1),
      y: z.number().min(0),
      width: z.number().gt(0).max(1).optional(),
      locked: z.boolean().optional(),
      // 仅时间轴上的自由章节保存节点身份，随章节一起移动或恢复流排。
      timelineStop: z.literal(true).optional(),
      // AI 章节以设计坐标作为起点，排版时按实际文字高度避让。
      avoidOverlap: z.literal(true).optional(),
      ...sectionBoxSize,
    }),
    z.object({ ...sectionBoxSize, x: z.never().optional(), y: z.never().optional() })
      .refine(({ widthPx, height }) => widthPx !== undefined || height !== undefined),
  ])).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default("#4f5ee8"),
  font: z.enum(["sans", "serif", "mono"]).default("sans"),
  fontSize: z.number().min(9).max(18).default(12),
  lineHeight: z.number().min(1.2).max(2.4).default(1.65),
  pagePadding: z.number().min(24).max(70).default(44),
  paperSize: z.enum(paperSizeIds).default("a4"),
  paperColor: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default("#ffffff"),
  // 背景图与装饰图独立于正文，尺寸和位置按纸张百分比保存。
  paperBackground: paperImageSchema.nullable().optional(),
  paperBackgroundStyle: z.object({
    fit: z.enum(["cover", "contain"]),
    x: paperPercent,
    y: paperPercent,
    zoom: z.number().min(100).max(300),
    opacity: paperPercent,
  }).optional(),
  paperDecorations: z.array(z.object({
    id: z.string().uuid(),
    name: z.string().max(120),
    src: paperImageSchema,
    x: paperPercent,
    y: paperPercent,
    width: z.number().min(5).max(100),
    height: z.number().min(2).max(500).optional(),
    ratio: z.number().positive().optional(),
    orientation: paperImageTransform.optional(),
    // 旧稿和新添加的装饰图缺省时都画在文字下方。
    layer: z.enum(["behind", "front"]).optional(),
    // 图钉固定单张装饰的纸面位置、尺寸和方向。
    locked: z.boolean().optional(),
  })).max(paperDecorationLimit).optional(),
  fit: z.boolean().default(false),
  photo: z.string().default(""),
  photoScale: z.number().min(0.25).default(1),
  photoScaleY: z.number().min(0.25).nullable().default(null),
  // 旧简历缺省时仍可拖动证件照。
  photoLocked: z.boolean().optional(),
  // 自由旋转保留小数角度和起始框方向，旧简历仍可缺省。
  photoTransform: paperImageTransform.optional(),
  photoPosition: z
    .object({
      x: z.number().min(0),
      y: z.number().min(0),
      unit: z.literal("px").optional(),
    })
    .refine(
      (position) =>
        position.unit === "px" || (position.x <= 1 && position.y <= 1),
    )
    .nullable()
    .default(null),
  // 基础样式只保存偏离内置版式的声明，旧稿缺省时继续使用内置样式。
  baseCss: z.string().max(12000).optional(),
  css: z.string().default(""),
});
/** 切换到预设时需要保留的自定义样式，不包含照片或正文布局记录。 */
export const customBaseAppearanceSchema = paperAppearanceSchema.pick({
  theme: true,
  layout: true,
  paperVariant: true,
  templateSidebar: true,
  color: true,
  font: true,
  css: true,
  baseCss: true,
});

/** 原稿保存可恢复的自定义样式和当前平台模板，模板发布校验仅使用纸面外观。 */
export const appearanceSchema = paperAppearanceSchema.extend({
  customBaseAppearance: customBaseAppearanceSchema.optional(),
  appliedTemplate: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
  }).nullable().optional(),
});
export const resumeSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(80),
  markdown: z.string().max(resumeMarkdownLimit),
  appearance: appearanceSchema,
  plugins: z
    .array(z.enum(pluginIds))
    .default([
      "check",
      "fit",
      "sync",
      "font",
      "color",
      "photo",
      "spacing",
      "size",
    ]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const snapshotSchema = z.object({
  id: z.string(),
  savedAt: z.string(),
  label: z.string(),
  resume: resumeSchema,
});
export const librarySchema = z.object({
  version: z.literal(1),
  resumes: z.array(resumeSchema),
  history: z.record(z.string(), z.array(snapshotSchema)),
});
export const defaultAppearance: Appearance = appearanceSchema.parse({});
export const emptyLibrary = (): Library => ({
  version: 1,
  resumes: [],
  history: {},
});
export function createResume(
  title: string | undefined,
  markdown: string,
  appearance: Partial<Appearance> = {},
): Resume {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: resumeTitle(markdown, title),
    markdown,
    appearance: { ...defaultAppearance, ...appearance },
    plugins: [
      "check",
      "fit",
      "sync",
      "font",
      "color",
      "photo",
      "spacing",
      "size",
    ],
    createdAt: now,
    updatedAt: now,
  };
}
export function addSnapshot(
  library: Library,
  resume: Resume,
  label = "手动保存",
): Library {
  const last = library.history[resume.id]?.[0];
  if (
    last &&
    JSON.stringify({ ...last.resume, updatedAt: "" }) ===
      JSON.stringify({ ...resume, updatedAt: "" })
  )
    return library;
  const snapshot: Snapshot = {
    id: crypto.randomUUID(),
    savedAt: new Date().toISOString(),
    label,
    resume: structuredClone(resume),
  };
  return {
    ...library,
    history: {
      ...library.history,
      [resume.id]: [snapshot, ...(library.history[resume.id] || [])].slice(
        0,
        30,
      ),
    },
  };
}
export function restoreSnapshot(
  library: Library,
  id: string,
  snapshot: Snapshot,
): Library {
  const current = library.resumes.find((r) => r.id === id);
  if (!current) return library;
  const protectedLibrary = addSnapshot(library, current, "恢复前备份");
  return {
    ...protectedLibrary,
    resumes: protectedLibrary.resumes.map((r) =>
      r.id === id
        ? {
            ...snapshot.resume,
            id,
            createdAt: current.createdAt,
            updatedAt: new Date().toISOString(),
          }
        : r,
    ),
  };
}
export function parseLibrary(raw: string): Library {
  return migrateCollectionLibrary(librarySchema.parse(JSON.parse(raw)));
}

/** 将早期坐标覆盖式图集简历一次性转为平台原生 Markdown。 */
export function migrateCollectionLibrary(library: Library): Library {
  const migrateResume = (resume: Resume): Resume => {
    if (!resume.appearance.collectionId) return resume;
    const { collectionId: _id, collectionPrimary: _primary, collectionPhotos: _photos, ...appearance } = resume.appearance;
    return {
      ...resume,
      markdown: normalizeCollectionMarkdown(resume.markdown, resume.title),
      appearance,
    };
  };
  return {
    ...library,
    resumes: library.resumes.map(migrateResume),
    history: Object.fromEntries(Object.entries(library.history).map(([id, snapshots]) => [
      id,
      snapshots.map((snapshot) => ({ ...snapshot, resume: migrateResume(snapshot.resume) })),
    ])),
  };
}
export function fileName(title: string) {
  return title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "墨格简历";
}
