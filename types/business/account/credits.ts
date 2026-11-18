/** 积分流水的一条记录及其业务分类。 */
export type CreditEntry = {
  id: string; kind: 'initial'|'debit'|'receipt'|'subsidy'|'adjustment';
  amount: number; balance: number; reason: string; createdAt: string; templateId?: string;
};
