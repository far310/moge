"use client";
import { UserCredits } from "./user-credits";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Dropdown, buttonVariants } from "@heroui/react";
import { DataGrid, type GridColumn } from "@/components/ui/table/data-grid";
import { AdminField, AdminTextArea } from "./controls";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Crown,
  FileText,
  History,
  LayoutTemplate,
  MoreHorizontal,
  Pencil,
  Plus,
  Send,
  UserRound,
  UsersRound,
} from "lucide-react";
import { api } from "@/lib/http/platform-client";
import { AdminDialog as Dialog } from "./shared";
import {
  AdminAlert,
  Heading,
  ListTools,
  Badge,
  short,
  date,
  useAdminAction,
  Confirmation,
} from "./shared";
import type {
  ListKind,
  TemplateListSummary,
} from "@/types/business/admin/lists";
import type { Paginated } from "@/types/common/pagination";
import { useNotice } from "@/components/common/feedback/notice-provider";

type Row = Record<string, unknown> & { id: string };
/** 平台模板接口随列表提供全量状态计数，其他资源只返回分页。 */
type PageData = Paginated<Row> & { summary?: TemplateListSummary };
/** 状态卡与 URL 参数使用同一组值，权益筛选可以独立叠加。 */
const templateStatuses = [
  { key: "all", label: "全部模板", icon: LayoutTemplate, tone: "blue" },
  { key: "active", label: "已发布", icon: Check, tone: "violet" },
  { key: "inactive", label: "未上架", icon: FileText, tone: "amber" },
] as const;
const templateTiers: [string, string][] = [
  ["all", "全部权益"],
  ["free", "免费模板"],
  ["premium", "高级模板"],
];
const definitions: Record<
  ListKind,
  {
    title: string;
    description: string;
    search: string;
    filters: [string, string][];
  }
> = {
  users: {
    title: "用户与会员",
    description: "查找钱包账户，管理会员权益、积分和社区权限。",
    search: "搜索昵称或钱包地址…",
    filters: [
      ["all", "全部用户"],
      ["free", "免费用户"],
      ["vip", "永久 VIP"],
      ["restricted", "社区权限受限"],
    ],
  },
  orders: {
    title: "订单管理",
    description:
      "核验链上付款，处理异常订单；历史订单始终保留创建时的收款参数。",
    search: "订单号或付款钱包",
    filters: [
      ["all", "全部状态"],
      ["pending", "待支付"],
      ["confirmed", "已确认"],
      ["review", "待人工处理"],
      ["cancelled", "已取消"],
    ],
  },
  templates: {
    title: "模板管理",
    description: "管理站内简历模板的内容、版式和发布状态。",
    search: "搜索模板名称或编号…",
    filters: templateTiers,
  },
  audit: {
    title: "审计日志",
    description: "查阅平台关键操作与变更记录，支持搜索全部历史记录。",
    search: "搜索操作、管理员或对象…",
    filters: [
      ["all", "全部操作"],
      ["config", "平台配置"],
      ["vip", "会员调整"],
      ["order", "订单处理"],
      ["template", "模板管理"],
    ],
  },
};
const actions: Record<string, string> = {
  // 保留历史审计名称，新保存操作单独记录。
  "config.save": "保存系统配置",
  "config.draft": "保存配置草稿",
  "config.test": "测试平台配置",
  "config.publish": "发布平台配置",
  "config.rollback-draft": "回滚为草稿",
  "vip.manual": "调整会员权益",
  "order.recheck": "补验交易",
  "order.cancel": "取消订单",
  "template.draft": "保存模板草稿",
  "template.publish": "发布模板",
  "template.unpublish": "下架模板",
  "template.dictionary": "维护模板字典",
  "theme.draft": "保存模板版式草稿",
  "theme.publish": "发布模板版式",
  "theme.unpublish": "下架模板版式",
};
/** 模板列表的名称和操作共用同一个编辑地址。 */
function templateHref(row: Row) {
  return `/admin/templates/${encodeURIComponent(row.id)}`;
}

