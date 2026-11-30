"use client";

import Link from "next/link";
import { Button, Card, Chip, ProgressBar, buttonVariants } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Activity,
  Bot,
  Clock3,
  CreditCard,
  Eye,
  LayoutTemplate,
  RefreshCw,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { DataGrid } from "@/components/ui/table/data-grid";
import type { AdminStats } from "@/features/admin/overview/model";
import { useStatus } from "@/features/platform/availability/queries";
import { api } from "@/lib/http/platform-client";
import { OverviewTrend } from "./overview-trend";
import { QueryState } from "./shared";

/** 统一使用中文数字格式展示统计读数。 */
const format = new Intl.NumberFormat("zh-CN").format;

/** 在紧凑的累计指标卡中组合标题、主读数和明细入口。 */
function Metric({
  Icon,
  tone,
  title,
  value,
  href,
  linkLabel,
  children,
}: {
  Icon: LucideIcon;
  tone: string;
  title: string;
  value: number;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
}) {
  return (
    <Card className="adm-metric">
      <Card.Header className="adm-metric-header">
        <span className="adm-metric-icon" data-tone={tone}>
          <Icon size={16} />
        </span>
        <Card.Title render={(props) => <h2 {...props} />}>{title}</Card.Title>
        {href && (
          <Link
            href={href}
            className={buttonVariants({
              variant: "ghost",
              size: "sm",
              isIconOnly: true,
              className: "adm-metric-link",
            })}
            aria-label={linkLabel}
            title={linkLabel}
          >
            <ArrowUpRight size={16} />
          </Link>
        )}
      </Card.Header>
      <Card.Content className="adm-metric-content">
        <strong className="adm-number">{format(value)}</strong>
        {children}
      </Card.Content>
    </Card>
  );
}

/** 用图例保留准确数值；零用户时圆环只显示中性轨道。 */
function AccountMetric({ account }: { account: AdminStats["account"] }) {
  const share = account.users
    ? Math.round((account.vip / account.users) * 100)
    : 0;
  return (
    <Metric
      Icon={Users}
      tone="blue"
      title="用户总数"
      value={account.users}
      href="/admin/users"
      linkLabel="查看用户"
    >
      <p className="adm-caption">累计注册账号</p>
      <ul className="adm-legend pr-22">
        <li>
          <i className="bg-(--adm-blue)" />
          永久 VIP <b>{format(account.vip)}</b>
        </li>
        <li>
          <i className="bg-(--adm-blue-soft)" />
          普通用户 <b>{format(account.users - account.vip)}</b>
        </li>
      </ul>
      <div
        className="adm-donut"
        style={{
          background: `conic-gradient(var(--adm-blue) ${share}%, var(--adm-blue-soft) 0)`,
        }}
      >
        <span>
          <strong>{share}%</strong>
          <small>VIP 占比</small>
        </span>
      </div>
    </Metric>
  );
}

/** 确认与其余状态共同构成全部订单，核验中等状态不会被遗漏。 */
function OrderMetric({ orders }: { orders: AdminStats["orders"] }) {
  const total = orders.reduce((sum, { count }) => sum + count, 0);
  const confirmed =
    orders.find(({ status }) => status === "confirmed")?.count ?? 0;
  const pending = orders.find(({ status }) => status === "pending")?.count ?? 0;
  const rest = total - confirmed - pending;
  return (
    <Metric
      Icon={CreditCard}
      tone="violet"
      title="订单总数"
      value={total}
      href="/admin/orders"
      linkLabel="查看订单"
    >
      <p className="adm-caption">累计支付订单</p>
      <div aria-hidden="true" className="adm-order-strip">
        {[
          [confirmed, "var(--adm-violet)"],
          [pending, "var(--adm-violet-mid)"],
          [rest, "var(--adm-violet-soft)"],
        ].map(
          ([count, color]) =>
            Number(count) > 0 && (
              <i
                key={color}
                style={{
                  flexGrow: Number(count),
                  backgroundColor: String(color),
                }}
              />
            ),
        )}
      </div>
      <ul className="adm-legend adm-order-legend">
        <li>
          <i className="bg-(--adm-violet)" />
          已确认 <b>{format(confirmed)}</b>
        </li>
        <li>
          <i className="bg-(--adm-violet-mid)" />
          待支付 <b>{format(pending)}</b>
        </li>
        <li>
          <i className="bg-(--adm-violet-soft)" />
          其他 <b>{format(rest)}</b>
        </li>
      </ul>
    </Metric>
  );
}

