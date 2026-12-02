import { z } from 'zod';
import { paperAppearanceSchema } from '@/features/resume/model/model';
import { templateCustomAppearanceSchema, templateSampleAppearance, templateSampleMarkdown } from '../config/template-workbench';
import { generalTemplateLabel } from '../config/template-dictionary';
import type { AuthorTemplate } from "@/types/business/templates/community";
/** 校验投稿草稿中的简历内容、外观与定价。 */
export const communityDraftSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1000).default(''),
  // 旧稿缺省岗位，继续使用原分类和作品说明。
  role: z.string().trim().max(100).optional(),
  category: z.string().trim().min(1).max(50).default(generalTemplateLabel),
  markdown: z.string().min(1).max(150000),
  appearance: paperAppearanceSchema,
  // 切换基础主题时暂存自定义外观，公开版本仅保留最终外观。
  customAppearance: templateCustomAppearanceSchema.nullable().optional(),
  price: z.number().int().min(0).max(1000000).default(0),
});

/** 社区工作台展示完整示例，手动新建时不预置证件照。 */
export const newCommunityDraft = {
  name: "我的原创模板",
  description: "",
  role: generalTemplateLabel,
  category: generalTemplateLabel,
  markdown: templateSampleMarkdown,
  appearance: templateSampleAppearance,
  price: 0,
};

/** 当前修订已审核时显示实际在架状态，更新的稿件仍按草稿或审核状态显示。 */
export function submissionStatus(row: AuthorTemplate) {
  if (row.status === "draft" && row.publishedRevision === row.draftRevision) {
    return row.active ? "已发布" : "已下架";
  }
  return { draft: "草稿", pending: "审核中", returned: "退回修改" }[row.status];
}