/** 已发布的同源封面按需加载，旧稿件或图片不可用时保留纸张图标。 */
function TemplateCover({ row }: { row: Row }) {
  const cover = (row.published as Row | null)?.cover;
  const src =
    typeof cover === "string" &&
    cover.startsWith(`/api/templates/${encodeURIComponent(row.id)}/cover?`) &&
    row.active
      ? cover
      : undefined;
  const [failed, setFailed] = useState<string>();
  return (
    <span className="adm-template-cover" aria-hidden="true">
      <FileText size={18} />
      {src && src !== failed && (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} />
      )}
    </span>
  );
}
/** 比较面向读者的内容：发布快照和仅在编辑时使用的自定义外观不计入差异。 */
function hasTemplateDraft(row: Row) {
  if (!row.published) return true;
  const draft = row.draft as Record<string, unknown>;
  const published = row.published as Record<string, unknown>;
  return Object.keys(draft).some(
    (key) =>
      key !== "publishedAppearance" &&
      key !== "customAppearance" &&
      (key === "appearance"
        ? JSON.stringify(draft[key]) !== JSON.stringify(published[key])
        : draft[key] !== published[key]),
  );
}
/** 只截短可见地址，复制时保留完整值并反馈浏览器权限错误。 */
function Wallet({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const notice = useNotice();
  return (
    <span className="adm-wallet">
      <code title={value}>{short(value)}</code>
      <Button
        variant="ghost"
        size="sm"
        isIconOnly
        aria-label={copied ? "地址已复制" : "复制完整地址"}
        onPress={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            notice("无法复制钱包地址，请检查浏览器剪贴板权限");
          }
        }}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </Button>
    </span>
  );
}
/** 管理列表将搜索、排序与分页写入 URL，详情与录入不改变当前筛选。 */
export function AdminList({ kind }: { kind: ListKind }) {
  // 混用 Pages API 时，Next 导航类型允许路由上下文缺省。
  const params = useSearchParams() ?? new URLSearchParams(),
    router = useRouter(),
    path = usePathname() ?? "/admin/" + kind,
    def = definitions[kind],
    action = useAdminAction();
  const isTemplates = kind === "templates";
  const rawFilter = params.get("filter");
  const q = params.get("q") || "",
    filter =
      (isTemplates
        ? templateStatuses.find(({ key }) => key === rawFilter)?.key
        : def.filters.find(([key]) => key === rawFilter)?.[0]) ?? "all",
    page = Math.max(
      1,
      Math.min(1000000, Math.floor(Number(params.get("page"))) || 1),
    );
  // 从旧链接读取权益筛选，切换任何条件后写回独立的 tier 参数。
  const selectedTier = params.get("tier") ?? rawFilter;
  const tier =
    templateTiers.find(([key]) => key === selectedTier)?.[0] ?? "all";
  const size = [15, 30, 50].includes(Number(params.get("size")))
    ? Number(params.get("size"))
    : 15;
  const sort =
    params.get("sort") || (kind === "templates" ? "position" : "createdAt");
  const direction =
    params.get("direction") === "asc"
      ? "asc"
      : params.get("direction") === "desc"
        ? "desc"
        : kind === "templates"
          ? "asc"
          : "desc";
  const query = new URLSearchParams({
    q,
    filter,
    page: String(page),
    size: String(size),
    sort,
    direction,
  });
  if (isTemplates) query.set("tier", tier);
  const list = useQuery({
    queryKey: ["private-admin-list", kind, query.toString()],
    queryFn: () => api<PageData>("admin/" + kind + "?" + query),
    retry: false,
    staleTime: 0,
    placeholderData: isTemplates ? keepPreviousData : undefined,
  });
  const [creditUser, setCreditUser] = useState<Row | null>(null);
  const [detail, setDetail] = useState<Row | null>(null),
    [target, setTarget] = useState<Row | null>(null),
    [reason, setReason] = useState(""),
    [txHash, setTxHash] = useState("");
  const [confirm, setConfirm] = useState<{
    title: string;
    message: string;
    destructive?: boolean;
    fn: () => Promise<unknown>;
  } | null>(null);
  /** 保留搜索、筛选和排序在 URL 中，兼容原有的权益筛选链接。 */
  function update(v: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    if (isTemplates && (rawFilter === "free" || rawFilter === "premium")) {
      next.delete("filter");
      if (tier !== "all") next.set("tier", tier);
    }
    Object.entries(v).forEach(([k, value]) => {
      if (value && value !== "all") next.set(k, value);
      else next.delete(k);
    });
    router.push(path + "?" + next, { scroll: false });
  }
  const rows = list.isPlaceholderData ? [] : list.data?.rows || [];
  const filtered = Boolean(
    q || filter !== "all" || (isTemplates && tier !== "all"),
  );
  /** 离开会员调整时清除该次提交错误，提交期间保留弹窗。 */
  function closeMembership() {
    if (action.busy) return;
    action.clearError();
    setTarget(null);
  }
  /** 发布已保存的草稿或下架现有版本，操作后统一刷新列表和统计。 */
  function changePublish(r: Row, active: boolean) {
    const t = r.draft as Row;
    action.clearError();
    setConfirm({
      title: active ? "发布已保存草稿" : "下架模板",
      destructive: !active,
      message: !active
        ? `确定下架“${t.name}”吗？已有简历不受影响。`
        : `确定发布“${t.name}”的已保存草稿吗？新建简历将使用此版本。`,
      fn: () =>
        api(`admin/templates/${encodeURIComponent(r.id)}`, "POST", {
          active,
        }),
    });
  }
  const columns: GridColumn<Row>[] =
    kind === "users"
      ? [
          {
            id: "wallet",
            title: "用户 / 钱包",
            sortable: true,
            rowHeader: true,
            // 未填写昵称的账户仍展示可复制的钱包地址。
            render: (r: Row) => (
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="adm-metric-icon shrink-0" data-tone="blue">
                  <UserRound size={16} aria-hidden="true" />
                </span>
                <div className="grid min-w-0 justify-items-start gap-0.5">
                  <strong className="wrap-anywhere">
                    {String(r.nickname || "").trim() || "钱包账户"}
                  </strong>
                  <Wallet value={String(r.wallet)} />
                </div>
              </div>
            ),
          },
          {
            id: "createdAt",
            title: "注册时间",
            sortable: true,
            render: (r: Row) => {
              return <>{date(String(r.createdAt))}</>;
            },
          },
          {
            id: "vip",
            title: "会员权益",
            sortable: true,
            render: (r: Row) => {
              return (
                <>
                  <Badge
                    value={r.vip ? "vip" : "free"}
                    label={r.vip ? "永久 VIP" : "免费用户"}
                  />
                </>
              );
            },
          },
          {
            id: "credits",
            title: "积分",
            // 具体限制直接显示在余额下方，便于判断需要恢复哪项权限。
            render: (r: Row) => (
              <div className="grid justify-items-start gap-1">
                <strong className="tabular-nums">
                  {Number(r.credits ?? 0).toLocaleString("zh-CN")} 积分
                </strong>
                {Boolean(r.acquisitionPaused) && (
                  <Badge value="review" label="获取模板已暂停" />
                )}
                {Boolean(r.submissionPaused) && (
                  <Badge value="review" label="模板投稿已暂停" />
                )}
              </div>
            ),
          },
          {
            id: "actions",
            title: "操作",
            sortable: false,
            hideable: false,
            render: (r: Row) => {
              return (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onPress={() => {
                      action.clearError();
                      setTarget(r);
                      setReason("");
                    }}
                  >
                    <Crown size={15} aria-hidden="true" />
                    调整权益
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() => setCreditUser(r)}
                  >
                    <History size={15} aria-hidden="true" />
                    流水与社区权限
                  </Button>
                </div>
              );
            },
          },
        ]
      : kind === "orders"
        ? [
            {
              id: "id",
              title: "订单 / 付款方",
              sortable: true,
              rowHeader: true,
              render: (r: Row) => {
                return (
                  <>
                    <b className="adm-mono" title={String(r.id)}>
                      {short(String(r.id))}
                    </b>
                    <small>
                      <Wallet value={String(r.wallet)} />
                    </small>
                  </>
                );
              },
            },
            {
              id: "amount",
              title: "金额 / 网络",
              sortable: true,
              render: (r: Row) => {
                const p = r.payment as Row;
                return (
                  <>
                    <b>
                      {String(p.amount)} {String(p.symbol)}
                    </b>
                    <small>{String(p.name)}</small>
                  </>
                );
              },
            },
            {
              id: "status",
              title: "状态",
              sortable: true,
              render: (r: Row) => {
                return (
                  <>
                    <Badge value={String(r.status)} />
                    {!!r.reason && (
                      <small className="adm-cell-note">
                        {String(r.reason)}
                      </small>
                    )}
                  </>
                );
              },
            },
            {
              id: "createdAt",
              title: "创建时间",
              sortable: true,
              render: (r: Row) => {
                return <>{date(String(r.createdAt))}</>;
              },
            },
            {
              id: "actions",
              title: "操作",
              sortable: false,
              hideable: false,
              render: (r: Row) => {
                return (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onPress={() => {
                        setDetail(r);
                        setTxHash("");
                      }}
                    >
                      查看与处理
                    </Button>
                  </>
                );
              },
            },
          ]
        : kind === "audit"
          ? [
              {
                id: "createdAt",
                title: "时间",
                sortable: true,
                rowHeader: true,
                render: (r: Row) => {
                  return <>{date(String(r.createdAt))}</>;
                },
              },
              {
                id: "action",
                title: "操作",
                sortable: true,
                render: (r: Row) => {
                  return (
                    <>
                      <b>{actions[String(r.action)] || String(r.action)}</b>
                      <small>{String(r.action)}</small>
                    </>
                  );
                },
              },
              {
                id: "actor",
                title: "管理员",
                sortable: true,
                render: (r: Row) => {
                  return (
                    <>
                      <Wallet value={String(r.actor)} />
                    </>
                  );
                },
              },
              {
                id: "target",
                title: "操作对象",
                sortable: true,
                render: (r: Row) => {
                  return (
                    <>
                      <code title={String(r.target)}>
                        {short(String(r.target))}
                      </code>
                    </>
                  );
                },
              },
              {
                id: "actions",
                title: "详情",
                sortable: false,
                hideable: false,
                render: (r: Row) => {
                  return (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={() => setDetail(r)}
                      >
                        查看详情
                      </Button>
                    </>
                  );
                },
              },
            ]
          : [
              {
                id: "name",
                title: "模板名称",
                sortable: true,
                rowHeader: true,
                width: "37%",
                render: (r: Row) => {
                  const t = r.draft as Row;
                  return (
                    <div className="flex min-w-0 items-center gap-3">
                      <TemplateCover key={r.id} row={r} />
                      <div className="grid min-w-0 justify-items-start gap-0.5">
                        <Link
                          href={templateHref(r)}
                          className="wrap-anywhere font-semibold"
                        >
                          {String(t.name)}
                        </Link>
                        <small className="wrap-anywhere font-mono text-xs text-muted">
                          {r.id}
                        </small>
                      </div>
                    </div>
                  );
                },
              },
              {
                id: "category",
                title: "分类 / 权益",
                sortable: false,
                render: (r: Row) => {
                  const t = r.draft as Row;
                  return (
                    <div className="grid justify-items-start gap-1">
                      <span>{String(t.category || "未分类")}</span>
                      <Badge
                        value={t.premium ? "vip" : "free"}
                        label={t.premium ? "永久 VIP" : "免费"}
                      />
                    </div>
                  );
                },
              },
              {
                id: "active",
                title: "发布状态",
                sortable: true,
                render: (r: Row) => {
                  const published = Boolean(r.active);
                  return (
                    <div className="grid justify-items-start gap-1">
                      <Badge
                        value={
                          published
                            ? "active"
                            : r.published
                              ? "inactive"
                              : "draft"
                        }
                        label={!published && r.published ? "已下架" : undefined}
                      />
                      {published && hasTemplateDraft(r) && (
                        <small className="text-xs text-muted">
                          有未发布修改
                        </small>
                      )}
                    </div>
                  );
                },
              },
              {
                id: "position",
                title: "目录顺序",
                sortable: true,
                render: (r: Row) => (
                  <span className="tabular-nums text-muted">
                    {String(r.position ?? "—")}
                  </span>
                ),
              },
              {
                id: "actions",
                title: "操作",
                sortable: false,
                hideable: false,
                render: (r: Row) => {
                  return (
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={templateHref(r)}
                        className={buttonVariants({
                          variant: "outline",
                          size: "sm",
                        })}
                      >
                        <Pencil size={14} aria-hidden="true" /> 编辑
                      </Link>
                      <Dropdown>
                        <Button
                          size="sm"
                          variant="ghost"
                          isIconOnly
                          isDisabled={action.busy}
                          aria-label={`${String((r.draft as Row).name)}的发布操作`}
                        >
                          <MoreHorizontal size={16} />
                        </Button>
                        <Dropdown.Popover
                          className="adm-popover"
                          placement="bottom end"
                        >
                          <Dropdown.Menu aria-label="模板发布操作">
                            {(!r.active || hasTemplateDraft(r)) && (
                              <Dropdown.Item
                                id="publish"
                                onAction={() => changePublish(r, true)}
                              >
                                <Send size={15} aria-hidden="true" />{" "}
                                发布已保存草稿
                              </Dropdown.Item>
                            )}
                            {Boolean(r.active) && (
                              <Dropdown.Item
                                id="unpublish"
                                variant="danger"
                                onAction={() => changePublish(r, false)}
                              >
                                下架模板
                              </Dropdown.Item>
                            )}
                          </Dropdown.Menu>
                        </Dropdown.Popover>
                      </Dropdown>
                    </div>
                  );
                },
              },
            ];
  return (
    <>
      {creditUser && (
        <UserCredits
          key={creditUser.id}
          user={creditUser}
          onClose={() => setCreditUser(null)}
        />
      )}
      {isTemplates ? (
        <>
          <header className="adm-overview-heading flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-[25px] leading-tight font-semibold tracking-tight sm:text-[29px]">
                {def.title}
              </h1>
              <p className="mt-1 text-[13px] text-muted">{def.description}</p>
            </div>
            <Link
              href="/admin/templates/new"
              className={buttonVariants({
                variant: "primary",
                size: "sm",
                className: "adm-settings-action",
              })}
            >
              <Plus size={16} aria-hidden="true" /> 新增模板
            </Link>
          </header>
          {/* 状态卡既展示目录概况，也可直接筛选对应记录。 */}
          <section aria-label="按发布状态筛选" className="adm-template-metrics">
            {templateStatuses.map(({ key, label, icon: Icon, tone }) => (
              <Button
                key={key}
                variant="ghost"
                className="adm-template-metric"
                aria-pressed={key === filter}
                onPress={() => update({ filter: key, page: "1" })}
              >
                <span className="adm-metric-icon" data-tone={tone}>
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className="adm-template-metric-label">{label}</span>
                <strong className="tabular-nums">
                  {list.data?.summary?.[key].toLocaleString("zh-CN") ?? "—"}
                </strong>
              </Button>
            ))}
          </section>
        </>
      ) : (
        <Heading title={def.title} description={def.description} />
      )}
      <div className="adm-list-content">
        {action.error && !target && (!isTemplates || !confirm) && (
          <AdminAlert>{action.error}</AdminAlert>
        )}
        {isTemplates && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="text-base font-semibold">模板列表</h2>
            <div className="adm-heading-actions">
              <Link
                href="/admin/dictionary"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <BookOpen size={16} />
                字典管理
              </Link>
              <Link
                href="/admin/community"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <UsersRound size={16} />
                社区模板与审核
              </Link>
            </div>
          </div>
        )}
        {/* 数量取自服务端的筛选总数，跨页时保持一致。 */}
        {kind === "users" && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">账户列表</h2>
            <span className="text-sm text-muted tabular-nums" role="status">
              {list.data &&
                `共 ${list.data.total.toLocaleString("zh-CN")} 位用户`}
            </span>
          </div>
        )}
        <DataGrid
          key={kind}
          label={def.title}
          responsiveRecords
          compactPagination
          columns={columns}
          rows={rows}
          total={list.data?.total}
          page={page}
          pageSize={list.data?.size || size}
          sort={{
            column: sort,
            direction: direction === "asc" ? "ascending" : "descending",
          }}
          onQueryChange={update}
          pending={list.isPending || list.isPlaceholderData}
          refreshing={list.isFetching}
          error={list.error}
          onRefresh={list.refetch}
          emptyTitle={
            filtered
              ? "没有符合条件的记录"
              : isTemplates
                ? "暂无模板"
                : "暂无记录"
          }
          emptyDescription={
            filtered
              ? "调整搜索关键词或清除筛选后重试。"
              : isTemplates
                ? "通过「新增模板」创建第一份模板。"
                : "产生数据后，将自动显示在这里。"
          }
          toolbar={
            <ListTools
              q={q}
              filter={isTemplates ? tier : filter}
              filterKey={isTemplates ? "tier" : undefined}
              additionalFilters={
                isTemplates && filter !== "all" ? { filter: "all" } : undefined
              }
              filters={def.filters}
              update={update}
              placeholder={def.search}
              filterLabel={
                isTemplates
                  ? "筛选模板权益"
                  : kind === "users"
                    ? "筛选会员与社区权限"
                    : undefined
              }
            />
          }
        />
      </div>
      <Dialog
        open={!!target}
        onClose={closeMembership}
        dismissible={!action.busy}
        title="调整用户会员权益"
        description={
          typeof target?.nickname === "string" ? target.nickname : undefined
        }
      >
        <form
          className="adm-form"
          onSubmit={(e) => {
            e.preventDefault();
            // 去掉首尾空白，并沿用服务端的审计原因长度要求。
            const trimmedReason = reason.trim();
            if (!target || action.busy || trimmedReason.length < 3) return;
            void action.run(async () => {
              await api("admin/users/" + target.id, "PATCH", {
                vip: !target.vip,
                reason: trimmedReason,
              });
              setTarget(null);
            }, "会员权益已调整并记录审计");
          }}
        >
          <div className="adm-callout flex flex-wrap items-center gap-2">
            <span>会员状态</span>
            <Badge
              value={target?.vip ? "vip" : "free"}
              label={target?.vip ? "永久 VIP" : "免费用户"}
            />
            <ArrowRight size={15} aria-label="变更为" />
            <Badge
              value={target?.vip ? "free" : "vip"}
              label={target?.vip ? "免费用户" : "永久 VIP"}
            />
          </div>
          <AdminField
            label="用户钱包"
            readOnly
            value={String(target?.wallet || "")}
          />
          <AdminTextArea
            label="处理原因"
            note="至少 3 个字，原因将记入审计日志。"
            required
            minLength={3}
            maxLength={500}
            rows={4}
            readOnly={action.busy}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              isDisabled={action.busy}
              onPress={closeMembership}
            >
              取消
            </Button>
            <Button
              type="submit"
              variant={target?.vip ? "danger" : "primary"}
              isDisabled={reason.trim().length < 3}
              isPending={action.busy}
            >
              {target?.vip ? "确认撤销 VIP" : "确认授予 VIP"}
            </Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={!!detail}
        onClose={() => {
          if (!action.busy) {
            action.clearError();
            setDetail(null);
          }
        }}
        dismissible={!action.busy}
        title={kind === "orders" ? "订单详情与处理" : "审计记录详情"}
        wide
      >
        <div className="adm-detail">
          {/* 订单字段与审计记录采用描述列表，长编号和 JSON 可以换行。 */}
          <dl>
            {detail &&
              Object.entries(detail)
                .filter(([k]) => k !== "payment")
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>
                      {{
                        id: "记录编号",
                        wallet: "付款钱包",
                        status: "当前状态",
                        reason: "处理说明",
                        createdAt: "创建时间",
                        actor: "操作管理员",
                        action: "操作类型",
                        target: "操作对象",
                        detail: "变更详情",
                        txHash: "交易哈希",
                        submittedHash: "已提交交易",
                        userId: "用户编号",
                        updatedAt: "更新时间",
                        confirmedAt: "确认时间",
                      }[k] || k}
                    </dt>
                    <dd>
                      <code
                        data-structured={
                          v !== null && typeof v === "object" ? "" : undefined
                        }
                      >
                        {v == null ? (
                          "—"
                        ) : k.endsWith("At") && typeof v === "string" ? (
                          date(v)
                        ) : k === "status" ? (
                          <Badge value={String(v)} />
                        ) : typeof v === "object" ? (
                          JSON.stringify(v, null, 2)
                        ) : (
                          String(v)
                        )}
                      </code>
                    </dd>
                  </div>
                ))}
          </dl>
          {kind === "orders" && detail?.payment != null && (
            <>
              <h3>创建订单时锁定的收款参数</h3>
              <dl>
                {Object.entries(detail.payment as Row).map(([k, v]) => (
                  <div key={k}>
                    <dt>
                      {{
                        chainId: "网络 ID",
                        name: "网络",
                        token: "代币合约",
                        symbol: "币种",
                        amount: "金额",
                        decimals: "代币精度",
                        recipient: "收款钱包",
                        confirmations: "确认数",
                      }[k] || k}
                    </dt>
                    <dd>
                      <code>{String(v)}</code>
                    </dd>
                  </div>
                ))}
              </dl>
              {detail.status !== "confirmed" && (
                <form
                  className="adm-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    action.clearError();
                    setConfirm({
                      title: "补验此笔交易",
                      message:
                        "仅对当前订单核验此交易，精确匹配后才会开通会员。",
                      fn: async () => {
                        await api("admin/orders/" + detail.id, "POST", {
                          hash: txHash,
                        });
                        setDetail(null);
                      },
                    });
                  }}
                >
                  <AdminField
                    label="补验交易哈希"
                    required
                    pattern="0x[a-fA-F0-9]{64}"
                    placeholder="0x…"
                    value={txHash}
                    onChange={(e) => setTxHash(e.target.value)}
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    isDisabled={action.busy}
                  >
                    核验交易
                  </Button>
                </form>
              )}
              {detail.status === "pending" && (
                <Button
                  variant="danger-soft"
                  onPress={() => {
                    action.clearError();
                    setConfirm({
                      title: "取消待支付订单",
                      destructive: true,
                      message:
                        "取消后此订单不再自动开通会员；之后到账需人工处理。",
                      fn: async () => {
                        await api("admin/orders/" + detail.id, "DELETE");
                        setDetail(null);
                      },
                    });
                  }}
                >
                  取消此订单
                </Button>
              )}
            </>
          )}
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
        </div>
      </Dialog>
      <Confirmation
        value={confirm}
        busy={action.busy}
        error={action.error}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm)
            void action.run(confirm.fn).then((ok) => {
              if (ok) setConfirm(null);
            });
        }}
      />
    </>
  );
}
