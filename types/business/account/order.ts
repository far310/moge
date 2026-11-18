/** 客户端验证会员付款所需的订单及其支付参数。 */
export type PayOrder = {
  id: string;
  wallet: string;
  status: string;
  txHash?: string | null;
  submittedHash?: string | null;
  reason?: string | null;
  createdAt: string;
  payment: {
    chainId: number;
    name: string;
    token: string;
    symbol: string;
    amount: string;
    decimals: number;
    recipient: string;
    confirmations: number;
  };
};
