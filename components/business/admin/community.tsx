"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Accordion, Button, buttonVariants } from "@heroui/react";
import { api } from "@/lib/http/platform-client";
import { DataGrid, type GridColumn } from "@/components/ui/table/data-grid";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import {
  Heading,
  AdminAlert,
  AdminDialog,
  ListTools,
  QueryState,
  useAdminAction,
  Badge,
  date,
  short,
} from "./shared";
import { AdminTextArea } from "./controls";
import { ResumePaper } from "../resume/resume-paper";
import type { CommunityDraft } from "@/types/business/templates/community";
import type { Paginated } from "@/types/common/pagination";
type Row = Record<string, unknown> & { id: string };

/** 各视图只暴露接口实际支持的筛选条件。 */
const views = {
  queue: {
    label: "投稿审核",
    filter: "pending",
    filters: [
      ["pending", "待审核"],
      ["all", "全部稿件"],
      ["returned", "退回修改"],
      ["draft", "草稿"],
      ["active", "已上架"],
    ],
    search: "搜索模板名称…",
    empty: "没有符合条件的稿件",
  },
  usage: {
    label: "使用核查",
    filter: "all",
    filters: [],
    search: "输入完整账号 ID…",
    empty: "没有符合条件的使用记录",
  },
  reports: {
    label: "模板反馈",
    filter: "open",
    filters: [
      ["open", "待处理"],
      ["resolved", "已处理"],
    ],
    search: undefined,
    empty: "当前状态下没有反馈",
  },
} satisfies Record<
  string,
  {
    label: string;
    filter: string;
    filters: [string, string][];
    search: string | undefined;
    empty: string;
  }
>;

/** 仅在提交了完整账号 ID 后查询使用明细。 */
function validateUserId(value: string) {
  return !value || /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
    ? undefined
    : "请输入完整的账号 ID（UUID），不是钱包地址。";
}

