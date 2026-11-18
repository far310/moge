import type { z } from "zod";
import type { appearanceSchema, resumeSchema, snapshotSchema, librarySchema } from "@/features/resume/model/model";

/** 与简历模型校验一致的外观、原稿、快照和本地库契约。 */
export type Appearance = z.infer<typeof appearanceSchema>;
export type Resume = z.infer<typeof resumeSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type Library = z.infer<typeof librarySchema>;
