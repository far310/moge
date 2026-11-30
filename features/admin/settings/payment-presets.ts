import {
  arbitrum,
  base,
  bsc,
  mainnet,
  optimism,
  polygon,
  xLayer,
} from "viem/chains";
import type { paymentChains } from "@/config/payment-chains";

/** 平台当前接受的稳定币符号，自定义合约仍须在发布前通过链上校验。 */
export const paymentSymbols = ["USDC", "USDT", "DAI", "USDS"] as const;

/** Circle 原生 USDC 的主网地址，精度统一为 6。未列出的网络需手动配置代币。
 * 参考 https://developers.circle.com/stablecoins/usdc-contract-addresses
 */
const nativeUsdc: Partial<
  Record<(typeof paymentChains)[number]["id"], `0x${string}`>
> = {
  [base.id]: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  [mainnet.id]: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  [arbitrum.id]: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  [optimism.id]: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
  [polygon.id]: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
  [xLayer.id]: "0xB6CEceAB302E2E4948951eE7843FC24E92933061",
};

/** 收款选择器使用的链上代币参数与展示名称。 */
type TokenPreset = {
  symbol: (typeof paymentSymbols)[number];
  token: `0x${string}`;
  decimals: number;
  label: string;
  name: string;
};

/** 返回指定网络的快捷预设。BSC 合约在链上报告 USDT 与 18 位精度。 */
export function getPaymentTokenPreset(
  chainId: (typeof paymentChains)[number]["id"],
): TokenPreset | undefined {
  if (chainId === bsc.id)
    return {
      symbol: "USDT",
      token: "0x55d398326f99059fF775485246999027B3197955",
      decimals: 18,
      label: "USDT · Binance-Peg",
      name: "Binance-Peg USDT",
    };
  const token = nativeUsdc[chainId];
  if (token)
    return {
      symbol: "USDC",
      token,
      decimals: 6,
      label: "USDC · Circle 原生",
      name: "原生 USDC",
    };
}
