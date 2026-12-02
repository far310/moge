"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import {
  Plus,
  ArrowUpRight,
  ShieldCheck,
  ArrowLeft,
  LayoutTemplate,
  Clock3,
  Coins,
  FileText,
  ClipboardCheck,
  Sparkles,
} from "lucide-react";
import type { AuthorTemplate } from "@/types/business/templates/community";
import { submissionStatus } from "@/features/templates/community/community";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { WalletControl } from "@/components/business/account/wallet/wallet";
import { DataGrid } from "@/components/ui/table/data-grid";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import type { CloudRow } from "@/components/business/workspace/dashboard";
/** 管理独立模板草稿、审核状态与作者收益。 */
export function MyTemplates() {
  const session = useSession(),
    u = session.data?.user;
  const list = useQuery({
    queryKey: ["private-author-templates", u?.id],
    queryFn: () => api<AuthorTemplate[]>("community/mine"),
    enabled: !!u,
    retry: false,
    staleTime: 0,
  });
  // 汇总从当前作者目录计算，加载失败时保留占位，避免将未知显示为零。
  const summary = list.data?.reduce(
    (total, row) => ({
      published:
        total.published + Number(Boolean(row.publishedVersion && row.active)),
      pending: total.pending + Number(row.status === "pending"),
      earned: total.earned + row.earned,
    }),
    { published: 0, pending: 0, earned: 0 },
  );

  return (
    <>
      <div className="page-content community-page">
        <div className="page-heading">
          <div>
            <h1>我的模板</h1>
            <p>整理原创版式，跟进审核进度与模板收益。</p>
          </div>
        </div>
        <section
          className="workspace-cover author-hero"
          aria-labelledby="author-publish-title"
        >
          <div className="author-hero-copy">
            <h2 id="author-publish-title">发布你的原创版式</h2>
            <p>用示例经历展示版式，审核通过后即可在模板中心公开。</p>
            {!session.isPending &&
              (u ? (
                !u.submissionPaused && (
                  // 从原创模板列表直接进入生成，也保留手动创作入口。
                  <div className="flex flex-wrap gap-2">
                    <Link className="workspace-action-link" href="/my-templates/new?generate=ai">
                      <Sparkles size={16} aria-hidden="true" /> AI 生成模板
                    </Link>
                    <Link className="workspace-action-link" href="/my-templates/new">
                      <Plus size={16} aria-hidden="true" /> 发布模板
                    </Link>
                  </div>
                )
              ) : (
                <WalletControl />
              ))}
          </div>
        </section>
        <ol className="author-process" aria-label="原创发布流程">
          <li>
            <FileText size={17} />
            <span>
              <strong>准备草稿</strong>
              <small>从简历或基础主题开始</small>
            </span>
          </li>
          <li>
            <ClipboardCheck size={17} />
            <span>
              <strong>预览并提交审核</strong>
              <small>清理隐私，确认原创</small>
            </span>
          </li>
          <li>
            <LayoutTemplate size={17} />
            <span>
              <strong>通过后公开</strong>
              <small>跟进使用与积分收益</small>
            </span>
          </li>
        </ol>
        {session.isPending && (
          <div className="workspace-panel workspace-state" role="status">
            正在读取账号…
          </div>
        )}
        {u && (
          <>
            <section className="author-overview" aria-label="作品概览">
              <div className="workspace-panel author-metric">
                <span className="workspace-icon">
                  <LayoutTemplate size={19} />
                </span>
                <div>
                  <h2>已发布</h2>
                  <strong>
                    {summary?.published ?? "—"} <small>在架</small>
                  </strong>
                </div>
              </div>
              <div className="workspace-panel author-metric">
                <span className="workspace-icon">
                  <Clock3 size={19} />
                </span>
                <div>
                  <h2>等待审核</h2>
                  <strong>
                    {summary?.pending ?? "—"} <small>份稿件</small>
                  </strong>
                </div>
              </div>
              <div className="workspace-cover author-metric author-metric-earnings">
                <span className="workspace-icon">
                  <Coins size={19} />
                </span>
                <div>
                  <h2>累计收益</h2>
                  <strong>
                    {summary?.earned.toLocaleString("zh-CN") ?? "—"}{" "}
                    <small>积分</small>
                  </strong>
                </div>
                <Link
                  href="/account/credits"
                  className="author-tinted-link"
                  aria-label="查看积分明细"
                >
                  <ArrowUpRight size={17} />
                </Link>
              </div>
            </section>
            {u.submissionPaused && (
              <div className="community-notice" role="alert">
                投稿权限已暂停。{u.restrictionReason}
              </div>
            )}
            <section className="workspace-panel author-list">
              <h2 className="workspace-section-title">原创稿件</h2>
              <DataGrid
                label="我的原创模板"
                responsiveRecords
                searchable
                searchPlaceholder="搜索模板名称…"
                rows={list.data || []}
                pending={list.isPending}
                error={list.error}
                onRefresh={() => list.refetch()}
                emptyTitle="还没有原创稿件"
                emptyDescription="可以用自己的简历创建独立草稿，也可以从公共基础主题开始。"
                columns={[
                  {
                    id: "name",
                    title: "作品",
                    rowHeader: true,
                    searchValue: (r) => r.draft.name,
                    render: (r) => (
                      <Link
                        className="author-row-name"
                        href={"/my-templates/" + r.id}
                      >
                        <strong>{r.draft.name}</strong>
                        <small>
                          {r.draft.category} ·{" "}
                          {r.draft.price ? r.draft.price + "积分" : "免费"}
                        </small>
                      </Link>
                    ),
                  },
                  {
                    id: "status",
                    title: "状态",
                    render: (r) => (
                      <>
                        <span className={"community-state is-" + r.status}>
                          {submissionStatus(r)}
                        </span>
                        {r.publishedVersion && (
                          <small>
                            {r.active ? "已发布版本在架" : "已发布版本下架"}
                          </small>
                        )}
                        {r.reviewReason && <small>{r.reviewReason}</small>}
                      </>
                    ),
                  },
                  {
                    id: "uses",
                    title: "有效使用",
                    render: (r) => r.uses + " 个账号",
                  },
                  {
                    id: "earned",
                    title: "累计收益",
                    render: (r) => (
                      <>
                        {r.earned} 积分<small>其中平台补贴 {r.subsidies}</small>
                      </>
                    ),
                  },
                  {
                    id: "action",
                    title: "管理",
                    render: (r) => (
                      <Link href={"/my-templates/" + r.id}>
                        编辑 / 查看 <ArrowUpRight size={14} />
                      </Link>
                    ),
                  },
                ]}
              />
              <p className="community-footnote">
                每个账号首次成功使用模板时计入有效使用。用户支付的积分归作者，VIP
                使用时由平台补贴。
              </p>
            </section>
          </>
        )}
      </div>
    </>
  );
}
/** 根据基础主题或本人云端简历，创建可独立审核的原创草稿。 */
export function NewSubmission({ sourceId }: { sourceId?: string }) {
  const session = useSession(),
    u = session.data?.user,
    router = useRouter(),
    client = useQueryClient();
  const [source, setSource] = useState(sourceId || "blank"),
    [busy, setBusy] = useState(false),
    [createdId, setCreatedId] = useState<string>(),
    [createError, setCreateError] = useState("");
  const docs = useQuery({
    queryKey: ["private-cloud", u?.id],
    queryFn: () => api<CloudRow[]>("resumes"),
    enabled: !!u,
    retry: false,
    staleTime: 0,
  });
  const active = useRef(false);
  const choices = [
    { id: "blank", label: "从公共基础主题开始" },
    ...(docs.data ?? [])
      .filter((document) => document.sourceKind !== "community")
      .map((document) => ({ id: document.id, label: document.resume.title })),
  ];
  const validSource = choices.some((option) => option.id === source);

  /** 为选定的来源创建独立稿件，并防止连续点击重复提交。 */
  async function createDraft() {
    if (!u || u.submissionPaused || !validSource || active.current) return;
    active.current = true;
    setBusy(true);
    setCreateError("");
    try {
      const draft = await api<{ id: string }>(
        "community/submissions",
        "POST",
        source === "blank" ? {} : { sourceId: source },
      );
      setCreatedId(draft.id);
      void client.invalidateQueries({
        queryKey: ["private-author-templates", u.id],
      });
      router.replace("/my-templates/" + draft.id);
    } catch (e) {
      active.current = false;
      setCreateError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="page-content community-page">
      <Link
        href="/my-templates"
        className="workspace-inline-link community-back"
      >
        <ArrowLeft size={15} /> 我的模板
      </Link>
      <div className="page-heading">
        <div>
          <h1>发布原创模板</h1>
          <p>先创建独立草稿，整理好示例内容后再提交审核。</p>
        </div>
      </div>
      <div className="author-create-grid">
        <section
          className="workspace-panel form-stack"
          aria-labelledby="draft-source-heading"
        >
          <span className="workspace-icon">
            <FileText size={20} />
          </span>
          <h2 id="draft-source-heading" className="workspace-section-title">
            选择创作起点
          </h2>
          {session.isPending ? (
            <p role="status">正在读取账号…</p>
          ) : !u ? (
            <>
              <p>请先签名登录，再创建原创稿件。</p>
              <WalletControl />
            </>
          ) : (
            <>
              <StudioSelect
                label="模板来源"
                showLabel
                value={validSource ? source : ""}
                onChange={setSource}
                options={choices}
                disabled={busy || !!createdId}
              />
              {docs.isPending && <p role="status">正在读取云端简历…</p>}
              {docs.error && (
                <div className="community-notice" role="alert">
                  <p>暂时无法读取云端简历。</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() => void docs.refetch()}
                  >
                    重试
                  </Button>
                </div>
              )}
              {docs.isSuccess && !validSource && (
                <p role="alert">该简历无法作为来源，请重新选择。</p>
              )}
              {u.submissionPaused && (
                <p role="alert">投稿权限已暂停。{u.restrictionReason}</p>
              )}
              {createError && <p role="alert">{createError}</p>}
              {/* 已取得稿件 ID 后保留直达入口，慢速导航期间不会重复创建。 */}
              {createdId ? (
                <Link
                  className="workspace-action-link"
                  href={"/my-templates/" + createdId}
                >
                  继续编辑草稿 <ArrowUpRight size={16} />
                </Link>
              ) : (
                <Button
                  isPending={busy}
                  isDisabled={!validSource || u.submissionPaused}
                  onPress={createDraft}
                >
                  创建独立投稿草稿 <ArrowUpRight size={16} />
                </Button>
              )}
            </>
          )}
        </section>
        <aside className="workspace-panel community-privacy">
          <span className="workspace-icon">
            <ShieldCheck size={20} />
          </span>
          <h2 className="workspace-section-title">公开前准备</h2>
          <p>
            从简历创建草稿会复制原文字与图片。提交前请在草稿中移除姓名、联系方式、照片和私人链接。
          </p>
          <p>
            模板须为原创。公共基础主题可作为起点，请确认你拥有示例内容和素材的公开授权。
          </p>
        </aside>
      </div>
    </div>
  );
}
