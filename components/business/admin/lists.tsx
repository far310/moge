"use client";
import { UserCredits } from "./user-credits";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, buttonVariants } from "@heroui/react";
import { DataGrid, type GridColumn } from "@/components/ui/table/data-grid";
import { AdminField, AdminTextArea } from "./controls";
import { useQuery } from "@tanstack/react-query";
import { Plus, ArrowUpRight, BookOpen, Copy, Check, UsersRound } from "lucide-react";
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
import type { ListKind } from "@/types/business/admin/lists";
import type { Paginated } from "@/types/common/pagination";
import { useNotice } from "@/components/common/feedback/notice-provider";

type Row = Record<string, unknown> & { id: string };
type PageData = Paginated<Row>;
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
    description: "查询钱包账户、会员状态与积分记录。",
    search: "搜索钱包地址…",
    filters: [
      ["all", "全部用户"],
      ["free", "免费用户"],
      ["vip", "永久 VIP"],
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
    description: "编辑简历模板的内容和版式，管理草稿与发布状态。",
    search: "搜索模板名称…",
    filters: [
      ["all", "全部模板"],
      ["active", "已发布"],
      ["inactive", "未上架"],
      ["premium", "高级模板"],
      ["free", "免费模板"],
    ],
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
/** 比较可编辑字段，发布时生成的外观快照不视为草稿改动。 */
function hasTemplateDraft(row: Row) {
  if (!row.published) return true;
  const draft = row.draft as Record<string, unknown>;
  const published = row.published as Record<string, unknown>;
  return Object.keys(draft).some(
    (key) => key !== "publishedAppearance" && (
      key === "appearance"
        ? JSON.stringify(draft[key]) !== JSON.stringify(published[key])
        : draft[key] !== published[key]
    ),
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
  const params = useSearchParams(),
    router = useRouter(),
    path = usePathname(),
    def = definitions[kind],
    action = useAdminAction();
  const q = params.get("q") || "",
    // 旧的类型筛选链接打开时回到全部模板。
    filter = def.filters.find(([key]) => key === params.get("filter"))?.[0] || "all",
    page = Math.max(
      1,
      Math.min(1000000, Math.floor(Number(params.get("page"))) || 1),
    );
  const size = [15, 30, 50].includes(Number(params.get("size")))
    ? Number(params.get("size"))
    : 15;
  const sort =
    params.get("sort") ||
    (kind === "templates" ? "position" : "createdAt");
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
  const list = useQuery({
    queryKey: ["private-admin-list", kind, query.toString()],
    queryFn: () => api<PageData>("admin/" + kind + "?" + query),
    retry: false,
    staleTime: 0,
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
  function update(v: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    Object.entries(v).forEach(([k, value]) => {
      if (value && value !== "all") next.set(k, value);
      else next.delete(k);
    });
    router.push(path + "?" + next, { scroll: false });
  }
  const rows = list.data?.rows || [];
  /** 发布同一模板中已保存的内容和版式。 */
  function changePublish(r: Row) {
    const t = r.draft as Row;
    setConfirm({
      title: r.active ? "下架模板" : "发布已保存草稿",
      message: r.active
        ? `确定下架“${t.name}”吗？已有简历不受影响。`
        : `确定发布“${t.name}”的已保存草稿吗？`,
      fn: () =>
        api(`admin/templates/${encodeURIComponent(r.id)}`, "POST", {
          active: !r.active,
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
            // 昵称方便浏览，钱包地址仍是可复制的账户标识。
            render: (r: Row) => (
              <div className="grid justify-items-start">
                {typeof r.nickname === "string" && r.nickname.trim() && (
                  <strong className="wrap-anywhere">{r.nickname}</strong>
                )}
                <Wallet value={String(r.wallet)} />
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
            // 此列展示余额与限制，详情入口集中在操作列。
            render: (r: Row) => (
              <div className="flex flex-wrap items-center gap-2">
                <strong className="tabular-nums">
                  {String(r.credits ?? 0)} 积分
                </strong>
                {Boolean(r.acquisitionPaused || r.submissionPaused) && (
                  <Badge value="review" label="权限受限" />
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
                    variant="outline"
                    size="sm"
                    onPress={() => {
                      setTarget(r);
                      setReason("");
                    }}
                  >
                    调整权益
                  </Button>
                  <Button
                    variant="tertiary"
                    size="sm"
                    onPress={() => setCreditUser(r)}
                  >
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
                render: (r: Row) => {
                  const t = r.draft as Row;
                  return (
                    <div className="grid justify-items-start gap-0.5">
                      <Link href={templateHref(r)} className="font-medium">
                        {String(t.name)}
                      </Link>
                      <small className="text-xs text-muted">{r.id}</small>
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
                    <div className="grid gap-0.5">
                      <span>{String(t.category)}</span>
                      <small className="text-xs text-muted">
                        {t.premium ? "永久 VIP" : "免费"}
                      </small>
                    </div>
                  );
                },
              },
              {
                id: "active",
                title: "发布状态",
                sortable: true,
                render: (r: Row) => {
                  return (
                    <div className="grid justify-items-start gap-0.5">
                      <Badge value={r.active ? "active" : "inactive"} />
                      {hasTemplateDraft(r) && (
                        <small className="text-xs text-muted">存在未发布草稿</small>
                      )}
                    </div>
                  );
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
                      <div className="adm-row-actions">
                        <Link href={templateHref(r)} className="inline-flex items-center gap-1">
                          编辑 <ArrowUpRight size={13} />
                        </Link>
                        <Button
                          size="sm"
                          variant="ghost"
                          isDisabled={action.busy}
                          onPress={() => changePublish(r)}
                        >
                          {r.active ? "下架" : "发布"}
                        </Button>
                      </div>
                    </>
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
      <Heading
        title={def.title}
        description={def.description}
        action={
          kind === "templates" ? (
            <div className="adm-heading-actions">
              <Link href="/admin/dictionary" className={buttonVariants({ variant: "outline" })}>
                <BookOpen size={16} />
                字典管理
              </Link>
              <Link
                href="/admin/community"
                className={buttonVariants({ variant: "outline" })}
              >
                <UsersRound size={16} />
                社区模板与审核
              </Link>
              <Link
                href="/admin/templates/new"
                className={buttonVariants({ variant: "primary" })}
              >
                <Plus size={16} />
                新增模板
              </Link>
            </div>
          ) : undefined
        }
      />
      <div className="adm-list-content">
        {action.error && <AdminAlert>{action.error}</AdminAlert>}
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
          pending={list.isPending}
          refreshing={list.isFetching}
          error={list.error}
          onRefresh={list.refetch}
          emptyTitle={q || filter !== "all" ? "没有符合条件的记录" : "暂无记录"}
          emptyDescription={
            q || filter !== "all"
              ? "调整搜索关键词或清除筛选后重试。"
              : "产生数据后，将自动显示在这里。"
          }
          toolbar={
            <ListTools
              q={q}
              filter={filter}
              filters={def.filters}
              update={update}
              placeholder={def.search}
            />
          }
        />
      </div>
      <Dialog
        open={!!target}
        onClose={() => {
          if (!action.busy) setTarget(null);
        }}
        title="调整用户会员权益"
      >
        <form
          className="adm-form"
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(async () => {
              await api("admin/users/" + target?.id, "PATCH", {
                vip: !target?.vip,
                reason,
              });
              setTarget(null);
            }, "会员权益已调整并记录审计");
          }}
        >
          <div className="adm-callout">
            将{target?.vip ? "撤销" : "授予"}该用户的永久 VIP 权益。
          </div>
          <AdminField
            label="用户钱包"
            readOnly
            value={String(target?.wallet || "")}
          />
          <AdminTextArea
            label="处理原因"
            required
            minLength={3}
            maxLength={500}
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              isDisabled={action.busy}
              onPress={() => setTarget(null)}
            >
              取消
            </Button>
            <Button type="submit" variant="primary" isPending={action.busy}>
              确认调整并记录审计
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
