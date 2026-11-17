import { z } from 'zod';
import { appearanceSchema } from './model';
export const communityDraftSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1000).default(''),
  category: z.string().trim().min(1).max(50).default('通用'),
  markdown: z.string().min(1).max(150000),
  appearance: appearanceSchema,
  price: z.number().int().min(0).max(1000000).default(0),
});
export type CommunityDraft = z.infer<typeof communityDraftSchema>;
export type CommunityCard = {
  id: string; name: string; description: string; category: string; price: number;
  author: { nickname: string; avatar: string }; versionId: string;
  uses: number; weekUses: number; publishedAt: string; active: boolean;
  unlocked: boolean; acquiredVersion?: string; own: boolean;
};
export type AuthorTemplate = {
  id: string; draft: CommunityDraft; draftRevision: number;
  status: 'draft' | 'pending' | 'returned'; reviewReason: string;
  publishedVersion: string | null; active: boolean; updatedAt: string;
  uses: number; earned: number; subsidies: number;
};
export type CreditEntry = {
  id: string; kind: 'initial'|'debit'|'receipt'|'subsidy'|'adjustment';
  amount: number; balance: number; reason: string; createdAt: string; templateId?: string;
};
export const creditLabels: Record<CreditEntry['kind'], string> = {
  initial: '登录赠送', debit: '模板获取', receipt: '作品收益', subsidy: 'VIP 平台补贴', adjustment: '管理员调整',
};
