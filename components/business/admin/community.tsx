"use client";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CornerUpLeft, ScanLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Accordion, Button, buttonVariants } from "@heroui/react";
import { api } from "@/lib/http/platform-client";
import { resumeFontOptions } from "@/features/editor/config/appearance";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { DataGrid, type GridColumn } from "@/components/ui/table/data-grid";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import {
  Heading,
  AdminAlert,
  AdminDialog,
  ListTools,
  Panel,
  QueryState,
  useAdminAction,
  Badge,
  date,
  short,
} from "./shared";
import { AdminTextArea } from "./controls";
import { ResumePaper } from "../resume/resume-paper";
import type { CommunityDraft, StoredCommunityDraft } from "@/types/business/templates/community";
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

/** 展示当前预览版本的纸型、配色和图片设置，缺少可选素材时显示实际状态。 */
function ReviewAppearance({ appearance }: Pick<StoredCommunityDraft, "appearance">) {
  const font = resumeFontOptions.find(({ id }) => id === appearance.font);
  return (
    <section className="adm-review-meta-group" aria-label="纸面设置">
      <h3>纸面设置</h3>
      <dl>
        <div><dt>正文</dt><dd>{font?.label ?? "默认字体"} · {appearance.fontSize} px</dd></div>
        <div>
          <dt>主题色</dt>
          <dd className="adm-review-color">
            <span aria-hidden="true" style={{ backgroundColor: appearance.color }} />
            <code>{appearance.color}</code>
          </dd>
        </div>
        <div><dt>证件照</dt><dd>{appearance.photo ? "已设置" : "未设置"}</dd></div>
        <div><dt>纸面背景图</dt><dd>{appearance.paperBackground ? "已设置" : "未设置"}</dd></div>
        <div><dt>纸面装饰图</dt><dd>{appearance.paperDecorations?.length ?? 0} 张</dd></div>
      </dl>
    </section>
  );
}

