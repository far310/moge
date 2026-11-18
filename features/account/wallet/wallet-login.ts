import { createSiweMessage } from "viem/siwe";
import type { Address } from "viem";

export type WalletLoginPhase = "idle" | "connecting" | "signing" | "verifying";
export type LoginAccount = { address: Address; chainId: number };
export type LoginChallenge = {
  id: string;
  nonce: string;
  domain: string;
  uri: string;
  issuedAt: string;
  expirationTime: string;
};
export type WalletLoginClient = {
  account: () => LoginAccount | undefined;
  subscribeAccount: (listener: () => void) => () => void;
  subscribeModal: (listener: (open: boolean) => void) => () => void;
  open: () => Promise<unknown>;
  close: () => Promise<unknown>;
  beforeLogin: () => Promise<unknown>;
  challenge: () => Promise<LoginChallenge>;
  sign: (account: LoginAccount, message: string) => Promise<`0x${string}`>;
  verify: (payload: {
    id: string;
    message: string;
    signature: `0x${string}`;
  }) => Promise<unknown>;
  logout: () => Promise<unknown>;
  refresh: () => Promise<unknown>;
};

function connect(client: WalletLoginClient, signal: AbortSignal) {
  signal.throwIfAborted();
  const account = client.account();
  if (account) return Promise.resolve(account);
  return new Promise<LoginAccount>((resolve, reject) => {
    const cleanup: (() => void)[] = [];
    let settled = false;
    let opened = false;
    const finish = (account?: LoginAccount, error?: unknown) => {
      if (settled) return;
      settled = true;
      cleanup.forEach((unsubscribe) => unsubscribe());
      if (account) resolve(account);
      else reject(error);
    };
    const abort = () => finish(undefined, signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    cleanup.push(() => signal.removeEventListener("abort", abort));
    cleanup.push(
      client.subscribeAccount(() => {
        const current = client.account();
        if (current) finish(current);
      }),
    );
    cleanup.push(
      client.subscribeModal((open) => {
        if (open) opened = true;
        else if (opened) finish(client.account(), new Error("已取消钱包连接"));
      }),
    );
    // Recheck after subscribing so a restored connection cannot be missed.
    const current = client.account();
    if (current) finish(current);
    else void client.open().catch((error) => finish(undefined, error));
  });
}

export async function loginWithWallet(
  client: WalletLoginClient,
  signal: AbortSignal,
  onPhase: (phase: WalletLoginPhase) => void,
) {
  onPhase(client.account() ? "signing" : "connecting");
  const account = await connect(client, signal);
  const assertAccount = () => {
    signal.throwIfAborted();
    const current = client.account();
    if (
      current?.address.toLowerCase() !== account.address.toLowerCase() ||
      current.chainId !== account.chainId
    )
      throw new Error("钱包或网络已切换，请重新登录");
  };
  await client.close();
  await client.beforeLogin();
  assertAccount();
  onPhase("signing");
  const challenge = await client.challenge();
  assertAccount();
  const message = createSiweMessage({
    address: account.address,
    chainId: account.chainId,
    domain: challenge.domain,
    uri: challenge.uri,
    version: "1",
    nonce: challenge.nonce,
    statement: "登录墨格。此签名不会发起交易或收取费用。",
    issuedAt: new Date(challenge.issuedAt),
    expirationTime: new Date(challenge.expirationTime),
  });
  const signature = await client.sign(account, message);
  assertAccount();
  onPhase("verifying");
  await client.verify({ id: challenge.id, message, signature });
  try {
    assertAccount();
  } catch (error) {
    // Verification may have issued a cookie while the wallet was changing.
    await client.logout();
    throw error;
  }
  await client.refresh();
}
