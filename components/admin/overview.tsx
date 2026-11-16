"use client";
import Link from "next/link";
import { Card, ProgressBar, buttonVariants } from "@heroui/react";
import { DataGrid } from "../ui/data-grid";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Users,
  Crown,
  ReceiptText,
  Eye,
  Download,
  LayoutTemplate,
  ArrowRight,
} from "lucide-react";
import { api, useStatus } from "@/lib/platform-client";
import { Heading, Panel, QueryState, Badge } from "./shared";
type Stats = {
  account: { users: number; vip: number };
  traffic: { views: number; downloads: number; visitors: number };
  templates: { total: number; active: number };
  orders: { status: string; count: number }[];
  ai: { day: string; calls: number; tokens: number; cost: string }[];
};
export function AdminOverview() {
  const stats = useQuery({
      queryKey: ["private-admin-stats"],
      queryFn: () => api<Stats>("admin/stats"),
      staleTime: 0,
      retry: false,
    }),
    status = useStatus();
  const d = stats.data,
    total = d?.orders.reduce((a, b) => a + b.count, 0) || 0;
  return (
    <>
      <Heading
        title="平台概览"
        description="查看平台经营数据、服务状态与待处理事项。"
        action={
          <Link
            href="/admin/releases"
            className={buttonVariants({ variant: "outline" })}
          >
            配置发布 <ArrowUpRight size={16} />
          </Link>
        }
      />
      <QueryState
        pending={stats.isPending}
        error={stats.error}
        retry={stats.refetch}
      />
      {d && (
        <>
          <div className="adm-metrics">
            {[
              ["用户总数", d.account.users, "钱包签名注册的账号", Users],
              ["永久 VIP", d.account.vip, "当前享有会员权益的账号", Crown],
              ["订单总数", total, "包含全部支付状态", ReceiptText],
              ["分享访问量", d.traffic.views, "公开简历的累计访问次数", Eye],
              [
                "PDF 下载请求",
                d.traffic.downloads,
                "按权限允许的下载请求",
                Download,
              ],
              [
                "在架模板",
                d.templates.active,
                `共 ${d.templates.total} 个模板`,
                LayoutTemplate,
              ],
            ].map(([label, value, note, Icon]) => {
              const I = Icon as typeof Users;
              return (
                <Card className="adm-metric" key={String(label)}>
                  <div>
                    <span>{String(label)}</span>
                    <I size={18} />
                  </div>
                  <strong>{Number(value).toLocaleString()}</strong>
                  <small>{String(note)}</small>
                </Card>
              );
            })}
          </div>
          <div className="adm-overview-grid">
            <Panel
              title="订单概况"
              description="按当前状态汇总全部订单"
              action={
                <Link href="/admin/orders" className="adm-text-link">
                  管理订单 <ArrowRight size={14} />
                </Link>
              }
            >
              {total ? (
                <div className="adm-order-summary">
                  {d.orders.map((o) => (
                    <div key={o.status}>
                      <div>
                        <Badge value={o.status} />
                        <strong>{o.count}</strong>
                      </div>
                      <ProgressBar
                        aria-label={o.status + "订单占比"}
                        value={o.count}
                        maxValue={total}
                        className="adm-progress"
                      >
                        <ProgressBar.Track>
                          <ProgressBar.Fill />
                        </ProgressBar.Track>
                      </ProgressBar>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="adm-empty">
                  <ReceiptText size={28} />
                  <strong>还没有支付订单</strong>
                  <p>用户创建 VIP 订单后会在这里显示。</p>
                </div>
              )}
            </Panel>
            <Panel title="服务状态" description="当前环境的基础服务连接情况">
              <div className="adm-services">
                {[
                  ["数据库", status.data?.database],
                  ["钱包登录", status.data?.wallet],
                  ["实时协作", status.data?.collaboration],
                  ["私有附件存储", status.data?.storage],
                ].map(([name, ready]) => (
                  <div key={String(name)}>
                    <span>{name}</span>
                    <span
                      className={
                        status.isPending
                          ? "adm-service-wait"
                          : ready
                            ? "adm-service-ok"
                            : "adm-service-wait"
                      }
                    >
                      <i />
                      {status.isPending
                        ? "检查中"
                        : status.isError
                          ? "暂不可用"
                          : ready
                            ? "已就绪"
                            : "未配置"}
                    </span>
                  </div>
                ))}
              </div>
              <div className="adm-panel-note">
                AI 与收款服务在相应设置页配置，测试后统一发布。
              </div>
            </Panel>
          </div>
          <Panel
            title="AI 用量与费用"
            description="最近 30 个有调用记录的日期 · 上海时间 · 费用按配置费率估算"
            action={
              <Link href="/admin/ai" className="adm-text-link">
                AI 设置 <ArrowRight size={14} />
              </Link>
            }
          >
            <DataGrid
              label="AI 用量与费用"
              rows={d.ai.map((a) => ({ ...a, id: a.day }))}
              columns={[
                {
                  id: "day",
                  title: "日期",
                  rowHeader: true,
                  render: (a) => a.day,
                },
                {
                  id: "calls",
                  title: "调用次数",
                  render: (a) => a.calls.toLocaleString(),
                },
                {
                  id: "tokens",
                  title: "Token 用量",
                  render: (a) => (a.tokens || 0).toLocaleString(),
                },
                {
                  id: "cost",
                  title: "估算费用",
                  render: (a) => Number(a.cost || 0).toFixed(4),
                },
              ]}
              emptyTitle="暂无 AI 调用记录"
              emptyDescription="启用服务并产生调用后，将显示真实用量。"
            />
          </Panel>
        </>
      )}
    </>
  );
}
