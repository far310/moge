import type { z } from "zod";
import type { communityDraftSchema } from "@/features/templates/community/community";
/** 模板投稿、市场卡片和作者工作台共享的 API 契约。 */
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
