import { sidebarWidth } from "../markdown/section-column";
import type { Appearance, Resume, Snapshot, Library } from "@/types/business/resume/model";
import { z } from "zod";
import { resumeTitle } from "./resume-title";
import { resumeMarkdownLimit } from "../markdown/image";
import { paperSizeIds } from "../rendering/paper";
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
export const appearanceSchema = z.object({
  theme: z.string().default("moge"),
  layout: z
    .enum(["classic", "minimal", "line", "serif", "bold", "columns"])
    .optional(),
  // 内置纸样通过固定标识应用专属排版，随简历和发布快照保存。
  paperVariant: z.enum(["gold-studio", "formal-line", "navy-sidebar", "blue-card", "campus-pop", "green-story", "ribbon-sidebar", "ink-ribbon", "consultant"]).nullable().optional(),
  // 旧字段仍表示右栏占比，放宽取值后可让左右任一栏较宽。
  sidebarWidth: z.number().int().min(sidebarWidth.min).max(sidebarWidth.max).optional(),
  // 按纸面布局实例保存左栏比例，并保留旧稿左右布局原先继承的比例。
  columnWidths: z
    .record(z.string(), z.number().int().min(100 - sidebarWidth.max).max(100 - sidebarWidth.min))
    .optional(),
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
  fit: z.boolean().default(false),
  photo: z.string().default(""),
  photoScale: z.number().min(0.25).default(1),
  photoScaleY: z.number().min(0.25).nullable().default(null),
  // 自由旋转保留小数角度和起始框方向，旧简历仍可缺省。
  photoTransform: z.object({
    rotation: z.number().min(0).lt(360),
    flipX: z.boolean(),
    flipY: z.boolean(),
    frameAngle: z.literal([0, 90, 270]).optional(),
  }).optional(),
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
  return librarySchema.parse(JSON.parse(raw));
}
export function fileName(title: string) {
  return title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "墨格简历";
}
