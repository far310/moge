"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { Check, Crown, ArrowUpRight, ShieldCheck } from "lucide-react";
import { WalletControl, type PayOrder } from "./wallet";
import {
  api,
  useSession,
  useStatus,
  usePlatformRefresh,
} from "@/lib/platform-client";
import { useNotice } from "../providers";
import { DataGrid } from "../ui/data-grid";
export function VIP() {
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
  const labels: Record<string, string> = {
    pending: "待支付 / 等待确认",
    confirmed: "已开通",
    cancelled: "已取消",
    review: "待人工处理",
  };
  return (
    <>
      <div className="page-content platform-page">
        <div className="page-heading">
          <div>
            <div className="eyebrow">MORE ROOM FOR YOUR AMBITION</div>
            <h1>一次支持，长久相伴。</h1>
            <p>永久 VIP，让每一份准备都有更大的空间。</p>
          </div>
          <Crown size={32} />
        </div>
        <section className="vip-hero platform-panel">
          <div>
            <span className="vip-badge">
              <Crown size={14} /> MOGE VIP
            </span>
            <h2>
              {u?.vip
                ? "你已拥有永久 VIP"
                : (c?.payment.amount || "1") + " " + (c?.payment.symbol || "u")}
            </h2>
            <p>
              {u?.vip
                ? "感谢支持，所有高级模板已解锁。"
                : "一次付款，永久会员 · Gas 另付 · 不自动续费"}
            </p>
            <ul className="vip-benefits">
              <li>
                <Check size={16} />
                全部高级模板
              </li>
              <li>
                <Check size={16} />
                {c?.quotas.vipCount || 50} 份云端简历 / {c?.quotas.vipMB || 100}{" "}
                MB
              </li>
              <li>
                <Check size={16} />
                每天 {c?.quotas.vipAI || 30} 次 AI，上海时间重置
              </li>
              <li>
                <Check size={16} />
                多人协作、独立预览与历史保护
              </li>
            </ul>
          </div>
          <div>
            <ShieldCheck size={36} />
            <p>服务端核验真实到账后开通</p>
            <small>金额、币种、网络及收款地址均以订单快照为准</small>
          </div>
        </section>
        <WalletControl />
        {!u?.vip && u && !pending && (
          <Button
            className="primary-btn"
            isDisabled={!c?.payment.enabled || busy}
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
            {c?.payment.enabled ? "创建永久 VIP 订单" : "收款尚未启用"}
          </Button>
        )}
        {pending && (
          <section className="platform-panel">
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
                  await api("orders/" + pending.id, "DELETE");
                  await orders.refetch();
                }}
              >
                取消订单
              </Button>
            </form>
          </section>
        )}
        {u && (
          <section className="platform-panel">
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
        <Link className="text-btn" href="/templates">
          看看精选模板 <ArrowUpRight size={16} />
        </Link>
      </div>
    </>
  );
}
