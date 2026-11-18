"use client";
import { UserCredits } from "./community";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, buttonVariants } from "@heroui/react";
import { DataGrid, type GridColumn } from "@/components/ui/table/data-grid";
import { AdminField, AdminTextArea } from "./controls";
import { useQuery } from "@tanstack/react-query";
import { Plus, ArrowUpRight, Copy, Check } from "lucide-react";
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
    description: "管理用户会员权益，人工调整需填写处理原因。",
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
    search: "搜索订单号或付款钱包…",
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
    description: "维护模板内容与上架状态，模板变更不会改动用户已有简历。",
    search: "搜索模板名称…",
    filters: [
      ["all", "全部模板"],
      ["active", "已发布"],
      ["inactive", "未上架"],
      ["premium", "高级模板"],
      ["free", "免费模板"],
    ],
  },
  themes: {
    title: "主题管理",
    description: "管理简历版式、颜色与样式，发布后供新建简历使用。",
    search: "搜索主题名称…",
    filters: [
      ["all", "全部主题"],
      ["active", "已发布"],
      ["inactive", "未上架"],
      ["classic", "经典"],
      ["minimal", "极简"],
      ["line", "线条"],
      ["serif", "衬线"],
      ["bold", "重点"],
      ["columns", "双栏"],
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
      ["theme", "主题管理"],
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
  "theme.draft": "保存主题草稿",
  "theme.publish": "发布主题",
  "theme.unpublish": "下架主题",
};
function Wallet({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="adm-wallet">
      <code title={value}>{short(value)}</code>
      <Button
        variant="ghost"
        size="sm"
        isIconOnly
        aria-label="复制完整地址"
        onPress={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </Button>
    </span>
  );
}
export function AdminList({ kind }: { kind: ListKind }) {
  const params = useSearchParams(),
    router = useRouter(),
    path = usePathname(),
    def = definitions[kind],
    action = useAdminAction();
  const q = params.get("q") || "",
    filter = params.get("filter") || "all",
    page = Math.max(
      1,
      Math.min(1000000, Math.floor(Number(params.get("page"))) || 1),
    );
  const size = [15, 30, 50].includes(Number(params.get("size")))
    ? Number(params.get("size"))
    : 15;
  const sort =
    params.get("sort") ||
    (kind === "templates" || kind === "themes" ? "position" : "createdAt");
  const direction =
    params.get("direction") === "asc"
      ? "asc"
      : params.get("direction") === "desc"
        ? "desc"
        : kind === "templates" || kind === "themes"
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
  const [creditUser,setCreditUser]=useState<Row|null>(null);
  const [detail, setDetail] = useState<Row | null>(null),
    [target, setTarget] = useState<Row | null>(null),
    [reason, setReason] = useState(""),
    [txHash, setTxHash] = useState("");
  const [confirm, setConfirm] = useState<{
    title: string;
    message: string;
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
  function changePublish(r: Row) {
    const t = r.draft as Row;
    setConfirm({
      title: r.active ? "下架内容" : "发布已保存草稿",
      message: r.active
        ? `确定下架“${t.name}”吗？已有简历不受影响。`
        : `确定发布“${t.name}”的已保存草稿吗？`,
      fn: () => api(`admin/${kind}/${r.id}`, "POST", { active: !r.active }),
    });
  }
  const columns: GridColumn<Row>[] =
    kind === "users"
      ? [
          {
            id: "wallet",
            title: "用户钱包",
            sortable: true,
            rowHeader: true,
            render: (r: Row) => {
              return (
                <>

                  <Wallet value={String(r.wallet)} />
                </>
              );
            },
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
            id: "credits", title: "积分 / 社区权限", render:(r:Row)=><><strong>{String(r.credits||0)} 积分</strong><small>{r.acquisitionPaused || r.submissionPaused?'有限制':'正常'}</small><Button variant="ghost" size="sm" onPress={()=>setCreditUser(r)}>流水与权限</Button></>,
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
                      setTarget(r);
                      setReason("");
                    }}
                  >
                    调整权益
                  </Button>
                </>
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
                title: kind === "templates" ? "模板名称" : "主题名称",
                sortable: true,
                rowHeader: true,
                render: (r: Row) => {
                  const t = r.draft as Row;
                  return (
                    <>
                      <div className="adm-content-name">
                        <span
                          className="adm-content-icon"
                          style={{
                            color: String(t.color || "#4f6ee5"),
                          }}
                        >
                          {kind === "templates" ? "Aa" : "Tt"}
                        </span>
                        <div>
                          <Link href={`${path}/${r.id}`}>{String(t.name)}</Link>
                          <small>{String(r.id)}</small>
                        </div>
                      </div>
                    </>
                  );
                },
              },
              {
                id: "category",
                title: kind === "templates" ? "分类 / 权益" : "版式 / 颜色",
                sortable: false,
                render: (r: Row) => {
                  const t = r.draft as Row;
                  return (
                    <>
                      {kind === "templates" ? (
                        <>
                          <span>{String(t.category)}</span>
                          <small>
                            {t.premium ? "高级 · 永久 VIP" : "免费模板"}
                          </small>
                        </>
                      ) : (
                        <>
                          <span>{String(t.style)}</span>
                          <small>{String(t.color)}</small>
                        </>
                      )}
                    </>
                  );
                },
              },
              {
                id: "active",
                title: "发布状态",
                sortable: true,
                render: (r: Row) => {
                  return (
                    <>
                      <Badge value={r.active ? "active" : "inactive"} />
                      {JSON.stringify(r.draft) !==
                        JSON.stringify(r.published) && (
                        <small>存在未发布草稿</small>
                      )}
                    </>
                  );
                },
              },
              {
                id: "position",
                title: "排序",
                sortable: true,
                render: (r: Row) => {
                  return <>{String(r.position)}</>;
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
                        <Link href={`${path}/${r.id}`}>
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
      <UserCredits key={creditUser?.id||"closed"} user={creditUser} onClose={()=>{setCreditUser(null);void list.refetch();}}/>
      {kind==="templates"&&<div className="adm-inline-actions"><Link className="adm-text-link" href="/admin/templates">平台精选</Link><Link className="adm-text-link" href="/admin/community">社区投稿与审核</Link></div>}
      <Heading
        title={def.title}
        description={def.description}
        action={
          kind === "templates" || kind === "themes" ? (
            <Link
              className={buttonVariants({ variant: "primary" })}
              href={path + "/new"}
            >
              <Plus size={16} />
              新增{kind === "templates" ? "模板" : "主题"}
            </Link>
          ) : undefined
        }
      />
      <div className="adm-list-content">
        {action.error && <AdminAlert>{action.error}</AdminAlert>}
        <DataGrid
          key={kind}
          label={def.title}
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
          <Button type="submit" isPending={action.busy}>
            确认调整并记录审计
          </Button>
        </form>
      </Dialog>
      <Dialog
        open={!!detail}
        onClose={() => {
          if (!action.busy) setDetail(null);
        }}
        title={kind === "orders" ? "订单详情与处理" : "审计记录详情"}
        wide
      >
        <div className="adm-detail">
          {detail &&
            Object.entries(detail)
              .filter(([k]) => k !== "payment")
              .map(([k, v]) => (
                <div key={k}>
                  <span>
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
                    }[k] || k}
                  </span>
                  <code>
                    {v === null
                      ? "—"
                      : typeof v === "object"
                        ? JSON.stringify(v, null, 2)
                        : String(v)}
                  </code>
                </div>
              ))}
          {kind === "orders" && detail && (
            <>
              <h3>创建订单时锁定的收款参数</h3>
              {Object.entries(detail.payment as Row).map(([k, v]) => (
                <div key={k}>
                  <span>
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
                  </span>
                  <code>{String(v)}</code>
                </div>
              ))}
              <form
                className="adm-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setConfirm({
                    title: "补验此笔交易",
                    message: "仅对当前订单核验此交易，精确匹配后才会开通会员。",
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
              {detail.status === "pending" && (
                <Button
                  variant="danger-soft"
                  onPress={() =>
                    setConfirm({
                      title: "取消待支付订单",
                      message:
                        "取消后此订单不再自动开通会员；之后到账需人工处理。",
                      fn: async () => {
                        await api("admin/orders/" + detail.id, "DELETE");
                        setDetail(null);
                      },
                    })
                  }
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
