import { z } from 'zod';
import { appearanceSchema } from '@/features/resume/model/model';
/** 校验投稿草稿中的简历内容、外观与定价。 */
export const communityDraftSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1000).default(''),
  category: z.string().trim().min(1).max(50).default('通用'),
  markdown: z.string().min(1).max(150000),
  appearance: appearanceSchema,
  price: z.number().int().min(0).max(1000000).default(0),
});
