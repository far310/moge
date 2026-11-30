"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Input, Label, TextField } from "@heroui/react";
import {
  Check,
  Crown,
  ArrowUpRight,
  ShieldCheck,
  ArrowRight,
  ChevronDown,
  Clock3,
  Wallet,
} from "lucide-react";
import type { PayOrder } from "@/types/business/account/order";
import { WalletControl } from "./wallet/wallet";
import { api, ApiError } from "@/lib/http/platform-client";
import {
  useSession,
  usePlatformRefresh,
} from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { DataGrid } from "@/components/ui/table/data-grid";
/** 展示会员权益及订单，支付结果继续由原有核验接口确认。 */
export function VIP({
  section = "membership",
}: {
  section?: "membership" | "orders";
}) {
  const session = useSession(),
    status = useStatus(),
    refresh = usePlatformRefresh(),
    notice = useNotice(),
    u = session.data?.user,
    c = status.data?.config;
  const [busy, setBusy] = useState(false),
    [hash, setHash] = useState(""),
    [checking, setChecking] = useState(false);
  const orders = useQuery({
    queryKey: ["private-orders", u?.id],
    queryFn: () => api<PayOrder[]>("orders"),
    enabled: !!u,
    refetchInterval: 15000,
  });
  const pending = orders.data?.find((o) => o.status === "pending");
  // 存在待付款订单时，头部与结账区均使用下单时锁定的价格和网络。
  const displayPayment = pending?.payment ?? c?.payment;
  const verifying = useRef(false);
  const scrollToOrder = useRef<string | null>(null);
  const [broadcast, setBroadcast] = useState<{
    orderId: string;
    hash: string;
  } | null>(null);
  const sentHash =
    broadcast?.orderId === pending?.id ? broadcast?.hash : undefined;
  const submittedHash = sentHash || pending?.submittedHash;

  /** 提交哈希并按服务端结果更新权益，等待入块时继续保留订单。 */
  async function verify(id: string, transactionHash: string, quiet = false) {
    if (verifying.current) return;
    verifying.current = true;
    setChecking(true);
    try {
      const order = await api<PayOrder>("orders/" + id, "POST", {
        hash: transactionHash,
      });
      await orders.refetch();
      if (order.status === "confirmed") {
        await refresh();
        notice("永久 VIP 已开通");
      } else if (order.status === "review") {
        notice("订单已转人工处理，请查看原因");
      }
    } catch (error) {
      await orders.refetch();
      if (error instanceof ApiError && error.code === "CONFIRMING") {
        if (!quiet) notice("交易已提交，等待网络确认");
      } else if (!quiet) {
        notice(error instanceof Error ? error.message : "到账核验暂时不可用");
      }
    } finally {
      verifying.current = false;
      setChecking(false);
    }
  }

  useEffect(() => {
    if (!pending || !submittedHash) return;
    const id = pending.id;
    const timer = setInterval(
      () => void verify(id, submittedHash, true),
      20000,
    );
    return () => clearInterval(timer);
  }, [pending?.id, submittedHash]);
  useEffect(() => {
    setHash("");
    if (pending && scrollToOrder.current === pending.id) {
      scrollToOrder.current = null;
      document
        .getElementById("membership-order")
        ?.scrollIntoView({ block: "start" });
    }
  }, [pending?.id]);
  const labels: Record<string, string> = {
    pending: "待支付 / 等待确认",
    confirmed: "已开通",
    cancelled: "已取消",
    review: "待人工处理",
  };
  return (
    <>
      <div className="account-membership-content">
        {section === "membership" && (
          <>
            <section className="membership-hero" aria-label="永久会员权益">
              <div className="membership-hero-copy workspace-cover">
                <span className="account-membership-kicker">
                  <Crown size={18} /> 永久会员
                </span>
                <h2>{u?.vip ? "你的永久 VIP 权益" : "开通永久 VIP"}</h2>
                <p>
                  {u?.vip
                    ? "高级模板、社区模板、更高的存储与 AI 额度已生效。"
                    : "一次付款，解锁高级模板和更高的创作额度。"}
                </p>
                <div className="membership-assurances">
                  <span>
                    <Check size={14} />
                    永久有效
                  </span>
                  <span>
                    <Check size={14} />
                    不自动续费
                  </span>
                  <span>
                    <Check size={14} />
                    权益跟随账号
                  </span>
                </div>
              </div>
              <div className="membership-purchase workspace-panel">
                <span>{u?.vip ? "当前会员状态" : "永久 VIP · 一次付款"}</span>
                <strong>
                  {u?.vip ? (
                    <>
                      <Crown size={24} /> 已开通
                    </>
                  ) : (
                    <>
                      {displayPayment?.amount ?? "—"}
                      <small>{displayPayment?.symbol ?? ""}</small>
                    </>
                  )}
                </strong>
                {!u?.vip && displayPayment?.name && (
                  <small>{displayPayment.name} · 网络 Gas 费用另付</small>
                )}
                {u?.vip ? (
                  <Link href="/templates">
                    探索全部模板 <ArrowRight size={15} />
                  </Link>
                ) : pending ? (
                  <a href="#membership-order">
                    {submittedHash ? "查看到账进度" : "继续支付"}{" "}
                    <ArrowRight size={15} />
                  </a>
                ) : !u ? (
                  <span className="membership-signin-note">
                    连接上方钱包后即可开通
                  </span>
                ) : (
                  <Button
                    className="membership-buy-button"
                    isDisabled={
                      !c?.payment?.enabled ||
                      busy ||
                      orders.isPending ||
                      orders.isError
                    }
                    isPending={busy}
                    onPress={async () => {
                      setBusy(true);
                      try {
                        const order = await api<PayOrder>("orders", "POST");
                        scrollToOrder.current = order.id;
                        await orders.refetch();
                      } catch (e) {
                        notice((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {c?.payment?.enabled ? "开通永久 VIP" : "暂未开放购买"}
                    <ArrowUpRight size={15} />
                  </Button>
                )}
              </div>
            </section>
            {status.isError && (
              <div className="workspace-panel workspace-state" role="alert">
                <p>会员权益暂时无法读取。</p>
                <Button variant="outline" onPress={() => void status.refetch()}>
                  重试
                </Button>
              </div>
            )}
          </>
        )}
        {section === "membership" && u && orders.isError && (
          <div className="workspace-panel workspace-state" role="alert">
            <p>订单状态暂时无法读取，请重试后再开通会员。</p>
            <Button variant="outline" onPress={() => void orders.refetch()}>
              重新读取订单
            </Button>
          </div>
        )}
        {pending && (
          <section
            id="membership-order"
            aria-labelledby="membership-order-title"
            className="membership-order workspace-panel"
          >
            <div className="platform-section-title">
              <h2 id="membership-order-title">你的支付订单</h2>
              <span
                className="order-state"
                data-stage={submittedHash ? "confirming" : "pending"}
              >
                {submittedHash ? "等待到账" : "待付款"}
              </span>
            </div>

            <div className="membership-checkout">
              <div className="membership-checkout-amount">
                <span>应付金额</span>
                <strong>
                  {pending.payment.amount}{" "}
                  <small>{pending.payment.symbol}</small>
                </strong>
                <span>{pending.payment.name} · 网络 Gas 费用另付</span>
              </div>
              <div className="membership-checkout-action">
                {submittedHash ? (
                  <div className="membership-checkout-status" role="status">
                    <Clock3 size={20} aria-hidden="true" />
                    <div>
                      <strong>交易已提交</strong>
                      <p>正在等待网络确认，请勿重复付款。</p>
                    </div>
                  </div>
                ) : (
                  <>
                    <p>
                      <Wallet size={16} aria-hidden="true" />{" "}
                      用创建订单的钱包支付
                    </p>
                    <WalletControl
                      order={pending}
                      paymentPending={checking}
                      onPaid={(transactionHash) => {
                        // 钱包已经广播，订单查询刷新之前也立即关闭付款入口。
                        setBroadcast({
                          orderId: pending.id,
                          hash: transactionHash,
                        });
                        void verify(pending.id, transactionHash);
                      }}
                    />
                  </>
                )}
              </div>
            </div>

            <details className="membership-order-disclosure">
              <summary>
                订单与收款信息 <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <dl className="order-details">
                <dt>订单编号</dt>
                <dd>{pending.id}</dd>
                <dt>支付网络</dt>
                <dd>
                  {pending.payment.name}（Chain ID {pending.payment.chainId}）
                </dd>
                <dt>代币合约</dt>
                <dd>{pending.payment.token}</dd>
                <dt>收款钱包</dt>
                <dd>{pending.payment.recipient}</dd>
                <dt>付款钱包</dt>
                <dd>{pending.wallet}</dd>
                <dt>到账条件</dt>
                <dd>
                  金额精确匹配 · {pending.payment.confirmations} 个区块确认
                </dd>
              </dl>
              <p>
                订单保留创建时的收款配置。取消后付款、币种或金额不符时，订单会转人工处理。
              </p>
            </details>

            <details
              className="membership-order-disclosure"
              open={submittedHash ? true : undefined}
            >
              <summary>
                已付款？补验到账 <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <form
                className="payment-verify"
                onSubmit={(event) => {
                  event.preventDefault();
                  void verify(pending.id, hash || submittedHash || "");
                }}
              >
                <TextField
                  value={hash || submittedHash || ""}
                  onChange={setHash}
                  isRequired
                >
                  <Label>已付款交易哈希</Label>
                  <Input placeholder="0x…" pattern="0x[0-9a-fA-F]{64}" />
                </TextField>
                <Button type="submit" variant="outline" isPending={checking}>
                  补验到账
                </Button>
              </form>
            </details>

            <div className="membership-order-footer">
              <span>待支付订单长期有效</span>
              <Button
                variant="ghost"
                size="sm"
                isDisabled={busy || checking}
                onPress={async () => {
                  if (!window.confirm("取消后继续付款将转人工处理，确定取消？"))
                    return;
                  setBusy(true);
                  try {
                    await api("orders/" + pending.id, "DELETE");
                    await orders.refetch();
                  } catch (error) {
                    notice((error as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                取消订单
              </Button>
            </div>
          </section>
        )}
        {section === "membership" && (
          <section className="workspace-panel membership-benefits-panel">
            <div className="membership-section-heading">
              <h2>账号权益对比</h2>
            </div>
            <div className="membership-comparison">
              <table>
                <caption className="sr-only">
                  免费账号与永久 VIP 权益对比
                </caption>
                <thead>
                  <tr>
                    <th scope="col">创作权益</th>
                    <th scope="col">免费账号</th>
                    <th scope="col">
                      <Crown size={13} /> 永久 VIP
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">云端简历</th>
                    <td>{c?.quotas?.freeCount ?? "—"} 份</td>
                    <td>{c?.quotas?.vipCount ?? "—"} 份</td>
                  </tr>
                  <tr>
                    <th scope="row">云端存储空间</th>
                    <td>{c?.quotas?.freeMB ?? "—"} MB</td>
                    <td>{c?.quotas?.vipMB ?? "—"} MB</td>
                  </tr>
                  <tr>
                    <th scope="row">每日 AI 额度</th>
                    <td>{c?.quotas?.freeAI ?? "—"} 次</td>
                    <td>{c?.quotas?.vipAI ?? "—"} 次</td>
                  </tr>
                  <tr>
                    <th scope="row">高级与社区模板</th>
                    <td>按模板获取</td>
                    <td>
                      <Check size={15} /> 全部解锁
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">多人协作与历史保护</th>
                    <td>
                      <Check size={15} /> 支持
                    </td>
                    <td>
                      <Check size={15} /> 支持
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="membership-footnote">
              <ShieldCheck size={15} />
              会员在到账核验通过后开通；AI 额度每日按上海时间重置。
            </p>
          </section>
        )}
        {section === "orders" && u && (
          <section className="membership-orders workspace-panel">
            <h2>订单记录</h2>
            <DataGrid
              label="VIP 订单记录"
              rows={orders.data ?? []}
              pending={orders.isPending}
              error={orders.error}
              refreshing={orders.isFetching}
              onRefresh={() => orders.refetch()}
              searchable
              searchPlaceholder="搜索订单、网络或状态…"
              clientPagination
              allowsColumnResize
              emptyTitle="还没有订单记录"
              emptyDescription="创建永久 VIP 订单后，可在这里查看支付状态。"
              columns={[
                {
                  id: "createdAt",
                  title: "日期",
                  sortable: true,
                  sortValue: (order) => new Date(order.createdAt),
                  searchValue: (order) =>
                    new Date(order.createdAt).toLocaleDateString("zh-CN"),
                  render: (order) =>
                    new Date(order.createdAt).toLocaleDateString("zh-CN"),
                  minWidth: 120,
                },
                {
                  id: "id",
                  title: "订单",
                  accessorKey: "id",
                  rowHeader: true,
                  sortable: true,
                  render: (order) => order.id.slice(0, 8),
                  minWidth: 100,
                },
                {
                  id: "payment",
                  title: "金额 / 网络",
                  searchValue: (order) =>
                    `${order.payment.amount} ${order.payment.symbol} / ${order.payment.name}`,
                  render: (order) =>
                    `${order.payment.amount} ${order.payment.symbol} / ${order.payment.name}`,
                  minWidth: 180,
                },
                {
                  id: "status",
                  title: "状态",
                  sortable: true,
                  sortValue: (order) => labels[order.status] ?? order.status,
                  searchValue: (order) => labels[order.status] ?? order.status,
                  render: (order) => labels[order.status] ?? order.status,
                  minWidth: 150,
                },
                {
                  id: "reason",
                  title: "说明",
                  accessorKey: "reason",
                  render: (order) => order.reason || "—",
                  minWidth: 160,
                },
              ]}
            />
          </section>
        )}
        {section === "orders" && !u && (
          <section className="account-guest-panel workspace-panel workspace-state">
            <span className="workspace-icon">
              <ShieldCheck size={20} />
            </span>
            <h2>登录后查看订单记录</h2>
            <p>会员订单与支付状态都会安全保存在你的账号中。</p>
          </section>
        )}
        {section === "membership" && u && (
          <Link className="workspace-inline-link" href="/account?tab=orders">
            查看我的订单记录 <ArrowRight size={15} />
          </Link>
        )}
        {section === "orders" && u && (
          <Link
            className="workspace-inline-link"
            href="/account?tab=membership"
          >
            了解永久 VIP 权益 <ArrowRight size={15} />
          </Link>
        )}
      </div>
    </>
  );
}
