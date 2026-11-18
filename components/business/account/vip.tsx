"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import {
  Check,
  Crown,
  ArrowUpRight,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";
import type { PayOrder } from "@/types/business/account/order";
import { WalletControl } from "./wallet/wallet";
import { api } from "@/lib/http/platform-client";
import { useSession, usePlatformRefresh } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { DataGrid } from "@/components/ui/table/data-grid";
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
  async function verify(id: string, transactionHash: string) {
    setChecking(true);
    try {
      const r = await api<PayOrder>("orders/" + id, "POST", {
        hash: transactionHash,
      });
      await orders.refetch();
      await refresh();
      notice(
        r.status === "confirmed"
          ? "永久 VIP 已开通"
          : "订单已转人工处理，请查看原因",
      );
    } catch (e) {
      notice((e as Error).message);
      await orders.refetch();
    } finally {
      setChecking(false);
    }
  }
  useEffect(() => {
    if (!pending?.submittedHash) return;
    const id = pending.id,
      h = pending.submittedHash;
    const timer = setInterval(() => {
      void verify(id, h);
    }, 20000);
    return () => clearInterval(timer);
  }, [pending?.id, pending?.submittedHash]);
  useEffect(() => setHash(""), [pending?.id]);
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
            <section className="membership-hero">
              <div className="membership-hero-copy">
                <span className="account-membership-kicker">
                  <Crown size={15} /> MOGE LIFETIME
                </span>
                <h2>
                  {u?.vip
                    ? "所有准备，都有更大的空间。"
                    : "一次支持，长久相伴。"}
                </h2>
                <p>
                  {u?.vip
                    ? "你已拥有永久 VIP。感谢你和墨格一起，认真对待每一份表达。"
                    : "把精力留给内容，把更多可能交给墨格。"}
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
              <div className="membership-purchase">
                <span>{u?.vip ? "当前会员状态" : "永久 VIP · 一次付款"}</span>
                <strong>
                  {u?.vip ? (
                    <>
                      <Crown size={24} /> 已开通
                    </>
                  ) : (
                    <>
                      {c?.payment?.amount ?? "—"}
                      <small>{c?.payment?.symbol ?? ""}</small>
                    </>
                  )}
                </strong>
                {!u?.vip && <small>网络 Gas 费用另付</small>}
                {u?.vip ? (
                  <Link href="/templates">
                    探索全部模板 <ArrowRight size={15} />
                  </Link>
                ) : pending ? (
                  <a href="#membership-order">
                    继续完成订单 <ArrowRight size={15} />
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
                        await api("orders", "POST");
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
              <div className="platform-panel" role="alert">
                <p>会员权益暂时无法读取。</p>
                <Button variant="outline" onPress={() => void status.refetch()}>
                  重试
                </Button>
              </div>
            )}
            <section className="membership-benefits-panel">
              <div className="membership-section-heading">
                <h2>给认真准备的你，多一点从容。</h2>
                <p>选择适合自己的创作空间。</p>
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
          </>
        )}
        {section === "membership" && u && orders.isError && (
          <div className="platform-panel" role="alert">
            <p>订单状态暂时无法读取，请重试后再开通会员。</p>
            <Button variant="outline" onPress={() => void orders.refetch()}>
              重新读取订单
            </Button>
          </div>
        )}
        {pending && (
          <section
            id="membership-order"
            className="membership-order platform-panel"
          >
            <div className="platform-section-title">
              <h2>你的支付订单</h2>
              <span className="vip-badge">长期有效 · 可取消</span>
            </div>
            <dl className="order-details">
              <dt>订单</dt>
              <dd>{pending.id}</dd>
              <dt>网络</dt>
              <dd>
                {pending.payment.name}（Chain ID {pending.payment.chainId}）
              </dd>
              <dt>金额</dt>
              <dd>
                {pending.payment.amount} {pending.payment.symbol}
              </dd>
              <dt>代币合约</dt>
              <dd>{pending.payment.token}</dd>
              <dt>收款钱包</dt>
              <dd>{pending.payment.recipient}</dd>
              <dt>付款钱包</dt>
              <dd>{pending.wallet}</dd>
              <dt>到账条件</dt>
              <dd>精确匹配 · {pending.payment.confirmations} 个区块确认</dd>
            </dl>
            <p className="muted">
              此订单锁定创建时的收款配置。取消后继续付款、错币或金额不符会转人工，不自动退款。
            </p>
            <WalletControl
              order={pending}
              onPaid={(h) => {
                setHash(h);
                void verify(pending.id, h);
              }}
            />
            {pending.submittedHash && (
              <p className="pending-transaction">
                已提交 {pending.submittedHash}，后台持续补验，请勿重复付款。
              </p>
            )}
            <form
              className="payment-verify"
              onSubmit={(e) => {
                e.preventDefault();
                void verify(pending.id, hash || pending.submittedHash || "");
              }}
            >
              <label>
                已付款交易哈希
                <input
                  value={hash || pending.submittedHash || ""}
                  onChange={(e) => setHash(e.target.value)}
                  placeholder="0x…"
                  pattern="0x[0-9a-fA-F]{64}"
                  required
                />
              </label>
              <Button type="submit" variant="outline" isPending={checking}>
                补验到账
              </Button>
              <Button
                variant="ghost"
                isDisabled={busy}
                onPress={async () => {
                  if (!window.confirm("取消后继续付款将转人工处理，确定取消？"))
                    return;
                  setBusy(true);
                  try {
                    await api("orders/" + pending.id, "DELETE");
                    await orders.refetch();
                  } catch (e) {
                    notice((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                取消订单
              </Button>
            </form>
          </section>
        )}
        {section === "orders" && u && (
          <section className="membership-orders platform-panel">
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
          <section className="account-guest-panel">
            <ShieldCheck size={28} />
            <h2>登录后查看订单记录</h2>
            <p>会员订单与支付状态都会安全保存在你的账号中。</p>
          </section>
        )}
        {section === "membership" && u && (
          <Link className="membership-orders-link" href="/account?tab=orders">
            查看我的订单记录 <ArrowRight size={15} />
          </Link>
        )}
        {section === "orders" && u && (
          <Link
            className="membership-orders-link"
            href="/account?tab=membership"
          >
            了解永久 VIP 权益 <ArrowRight size={15} />
          </Link>
        )}
      </div>
    </>
  );
}
