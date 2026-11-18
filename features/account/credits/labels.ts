import type { CreditEntry } from "@/types/business/account/credits";
/** 各类积分流水的中文标签。 */
export const creditLabels: Record<CreditEntry['kind'], string> = {
  initial: '登录赠送', debit: '模板获取', receipt: '作品收益', subsidy: 'VIP 平台补贴', adjustment: '管理员调整',
};