/** 同一纸面支持适宽浏览和原尺寸检查，放大时可用键盘滚动。 */
function ReviewPaper({ draft, label, actualSize }: {
  draft: StoredCommunityDraft;
  label: string;
  actualSize: boolean;
}) {
  return (
    <div className="adm-review-paper" data-actual-size={actualSize ? "" : undefined}
      tabIndex={0} aria-label={label} role="region">
      <ResumePaper markdown={draft.markdown} appearance={draft.appearance} compact />
    </div>
  );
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
  const [reviewView, setReviewView] = useState<"draft" | "compare" | "cover" | "source">("draft");
  const [actualSize, setActualSize] = useState(false);
  const [decision, setDecision] = useState<{ kind: "approve" | "return"; revision: number } | null>(null);
  const reviewInFlight = useRef(false);
  const reviewHeading = useRef<HTMLElement>(null);
  const queueHeading = useRef<HTMLDivElement>(null);
  const shouldRestoreQueueFocus = useRef(false);
  // 列表和审稿视图在同一入口切换，返回时保留列表筛选与页码。
  useEffect(() => {
    if (reviewId) {
      shouldRestoreQueueFocus.current = true;
      reviewHeading.current?.focus();
    } else if (shouldRestoreQueueFocus.current) {
      shouldRestoreQueueFocus.current = false;
      queueHeading.current?.focus();
    }
  }, [reviewId]);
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
        draft: StoredCommunityDraft;
        published?: StoredCommunityDraft;
        publishedRevision?: number;
        reviewReason?: string;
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
  const review = detail.error ? undefined : detail.data;
  const pendingReview = review?.status === "pending";
  const reviewChanged = Boolean(decision && decision.revision !== review?.revision);
  /** 提交正在查看的修订，网络失败时保留决定与意见以便重试。 */
  async function submitReview() {
    if (!reviewId || !review || !pendingReview || !decision || reviewChanged || reviewInFlight.current) return;
    const approve = decision?.kind === "approve";
    if (!approve && reason.trim().length < 3) return;
    reviewInFlight.current = true;
    try {
      await perform(() => api("admin/community/" + reviewId + "/review", "POST", {
        revision: decision.revision,
        approve,
        reason: approve ? "" : reason.trim(),
      }));
    } finally {
      reviewInFlight.current = false;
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
                    // 每次从当前稿的纸面开始，意见和错误与打开的稿件绑定。
                    action.clearError();
                    setReviewView("draft");
                    setActualSize(false);
                    setDecision(null);
                    setReason("");
                    setReviewId(r.id);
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
  // 审稿占用正文页面，保留后台导航并把决议放在纸面旁。
  if (reviewId) {
    const author = list.data?.rows.find((row) => row.id === reviewId);
    return (
      <section className="adm-review-workspace" ref={reviewHeading} tabIndex={-1} aria-label={review?.draft.name || "投稿审核"}>
        <Heading
          title={review?.draft.name || "投稿审核"}
          description="社区模板投稿审核"
          action={
            <div className="adm-inline-actions">
              <Button size="sm" variant="outline" isDisabled={action.busy} onPress={() => {
                action.clearError();
                setReviewId(null);
              }}>
                <ArrowLeft size={16} /> 返回投稿列表
              </Button>
              {pendingReview && (
                <Button className="adm-review-jump" size="sm" variant="ghost" onPress={() => {
                  // 让窄屏审核员用键盘跳到决议，并保持浏览器历史不变。
                  const target = document.getElementById("community-review-decision");
                  target?.focus({ preventScroll: true });
                  target?.scrollIntoView({ block: "start" });
                }}>
                  审核决议 <ArrowRight size={14} />
                </Button>
              )}
            </div>
          }
        />
        {review && (
          <div className="adm-review-byline">
            <Badge value={review.status} label={pendingReview ? "待审核" : review.status === "returned" ? "已退回" : "草稿"} />
            <span>第 {review.revision} 稿</span>
            {author && <span>{String(author.nickname || short(String(author.author)))}</span>}
            {author?.updatedAt ? <time dateTime={String(author.updatedAt)}>更新于 {date(String(author.updatedAt))}</time> : null}
          </div>
        )}
        <QueryState pending={detail.isPending} error={detail.error} retry={detail.refetch} />
        {review && (
          <div className="adm-review-layout">
            <section className="adm-review-reader" aria-label="审核材料">
              <div className="adm-review-toolbar">
                <StudioSegments
                  label="审核材料视图"
                  value={reviewView}
                  onChange={setReviewView}
                  options={[
                    { id: "draft", label: "当前纸面" },
                    ...(review.published ? [{ id: "compare" as const, label: "对照版本" }] : []),
                    { id: "cover", label: "模板封面" },
                    { id: "source", label: "查看源码" },
                  ]}
                />
                {(reviewView === "draft" || reviewView === "compare") && (
                  <Button size="sm" variant="outline" aria-pressed={actualSize}
                    onPress={() => setActualSize(!actualSize)}>
                    <ScanLine size={15} /> 原尺寸
                  </Button>
                )}
              </div>
              <div className="adm-review-stage">
                {reviewView === "source" ? (
                  <div className="adm-review-comparison">
                    <section><h3>当前稿件</h3><pre tabIndex={0}>{review.draft.markdown}</pre></section>
                    {review.published && <section><h3>已发布版本</h3><pre tabIndex={0}>{review.published.markdown}</pre></section>}
                  </div>
                ) : reviewView === "cover" ? (
                  <div className="adm-review-cover">
                    {review.draft.coverImage ? (
                      <img src={`data:image/jpeg;base64,${review.draft.coverImage}`}
                        alt="投稿封面，模板中心展示的首页" />
                    ) : <p>当前稿件未附封面。</p>}
                  </div>
                ) : reviewView === "compare" && review.published ? (
                  <div className="adm-review-comparison">
                    <section>
                      <h3>当前稿件 · 第 {review.revision} 稿</h3>
                      <ReviewPaper draft={review.draft} label="当前稿纸面" actualSize={actualSize} />
                    </section>
                    <section>
                      <h3>已发布版本{review.publishedRevision ? ` · 第 ${review.publishedRevision} 稿` : ""}</h3>
                      <ReviewPaper draft={review.published} label="已发布版纸面" actualSize={actualSize} />
                    </section>
                  </div>
                ) : (
                  <ReviewPaper draft={review.draft} label="当前稿纸面" actualSize={actualSize} />
                )}
              </div>
            </section>
            <aside className="adm-review-meta" aria-label="投稿信息与审核决议">
              {pendingReview && (
                <section className="adm-review-decision" id="community-review-decision" tabIndex={-1} aria-labelledby="community-review-decision-title">
                  <h2 id="community-review-decision-title">审核决议</h2>
                  {action.error && <AdminAlert>{action.error}</AdminAlert>}
                  {reviewChanged && <AdminAlert>稿件已更新，请重新核对本次修订。</AdminAlert>}
                  {decision?.kind === "return" && (
                    <AdminTextArea
                      label="退回原因"
                      note={`将发给作者 · 第 ${review.revision} 稿`}
                      placeholder="例如：项目经历的表格超出右边距，请缩短交付说明。"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      readOnly={action.busy}
                      maxLength={2000}
                      rows={3}
                      autoFocus
                    />
                  )}
                  {decision?.kind === "approve" && (
                    <p role="status">第 {review.revision} 稿将在模板中心上架{review.active ? "，并替换当前在架版本" : ""}。</p>
                  )}
                  <div className="adm-review-actions">
                    {decision ? (
                      <>
                        <Button size="sm" variant="ghost" isDisabled={action.busy} onPress={() => { action.clearError(); setDecision(null); }}>
                          取消
                        </Button>
                        <Button
                          size="sm"
                          variant={decision.kind === "return" ? "danger" : "primary"}
                          isPending={action.busy}
                          isDisabled={reviewChanged || (decision.kind === "return" && reason.trim().length < 3)}
                          onPress={() => void submitReview()}
                        >
                          {decision.kind === "return" ? "确认退回" : "确认通过并上架"}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" variant="outline" onPress={() => setDecision({ kind: "return", revision: review.revision })}><CornerUpLeft size={15} /> 退回修改</Button>
                        <Button size="sm" onPress={() => setDecision({ kind: "approve", revision: review.revision })}><Check size={16} /> 通过并上架</Button>
                      </>
                    )}
                  </div>
                </section>
              )}
              <section aria-label="稿件概况">
                <Panel title="投稿信息">
                {review.draft.description && <p className="mb-3 text-sm text-muted">{review.draft.description}</p>}
                <dl>
                  {review.draft.role && <div><dt>适用岗位</dt><dd>{review.draft.role}</dd></div>}
                  <div><dt>分类</dt><dd>{review.draft.category}</dd></div>
                  <div><dt>定价</dt><dd>{review.draft.price ? `${review.draft.price} 积分` : "免费"}</dd></div>
                  <div><dt>纸型</dt><dd>{getPaperSize(review.draft.appearance.paperSize).label}</dd></div>
                  <div>
                    <dt>上架状态</dt>
                    <dd>{review.active ? "在架" : "未上架"}{review.active && review.publishedRevision ? ` · 第 ${review.publishedRevision} 稿` : ""}</dd>
                  </div>
                </dl>
                </Panel>
              </section>
              {review.reviewReason && (
                <Panel title="审核意见">
                  <p className="whitespace-pre-wrap text-sm text-muted">{review.reviewReason}</p>
                </Panel>
              )}
              <Accordion className="adm-config-advanced">
                <Accordion.Item id="paper-settings">
                  <Accordion.Heading>
                    <Accordion.Trigger>
                      当前稿的纸面设置
                      <Accordion.Indicator />
                    </Accordion.Trigger>
                  </Accordion.Heading>
                  <Accordion.Panel>
                    <Accordion.Body>
                      <ReviewAppearance appearance={review.draft.appearance} />
                      <dl className="adm-review-reference">
                        <dt>稿件 ID</dt>
                        <dd><code>{review.id}</code></dd>
                      </dl>
                    </Accordion.Body>
                  </Accordion.Panel>
                </Accordion.Item>
              </Accordion>
            </aside>
          </div>
        )}
      </section>
    );
  }

  return (
    <>
      <div className="adm-review-queue-focus" ref={queueHeading} tabIndex={-1}>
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
      </div>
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
