/** 浏览器按钱包地址保留最近实际连接的链，用于会话先于钱包重连时的身份展示。 */
const storagePrefix = "moge:wallet-network:";
const changedEvent = "moge:wallet-network-change";

/** 读取该地址曾实际连接的链，旧会话可能没有记录。 */
export function readWalletNetwork(address?: string): number | undefined {
  if (!address || typeof window === "undefined") return undefined;
  try {
    const value = Number(
      window.localStorage.getItem(storagePrefix + address.toLowerCase()),
    );
    return Number.isSafeInteger(value) && value > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

/** 记录已连接钱包的网络，通知顶栏和账号页上的身份组件同步更新。 */
export function rememberWalletNetwork(address: string, chainId: number) {
  if (readWalletNetwork(address) === chainId) return;
  try {
    window.localStorage.setItem(
      storagePrefix + address.toLowerCase(),
      String(chainId),
    );
    window.dispatchEvent(new Event(changedEvent));
  } catch {
    // 浏览器限制存储时继续使用钱包提供的实时链信息。
  }
}

/** 订阅同一页面及其他标签页的已连接链变更。 */
export function subscribeWalletNetwork(listener: () => void) {
  window.addEventListener(changedEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(changedEvent, listener);
    window.removeEventListener("storage", listener);
  };
}
