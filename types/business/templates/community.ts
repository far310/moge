import type { z } from "zod";
import type { communityDraftSchema } from "@/features/templates/community/community";
import type { Appearance } from "@/types/business/resume/model";
/** 模板投稿、市场卡片和作者工作台共享的 API 契约。 */
export type CommunityDraft = z.infer<typeof communityDraftSchema>;
/** 数据库存储的草稿和发布快照可带首张纸面的 JPEG。 */
export type StoredCommunityDraft = CommunityDraft & { coverImage?: string };
export type CommunityCard = {
  id: string; name: string; description: string; category: string; price: number;
  author: { nickname: string; avatar: string }; versionId: string;
  uses: number; weekUses: number; publishedAt: string; active: boolean;
  unlocked: boolean; acquiredVersion?: string; own: boolean;
  cover?: string;
  paperSize?: Appearance["paperSize"];
};
/** 作者可编辑的稿件及其发布状态。保存草稿的响应可以省略已发布快照修订号。 */
export type AuthorTemplate = {
  id: string; draft: CommunityDraft; draftRevision: number;
  status: 'draft' | 'pending' | 'returned'; reviewReason: string;
  publishedVersion: string | null; publishedRevision?: number | null; active: boolean; updatedAt: string;
  /** 有发布快照时，作者工作台用其外观作为还原基准。 */
  defaultAppearance?: Appearance;
  /** 作者端仅需知道该稿件是否已有封面。 */
  hasCover?: boolean;
  uses: number; earned: number; subsidies: number;
};
