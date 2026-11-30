import {
  arbitrum,
  base,
  bsc,
  mainnet,
  optimism,
  polygon,
  xLayer,
} from "viem/chains";

/** 后台收款、钱包切链和签名验证共用的主网配置。BSC 默认使用 BNB Chain 公布的公共节点。 */
export const paymentChains = [
  base,
  mainnet,
  arbitrum,
  optimism,
  polygon,
  {
    ...bsc,
    rpcUrls: { default: { http: ["https://bsc-dataseed.bnbchain.org"] } },
  },
  xLayer,
] as const;
