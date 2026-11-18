import type { resumeIconNames } from "@/features/resume/config/icon-names";

/** 简历内容和图标选择界面共享的内置名称。 */
export type ResumeIconName = (typeof resumeIconNames)[number];

/** 图标选择器使用的分类。 */
export type ResumeIconCategory = "联系" | "经历" | "社交" | "成就";