/** 将待处理订单与内容入口放在同一列，链接直达原有筛选结果。 */
function OverviewQueue({ stats }: { stats: AdminStats }) {
  const tasks = [
    { id: "review", title: "待人工处理", Icon: CreditCard },
    { id: "pending", title: "待支付", Icon: Clock3 },
  ];
  return (
    <Card className="adm-overview-card adm-queue">
      <Card.Header className="adm-overview-header">
        <div>
          <Card.Title render={(props) => <h2 {...props} />}>
            <Activity size={15} aria-hidden="true" /> 运营待办
          </Card.Title>
          <Card.Description>订单与平台内容</Card.Description>
        </div>
      </Card.Header>
      <Card.Content className="adm-queue-content">
        {tasks.map(({ id, title, Icon }) => {
          const count =
            stats.orders.find(({ status }) => status === id)?.count ?? 0;
          return (
            <Link
              className={buttonVariants({
                variant: "ghost",
                className: "adm-queue-row",
              })}
              key={id}
              href={`/admin/orders?filter=${id}`}
            >
              <span className="adm-queue-icon">
                <Icon size={16} />
              </span>
              <span>{title}</span>
              <Chip
                size="sm"
                variant="soft"
                color={count ? "warning" : "default"}
              >
                {format(count)}
              </Chip>
              <ArrowUpRight size={14} />
            </Link>
          );
        })}
        <div className="adm-template-progress">
          <div className="flex items-center gap-2">
            <LayoutTemplate size={15} />
            <span>在架模板</span>
            <b className="ml-auto tabular-nums">
              {format(stats.templates.active)}{" "}
              <span className="font-normal text-muted">
                / {format(stats.templates.total)}
              </span>
            </b>
          </div>
          <ProgressBar
            aria-label="在架模板比例"
            size="sm"
            value={stats.templates.active}
            maxValue={Math.max(1, stats.templates.total)}
          >
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
          <Link href="/admin/templates" className="adm-text-link">
            管理模板 <ArrowRight size={13} />
          </Link>
        </div>
      </Card.Content>
    </Card>
  );
}

/** 以累计指标、逐日趋势和 AI 明细组织后台首页，读取受管理员权限保护的真实数据。 */
export function AdminOverview() {
  const stats = useQuery({
    queryKey: ["private-admin-stats"],
    queryFn: () => api<AdminStats>("admin/stats"),
    retry: false,
  });
  const status = useStatus();
  const data = stats.data;

  return (
    <div className="adm-overview">
      {/* 刷新与系统配置入口在窄屏自然换行，保留标题层级。 */}
      <header className="adm-overview-heading flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[25px] leading-tight font-semibold tracking-tight sm:text-[29px]">
            平台概览
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            查看用户、订单、分享表现与 AI 用量。
          </p>
        </div>
        <div className="adm-heading-actions">
          <Button
            variant="outline"
            size="sm"
            isPending={stats.isFetching}
            onPress={() =>
              void Promise.all([stats.refetch(), status.refetch()])
            }
          >
            <RefreshCw size={14} /> 刷新数据
          </Button>
          <Link
            href="/admin/settings"
            className={buttonVariants({
              variant: "primary",
              size: "sm",
              className: "adm-settings-action",
            })}
          >
            系统配置 <ArrowUpRight size={14} />
          </Link>
        </div>
      </header>
      <QueryState
        pending={stats.isPending}
        error={stats.error}
        retry={stats.refetch}
      />
      {data && (
        <>
          <section aria-label="累计指标" className="adm-metrics-grid">
            <AccountMetric account={data.account} />
            <OrderMetric orders={data.orders} />
            <Metric
              Icon={Eye}
              tone="amber"
              title="分享访问量"
              value={data.traffic.views}
            >
              <p className="adm-caption">公开简历累计浏览</p>
              <ProgressBar
                aria-label="访客量占总浏览量的比例"
                className="adm-traffic-meter"
                value={data.traffic.visitors}
                maxValue={Math.max(
                  1,
                  data.traffic.views,
                  data.traffic.visitors,
                )}
              >
                <ProgressBar.Track>
                  <ProgressBar.Fill />
                </ProgressBar.Track>
              </ProgressBar>
              <ul className="adm-legend adm-traffic-legend">
                <li>
                  <i className="bg-(--adm-orange)" />
                  访客量（按简历及每日去重）{" "}
                  <b>{format(data.traffic.visitors)}</b>
                </li>
                <li>
                  <i className="bg-(--adm-orange-soft)" />
                  PDF 下载请求 <b>{format(data.traffic.downloads)}</b>
                </li>
              </ul>
            </Metric>
          </section>
          <div className="adm-insights-grid">
            <OverviewTrend stats={data} />
            <OverviewQueue stats={data} />
          </div>
          <Card className="adm-overview-card">
            <Card.Header className="adm-overview-header">
              <div className="flex items-center gap-3">
                <span className="adm-metric-icon" data-tone="violet">
                  <Bot size={17} />
                </span>
                <div>
                  <Card.Title render={(props) => <h2 {...props} />}>
                    AI 用量与费用
                  </Card.Title>
                  <Card.Description>
                    最近 30 个有调用的日期 · 费用按配置费率估算
                  </Card.Description>
                </div>
              </div>
              <Link href="/admin/settings" className="adm-text-link">
                AI 设置 <ArrowRight size={13} />
              </Link>
            </Card.Header>
            <Card.Content className="min-w-0 p-0! bg-transparent border-0! rounded-none! shadow-none!" style={{ background: 'none' }}>
              <DataGrid
                label="AI 用量与费用"
                allowsColumnResize={false}
                rows={data.ai.map((row) => ({ ...row, id: row.day }))}
                columns={[
                  {
                    id: "day",
                    title: "日期",
                    minWidth: 96,
                    rowHeader: true,
                    render: (row) => row.day,
                  },
                  {
                    id: "calls",
                    title: "调用次数",
                    minWidth: 64,
                    align: "end",
                    render: (row) => format(row.calls),
                  },
                  {
                    id: "tokens",
                    title: "Token 用量",
                    minWidth: 76,
                    align: "end",
                    render: (row) => format(row.tokens),
                  },
                  {
                    id: "cost",
                    title: "估算费用",
                    minWidth: 68,
                    align: "end",
                    render: (row) => Number(row.cost).toFixed(4),
                  },
                ]}
                emptyTitle="暂无 AI 调用记录"
              />
            </Card.Content>
          </Card>
        </>
      )}
    </div>
  );
}
