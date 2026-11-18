/** 对外提供的 AI 路由状态。 */
export type RouteInfo = {
  enabled: boolean;
  name: string;
  inputLimit: number;
  revision: string;
};
/** 可向浏览器公开的平台配置，不包含服务端密钥。 */
export type PublicConfig = {
  credits: { initialGrant: number; maxTemplatePrice: number };
  payment: {
    enabled: boolean;
    chainId: number;
    name: string;
    token: string;
    symbol: string;
    decimals: number;
    amount: string;
    recipient: string;
    confirmations: number;
  };
  quotas: {
    freeCount: number;
    vipCount: number;
    freeMB: number;
    vipMB: number;
    freeAI: number;
    vipAI: number;
  };
  ai: Record<"diagnose" | "polish" | "translate", RouteInfo>;
};
/** 平台能力与配置状态的 API 响应。 */
export type Status = {
  database: boolean;
  wallet: boolean;
  collaboration: boolean;
  storage: boolean;
  config: PublicConfig;
};
