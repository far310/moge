import { describe, expect, it, vi } from "vitest";
import { parseSiweMessage } from "viem/siwe";
import {
  loginWithWallet,
  type LoginAccount,
  type WalletLoginClient,
  type WalletLoginPhase,
} from "../features/account/wallet/wallet-login";

const wallet: LoginAccount = {
  address: "0x1234567890123456789012345678901234567890",
  chainId: 8453,
};

function fixture(connected = false) {
  let account: LoginAccount | undefined = connected ? wallet : undefined;
  const accountListeners = new Set<() => void>();
  const modalListeners = new Set<(open: boolean) => void>();
  const phases: WalletLoginPhase[] = [];
  const signal = new AbortController();
  const client = {
    account: () => account,
    subscribeAccount: (listener: () => void) => {
      accountListeners.add(listener);
      return () => {
        accountListeners.delete(listener);
      };
    },
    subscribeModal: (listener: (open: boolean) => void) => {
      modalListeners.add(listener);
      return () => {
        modalListeners.delete(listener);
      };
    },
    open: vi.fn(async () => {
      modalListeners.forEach((listener) => listener(true));
    }),
    close: vi.fn(async () => {}),
    beforeLogin: vi.fn(async () => {}),
    challenge: vi.fn(async () => ({
      id: "challenge-1",
      nonce: "testnonce123",
      domain: "localhost:3000",
      uri: "http://localhost:3000",
      issuedAt: "2026-11-15T00:00:00.000Z",
      expirationTime: "2026-11-15T00:05:00.000Z",
    })),
    sign: vi.fn<WalletLoginClient["sign"]>(async () => "0x1234"),
    verify: vi.fn<WalletLoginClient["verify"]>(async () => {}),
    logout: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
  } satisfies WalletLoginClient;
  return {
    client,
    phases,
    signal,
    accountListeners,
    modalListeners,
    login: () =>
      loginWithWallet(client, signal.signal, (phase) => phases.push(phase)),
    connect(next: LoginAccount | undefined = wallet) {
      account = next;
      accountListeners.forEach((listener) => listener());
    },
    close: () => modalListeners.forEach((listener) => listener(false)),
  };
}

describe("钱包连接与登录连续流程", () => {
  it("连接完成后自动签名并验证，无需第二次点击", async () => {
    const f = fixture();
    const done = f.login();
    expect(f.client.sign).not.toHaveBeenCalled();
    f.connect();
    await done;
    expect(f.phases).toEqual(["connecting", "signing", "verifying"]);
    expect(f.client.sign).toHaveBeenCalledOnce();
    const [account, message] = f.client.sign.mock.calls[0];
    expect(account).toEqual(wallet);
    expect(parseSiweMessage(message)).toMatchObject({
      address: wallet.address,
      chainId: wallet.chainId,
      nonce: "testnonce123",
      domain: "localhost:3000",
    });
    expect(f.client.verify).toHaveBeenCalledWith({
      id: "challenge-1",
      message,
      signature: "0x1234",
    });
    expect(f.client.refresh).toHaveBeenCalledOnce();
    expect(f.accountListeners.size + f.modalListeners.size).toBe(0);
  });

  it("已连接钱包直接发起登录签名", async () => {
    const f = fixture(true);
    await f.login();
    expect(f.client.open).not.toHaveBeenCalled();
    expect(f.client.verify).toHaveBeenCalledOnce();
  });

  it("取消连接后不发起签名，下一次点击可以重试", async () => {
    const f = fixture();
    const done = f.login();
    f.close();
    await expect(done).rejects.toThrow("已取消钱包连接");
    f.connect();
    expect(f.client.sign).not.toHaveBeenCalled();
    await f.login();
    expect(f.client.verify).toHaveBeenCalledOnce();
  });

  it("拒绝签名后不创建会话，重试会获取新挑战", async () => {
    const f = fixture(true);
    f.client.sign.mockRejectedValueOnce(new Error("用户取消签名"));
    await expect(f.login()).rejects.toThrow("用户取消签名");
    expect(f.client.verify).not.toHaveBeenCalled();
    await f.login();
    expect(f.client.challenge).toHaveBeenCalledTimes(2);
    expect(f.client.verify).toHaveBeenCalledOnce();
  });

  it("等待签名期间切换钱包不会验证旧身份", async () => {
    const f = fixture(true);
    f.client.sign.mockImplementationOnce(async () => {
      f.connect({
        ...wallet,
        address: "0x2222222222222222222222222222222222222222",
      });
      return "0x1234";
    });
    await expect(f.login()).rejects.toThrow("钱包或网络已切换");
    expect(f.client.verify).not.toHaveBeenCalled();
  });

  it("验证期间切换网络会清理刚建立的会话", async () => {
    const f = fixture(true);
    f.client.verify.mockImplementationOnce(async () => {
      f.connect({ ...wallet, chainId: 1 });
    });
    await expect(f.login()).rejects.toThrow("钱包或网络已切换");
    expect(f.client.logout).toHaveBeenCalledOnce();
  });

  it("连接弹窗打开失败时释放订阅", async () => {
    const f = fixture();
    f.client.open.mockRejectedValueOnce(new Error("钱包弹窗不可用"));
    await expect(f.login()).rejects.toThrow("钱包弹窗不可用");
    expect(f.accountListeners.size + f.modalListeners.size).toBe(0);
  });

  it("离开登录页面后不因钱包稍后连接而自动签名", async () => {
    const f = fixture();
    const done = f.login();
    f.signal.abort();
    await expect(done).rejects.toMatchObject({ name: "AbortError" });
    f.connect();
    expect(f.client.sign).not.toHaveBeenCalled();
    expect(f.accountListeners.size + f.modalListeners.size).toBe(0);
  });
});