/** 集中处理社区投稿、使用核查与模板反馈，并提供返回平台模板管理的入口。 */
export function CommunityAdmin() {
  const [tab, setTab] = useState<keyof typeof views>("queue"),
    [page, setPage] = useState(1),
    [size, setSize] = useState(15),
    [filter, setFilter] = useState("pending"),
    [search, setSearch] = useState(""),
    [reason, setReason] = useState(""),
    [selected, setSelected] = useState<Row | null>(null),
    [reviewId, setReviewId] = useState<string | null>(null);
  const view = views[tab];
  const action = useAdminAction();
  const path =
    "admin/community" +
    (tab === "queue" ? "" : tab === "usage" ? "/usage" : "/reports");
  // 每页条数进入请求与缓存键，切换视图时保留用户选择。
  const params = new URLSearchParams({
    page: String(page),
    size: String(size),
    filter,
    q: search,
  });
  if (tab === "usage" && search) params.set("userId", search);
  const list = useQuery({
    queryKey: ["private-admin-community", tab, params.toString()],
    queryFn: () => api<Paginated<Row>>(path + "?" + params),
    retry: false,
    staleTime: 0,
  });
  const detail = useQuery({
    queryKey: ["private-admin-review", reviewId],
    queryFn: () =>
      api<{
        id: string;
        draft: CommunityDraft & { coverImage?: string };
        published?: CommunityDraft;
        revision: number;
        status: string;
        active: boolean;
      }>("admin/community/" + reviewId),
    enabled: !!reviewId,
    retry: false,
    staleTime: 0,
  });
  /** 操作成功后关闭面板，统一由提交钩子刷新管理列表。 */
  async function perform(fn: () => Promise<unknown>) {
    const ok = await action.run(fn, "处理已保存");
    if (ok) {
      setSelected(null);
      setReviewId(null);
      setReason("");
    }
  }
  const columns: GridColumn<Row>[] =
    tab === "queue"
      ? [
          {
            id: "name",
            title: "模板稿件",
            rowHeader: true,
            render: (r) => (
              <>
                <strong>{(r.draft as CommunityDraft).name}</strong>
                <small>
                  {(r.draft as CommunityDraft).category} ·{" "}
                  {(r.draft as CommunityDraft).price} 积分
                </small>
              </>
            ),
          },
          {
            id: "author",
            title: "作者",
            render: (r) => (
              <>
                <span>{String(r.nickname || "创作者")}</span>
                <small className="adm-mono">{String(r.author)}</small>
              </>
            ),
          },
          {
            id: "status",
            title: "审核 / 发布",
            render: (r) => (
              <>
                <Badge
                  value={String(r.status)}
                  label={r.status === "pending" ? "待审核" : undefined}
                />
                <small>
                  {r.active ? "已发布版本在架" : "未在架"} · 第{" "}
                  {String(r.draftRevision)} 稿
                </small>
              </>
            ),
          },
          {
            id: "actions",
            title: "操作",
            render: (r) => (
              <div className="adm-inline-actions">
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    setReviewId(r.id);
                    setReason("");
                  }}
                >
                  查看稿件
                </Button>
                {!!r.publishedVersion && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => {
                      setSelected(r);
                      setReason("");
                    }}
                  >
                    {r.active ? "下架" : "重新上架"}
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : tab === "usage"
        ? [
            {
              id: "wallet",
              title: "使用账号",
              rowHeader: true,
              render: (r) => (
                <Link
                  className="adm-text-link"
                  title={String(r.wallet)}
                  href={
                    "/admin/users?" +
                    new URLSearchParams({ q: String(r.wallet) })
                  }
                >
                  {short(String(r.wallet))}
                </Link>
              ),
            },
            {
              id: "template",
              title: "模板 / 结算",
              render: (r) => (
                <>
                  <code>{String(r.templateId)}</code>
                  <small>
                    {String(r.settlement)} · 标价 {String(r.price)}
                  </small>
                </>
              ),
            },
            {
              id: "time",
              title: "首次使用时间",
              render: (r) => date(String(r.createdAt)),
            },
            {
              id: "valid",
              title: "人气状态",
              render: (r) => (
                <>
                  {r.valid ? "有效使用" : "已排除 / 自用"}
                  <small>{String(r.exclusionReason || "")}</small>
                </>
              ),
            },
            {
              id: "actions",
              title: "核查",
              render: (r) => (
                <Button
                  variant="outline"
                  size="sm"
                  isDisabled={r.settlement === "self"}
                  onPress={() => {
                    setSelected(r);
                    setReason("");
                  }}
                >
                  {r.valid ? "标记异常" : "恢复有效"}
                </Button>
              ),
            },
          ]
        : [
            {
              id: "template",
              title: "模板",
              rowHeader: true,
              render: (r) => <code>{String(r.templateId)}</code>,
            },
            {
              id: "reason",
              title: "反馈内容",
              render: (r) => String(r.reason),
            },
            {
              id: "time",
              title: "反馈时间",
              render: (r) => date(String(r.createdAt)),
            },
            {
              id: "actions",
              title: "处理结果",
              render: (r) =>
                r.resolved ? (
                  <span>{String(r.resolution || "已处理")}</span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() => {
                      setSelected(r);
                      setReason("");
                    }}
                  >
                    填写处理结果
                  </Button>
                ),
            },
          ];
  return (
    <>
      <Heading
        title="社区模板与审核"
        description="审核投稿材料、核查模板使用与处理反馈。私人来源简历不在审核范围内。"
        action={
          <Link
            className={buttonVariants({ variant: "outline" })}
            href="/admin/templates"
          >
            模板管理
          </Link>
        }
      />
      <StudioSegments
        label="社区管理模块"
        value={tab}
        onChange={(v) => {
          setTab(v);
          setFilter(views[v].filter);
          setPage(1);
          setSearch("");
        }}
        options={[
          { id: "queue", label: views.queue.label },
          { id: "usage", label: views.usage.label },
          { id: "reports", label: views.reports.label },
        ]}
      />
      {tab === "usage" && (
        <p className="adm-help">排除异常使用仅影响人气，不追缴历史积分。</p>
      )}
      <DataGrid
        key={tab}
        label={view.label}
        responsiveRecords
        compactPagination
        rows={list.data?.rows || []}
        columns={columns}
        total={list.data?.total}
        page={page}
        pageSize={list.data?.size ?? size}
        pending={list.isPending}
        refreshing={list.isFetching}
        error={list.error}
        emptyTitle={view.empty}
        emptyDescription={
          search
            ? "可以清除搜索条件后再试。"
            : "符合此视图条件的记录会显示在这里。"
        }
        onRefresh={() => list.refetch()}
        onQueryChange={(v) => {
          if (v.size) setSize(Number(v.size));
          setPage(Number(v.page) || 1);
        }}
        toolbar={
          <ListTools
            q={search}
            filter={filter}
            filters={view.filters}
            defaultFilter={view.filter}
            filterLabel={tab === "reports" ? "处理状态" : "审核状态"}
            placeholder={view.search}
            validateSearch={tab === "usage" ? validateUserId : undefined}
            update={(v) => {
              if (v.q !== undefined) setSearch(v.q);
              if (v.filter !== undefined) setFilter(v.filter);
              setPage(1);
            }}
          />
        }
      />
      <AdminDialog
        open={!!reviewId}
        onClose={() => {
          action.clearError();
          setReviewId(null);
        }}
        dismissible={!action.busy}
        title="投稿材料审核"
        description="决议绑定当前提交版本；通过后冻结正文、外观与素材。"
        wide
      >
        <QueryState
          pending={detail.isPending}
          error={detail.error}
          retry={detail.refetch}
        />
        {detail.data && !detail.error && (
          <div className="form-stack">
            <div className="adm-callout">
              {detail.data.draft.name} · {detail.data.draft.price} 积分 · 第{" "}
              {detail.data.revision} 稿
            </div>
            {/* 作者端无需填写或查看的系统标识，可在审核详情中复制。 */}
            <p className="break-all text-sm text-muted">
              唯一标识 <code>{detail.data.id}</code>
            </p>
            <div className="compare-grid">
              <div>
                <h3>当前稿件</h3>
                <pre>{detail.data.draft.markdown}</pre>
              </div>
              <div>
                <h3>当前发布版本</h3>
                <pre>{detail.data.published?.markdown || "尚未发布"}</pre>
              </div>
            </div>
            {/* 正文始终可比较；完整纸张预览与样式不占用默认审核视图。 */}
            <Accordion>
              <Accordion.Item>
                <Accordion.Heading>
                  <Accordion.Trigger>
                    稿件预览 <Accordion.Indicator />
                  </Accordion.Trigger>
                </Accordion.Heading>
                <Accordion.Panel>
                  <Accordion.Body>
                    {/* 同时审核将出现在模板中心的第一页封面。 */}
                    {detail.data.draft.coverImage && (
                      <img
                        className="mb-3 w-32 rounded-md border border-separator"
                        src={`data:image/jpeg;base64,${detail.data.draft.coverImage}`}
                        alt="提交的模板封面"
                      />
                    )}
                    <div className="community-author-preview">
                      <ResumePaper
                        markdown={detail.data.draft.markdown}
                        appearance={detail.data.draft.appearance}
                      />
                    </div>
                  </Accordion.Body>
                </Accordion.Panel>
              </Accordion.Item>
              <Accordion.Item>
                <Accordion.Heading>
                  <Accordion.Trigger>
                    外观与素材数据 <Accordion.Indicator />
                  </Accordion.Trigger>
                </Accordion.Heading>
                <Accordion.Panel>
                  <Accordion.Body>
                    <pre>
                      {JSON.stringify(detail.data.draft.appearance, null, 2)}
                    </pre>
                  </Accordion.Body>
                </Accordion.Panel>
              </Accordion.Item>
            </Accordion>
            {action.error && <AdminAlert>{action.error}</AdminAlert>}
            {detail.data.status === "pending" && (
              <>
                <AdminTextArea
                  label="审核意见（退回必填）"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  readOnly={action.busy}
                  rows={3}
                />
                <div className="dialog-actions">
                  <Button
                    variant="outline"
                    isDisabled={
                      detail.data.status !== "pending" ||
                      reason.trim().length < 3 ||
                      action.busy
                    }
                    onPress={() =>
                      void perform(() =>
                        api("admin/community/" + reviewId + "/review", "POST", {
                          revision: detail.data!.revision,
                          approve: false,
                          reason,
                        }),
                      )
                    }
                  >
                    退回修改
                  </Button>
                  <Button
                    isDisabled={detail.data.status !== "pending" || action.busy}
                    isPending={action.busy}
                    onPress={() =>
                      void perform(() =>
                        api("admin/community/" + reviewId + "/review", "POST", {
                          revision: detail.data!.revision,
                          approve: true,
                          reason,
                        }),
                      )
                    }
                  >
                    审核通过并上架
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </AdminDialog>
      <AdminDialog
        open={!!selected}
        onClose={() => {
          action.clearError();
          setSelected(null);
        }}
        dismissible={!action.busy}
        title={
          tab === "queue"
            ? "调整上架状态"
            : tab === "usage"
              ? "核查有效使用"
              : "处理模板反馈"
        }
        description="必须填写依据或处理原因，操作将写入审计。"
      >
        <div className="form-stack">
          <AdminTextArea
            label={
              tab === "reports"
                ? "处理结果（至少 3 字）"
                : "处理依据（至少 3 字）"
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            readOnly={action.busy}
            rows={4}
          />
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          <Button
            isPending={action.busy}
            isDisabled={reason.trim().length < 3}
            onPress={() =>
              void perform(() =>
                tab === "queue"
                  ? api(
                      "admin/community/" + selected!.id + "/listing",
                      "PATCH",
                      { active: !selected!.active, reason },
                    )
                  : tab === "usage"
                    ? api("admin/community/usage/" + selected!.id, "PATCH", {
                        valid: !selected!.valid,
                        reason,
                      })
                    : api("admin/community/reports/" + selected!.id, "PATCH", {
                        reason,
                      }),
              )
            }
          >
            确认保存
          </Button>
        </div>
      </AdminDialog>
    </>
  );
}
