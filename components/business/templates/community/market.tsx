"use client";
import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button, TextField, TextArea, Label } from "@heroui/react";
import {
  LayoutTemplate,
  ArrowUpRight,
  Download,
  Flag,
  FileText,
} from "lucide-react";
import Link from "next/link";
import { cn } from "cn";
import { TemplateCard } from "../template-card";
import { TemplatePreviewDialog } from "../template-preview-dialog";
import { Dialog } from "@/components/ui/overlay/dialog";
import { LibrarySearch } from "@/components/ui/forms/library-search";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { WalletControl } from "@/components/business/account/wallet/wallet";
import { WalletAvatar } from "@/components/common/identity/wallet-avatar";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import type {
  CommunityCard,
  CommunityDraft,
} from "@/types/business/templates/community";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { downloadFile } from "@/lib/browser/download-file";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { getPaperPages } from "@/features/resume/rendering/paper-layout";
import { quarterTurnFrame } from "@/features/resume/rendering/image-transform";
import type { PaperPage } from "@/features/resume/rendering/pagination";
import { EditorPaperPages } from "@/components/business/editor/shared/editor-paper-pages";

/** 在架版本优先显示已审核的第一页封面，历史作品沿用已有纸面预览。 */
function CommunityThumbnail({ template }: { template: CommunityCard }) {
  const [failedCover, setFailedCover] = useState<string>();
  const paper = getPaperSize(template.paperSize);
  if (!template.cover || template.cover === failedCover) {
    return (
      <CommunityPreview
        id={template.id}
        version={template.active ? template.versionId : template.acquiredVersion || template.versionId}
        paperSize={template.paperSize}
      />
    );
  }
  return (
    <div className="template-stage" style={{ aspectRatio: `${paper.width} / ${paper.height}` }}>
      <img
        className="template-cover"
        src={template.cover}
        alt=""
        loading="lazy"
        onError={() => setFailedCover(template.cover)}
      />
    </div>
  );
}
/** 用审核纸面的静态 HTML 测量，沿用封面生成时的分页与背景图层。 */
function CommunityPaperPages({ html, paper }: { html: string; paper: ReturnType<typeof getPaperSize> }) {
  const sourceId = useId();
  const host = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<PaperPage[]>([]);
  useLayoutEffect(() => {
    const source = host.current?.querySelector<HTMLElement>(":scope > .resume-paper");
    if (!source) return;
    source.id = sourceId;
    let disposed = false;

    /** 图片与字体就绪后按原始纸张宽度复测，侧转图片同步恢复自然比例。 */
    function measure() {
      if (disposed || !source) return;
      for (const image of source.querySelectorAll<HTMLImageElement>(".resume-image-quarter-turn > img")) {
        const figure = image.closest<HTMLElement>(".resume-captioned-image");
        const frame = quarterTurnFrame(image.naturalWidth, image.naturalHeight, Number(image.getAttribute("width")) || null);
        figure?.style.setProperty("width", frame.width + "px");
        figure?.style.setProperty("--image-source-ratio", String(frame.sourceRatio));
      }
      setPages(getPaperPages(source));
    }

    const observer = new ResizeObserver(measure);
    observer.observe(source);
    source.addEventListener("load", measure, true);
    document.fonts.addEventListener("loadingdone", measure);
    void document.fonts.ready.then(measure);
    measure();
    return () => {
      disposed = true;
      observer.disconnect();
      source.removeEventListener("load", measure, true);
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [html, sourceId]);

  return (
    <>
      <div ref={host} className="community-paper-measure" aria-hidden="true" inert dangerouslySetInnerHTML={{ __html: html }} />
      <EditorPaperPages paper={paper} pages={pages} sourceId={sourceId} printing={false} designHandles={false} accessible />
    </>
  );
}

/** 按原纸型显示经过过滤的公开正文，加载失败时可重新读取同一版本。 */
function CommunityPreview({
  id,
  version,
  large = false,
  paperSize,
}: {
  id: string;
  version?: string;
  large?: boolean;
  paperSize?: CommunityCard["paperSize"];
}) {
  // 完整纸面与目录旧版缩略图使用独立的结果缓存。
  const endpoint = large ? "paper" : "preview";
  const preview = useQuery({
    queryKey: ["community-preview", endpoint, id, version],
    queryFn: () =>
      api<{ html: string; paperSize?: CommunityCard["paperSize"] }>(
        "community/" + id + "/" + endpoint + (version ? "?version=" + version : ""),
      ),
    retry: false,
  });
  const paper = getPaperSize(preview.data?.paperSize ?? paperSize);
  return (
    <div
      style={{
        "--community-paper-width": paper.width + "px",
        "--community-paper-ratio": `${paper.width} / ${paper.height}`,
      } as CSSProperties}
      className={cn("community-preview", { "is-large": large })}
      inert={!large}
      aria-label="模板渲染预览"
    >
      {preview.error ? (
        <div className="community-preview-error" role="status">
          <p>预览暂不可用</p>
          {large && <Button size="sm" variant="outline" onPress={() => void preview.refetch()}>重试</Button>}
        </div>
      ) : !preview.data ? (
        <div className="community-skeleton" />
      ) : large ? (
        <div className="community-preview-content">
          <CommunityPaperPages html={preview.data.html} paper={paper} />
        </div>
      ) : (
        <div
          className="community-preview-content"
          dangerouslySetInnerHTML={{ __html: preview.data.html }}
        />
      )}
    </div>
  );
}
/** 有发布封面时按原版查看首页，正文阅读模式和兜底按同一修订请求。 */
function CommunityPreviewReader({ template, version }: { template: CommunityCard; version: string }) {
  const cover = version === template.versionId ? template.cover : undefined;
  const [mode, setMode] = useState<"cover" | "text">("cover");
  const [failedCover, setFailedCover] = useState(false);
  const showCover = Boolean(cover) && !failedCover;
  return (
    <div className="template-preview-reader">
      <div className="template-preview-toolbar">
        {showCover ? (
          <StudioSegments
            label="模板预览视图"
            value={mode}
            onChange={setMode}
            options={[{ id: "cover", label: "纸面首页" }, { id: "text", label: "阅读正文" }]}
          />
        ) : <><FileText size={16} /> 公开正文预览</>}
      </div>
      <div className="template-detail-preview" tabIndex={0} role="region" aria-label="模板预览内容">
        {showCover && mode === "cover" ? (
          <img className="community-detail-cover" src={cover} alt={template.name + "的纸面首页"}
            style={{ maxWidth: getPaperSize(template.paperSize).width, aspectRatio: `${getPaperSize(template.paperSize).width} / ${getPaperSize(template.paperSize).height}` }}
            onError={() => setFailedCover(true)} />
        ) : <CommunityPreview id={template.id} version={version} paperSize={version === template.versionId ? template.paperSize : undefined} large />}
      </div>
    </div>
  );
}
/** 展示公开社区目录、版本预览与原有的积分获取流程。 */
export function CommunityMarket() {
  const session = useSession(),
    u = session.data?.user,
    client = useQueryClient(),
    notice = useNotice(),
    router = useRouter();
  const [sort, setSort] = useState("week"),
    [filter, setFilter] = useState("all"),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<CommunityCard | null>(null),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(""),
    [report, setReport] = useState(false),
    [reportReason, setReportReason] = useState("");
  const key = useRef(crypto.randomUUID()),
    requestActive = useRef(false);
  const params = new URLSearchParams({
    sort,
    filter,
    q: search,
    page: String(page),
  });
  const list = useQuery({
    queryKey: ["private-community-market", u?.id, params.toString()],
    queryFn: () =>
      api<{ rows: CommunityCard[]; total: number; size: number }>(
        "community?" + params,
      ),
    retry: false,
    staleTime: 0,
  });
  const canRead = selected && (selected.unlocked || selected.own);
  const versions = useQuery({
    queryKey: ["private-community-versions", u?.id, selected?.id],
    queryFn: () =>
      api<{ id: string; revision: number }[]>(
        "community/" + selected!.id + "/versions",
      ),
    enabled: !!u && !!canRead,
    retry: false,
  });
  const source = useQuery({
    queryKey: ["private-community-source", u?.id, selected?.id, version],
    queryFn: () =>
      api<CommunityDraft>(
        "community/" + selected!.id + "/source?version=" + version,
      ),
    enabled: !!u && !!canRead && !!version,
    retry: false,
  });
  /** 用当前版本和幂等标识新建简历，结算以服务端结果为准。 */
  async function acquire() {
    if (!selected || !u || requestActive.current) return;
    requestActive.current = true;
    setBusy(true);
    try {
      const price =
        version === selected.versionId ? selected.price : source.data?.price;
      if (price === undefined) throw Error("请等待所选版本载入后再获取");
      const r = await api<{ id: string }>(
        "community/" + selected.id + "/acquire",
        "POST",
        {
          versionId: version || selected.versionId,
          price,
          requestId: key.current,
        },
      );
      await session.refetch();
      await client.invalidateQueries({ queryKey: ["private-cloud"] });
      router.push("/editor/" + r.id);
    } catch (e) {
      notice((e as Error).message);
      await list.refetch();
    } finally {
      requestActive.current = false;
      setBusy(false);
    }
  }
  const effectivePrice =
    version === selected?.versionId ? selected.price : source.data?.price;
  const cost =
    selected?.unlocked || selected?.own || u?.vip ? 0 : (effectivePrice ?? 0);
  return (
    <div className="community-market">
      {/* 社区沿用平台目录的轻量工具栏，获取条件仍可直接点选。 */}
      <div className="template-platform-toolbar template-community-toolbar">
        <div className="template-platform-summary">
          <h2 className="workspace-section-title">社区作品</h2>
          {list.data && <span role="status">{list.data.total} 款</span>}
        </div>
        <div
          className="template-community-controls"
          role="group"
          aria-label="社区模板筛选"
        >
          <div className="template-platform-controls">
            <LibrarySearch
              label="搜索社区模板"
              placeholder="搜索模板名称"
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
            />
            <StudioSelect
              label="社区模板排序"
              value={sort}
              onChange={(value) => {
                setSort(value);
                setPage(1);
              }}
              options={[
                { id: "week", label: "近 7 天热门" },
                { id: "total", label: "累计使用" },
                { id: "latest", label: "最新上架" },
              ]}
            />
          </div>
          <StudioSegments
            className="template-community-access"
            label="获取条件"
            value={filter}
            onChange={(value) => {
              setFilter(value);
              setPage(1);
            }}
            options={[
              { id: "all", label: "全部" },
              { id: "free", label: "免费" },
              { id: "paid", label: "积分作品" },
              { id: "unlocked", label: "已解锁" },
            ]}
          />
        </div>
      </div>
      {list.error ? (
        <section className="workspace-panel workspace-state" role="alert">
          <p>{list.error.message}</p>
          <Button variant="outline" onPress={() => void list.refetch()}>
            重试
          </Button>
        </section>
      ) : list.isPending ? (
        <div
          className="community-grid"
          role="status"
          aria-label="正在加载社区模板"
        >
          {[1, 2, 3].map((n) => (
            <div key={n} className="community-skeleton" />
          ))}
        </div>
      ) : !list.data?.rows.length ? (
        <section className="workspace-panel workspace-state">
          <span className="workspace-icon">
            <LayoutTemplate size={20} />
          </span>
          <h2>
            {search.trim() || (filter !== "all" && filter !== "unlocked")
              ? "没有匹配的社区模板"
              : filter === "unlocked"
                ? "还没有已解锁的社区模板"
                : "暂无社区模板"}
          </h2>
          <p>
            {search.trim() || filter !== "all"
              ? "可以调整筛选条件，查看其他社区作品。"
              : "可以先浏览平台精选，或创建自己的原创模板。"}
          </p>
          {search.trim() || filter !== "all" ? (
            <Button
              variant="outline"
              onPress={() => {
                setSearch("");
                setFilter("all");
                setPage(1);
              }}
            >
              清除筛选
            </Button>
          ) : (
            <Link className="workspace-inline-link" href="/my-templates">
              进入我的模板 <ArrowUpRight size={14} />
            </Link>
          )}
        </section>
      ) : (
        <div className="community-grid">
          {list.data.rows.map((t) => (
            <TemplateCard
              id={t.id}
              key={t.id}
              title={t.name}
              badge={
                t.unlocked
                  ? "已解锁"
                  : t.price === 0
                    ? "免费"
                    : t.price + " 积分"
              }
              details={
                <>
                  <span className="template-card-author">
                    <WalletAvatar seed={t.author.avatar} size={20} />{" "}
                    {t.author.nickname}
                  </span>
                  <span>{sort === "week" ? t.weekUses : t.uses} 次使用</span>
                </>
              }
              onOpen={() => {
                setSelected(t);
                setVersion(
                  t.active ? t.versionId : t.acquiredVersion || t.versionId,
                );
                key.current = crypto.randomUUID();
              }}
            >
              <CommunityThumbnail template={t} />
            </TemplateCard>
          ))}
        </div>
      )}
      {list.data && list.data.total > list.data.size && (
        <div className="community-pagination">
          <Button
            variant="outline"
            isDisabled={page <= 1}
            onPress={() => setPage(page - 1)}
          >
            上一页
          </Button>
          <span>
            第 {page} 页 · 共 {list.data?.total} 个作品
          </span>
          <Button
            variant="outline"
            isDisabled={page * list.data.size >= list.data.total}
            onPress={() => setPage(page + 1)}
          >
            下一页
          </Button>
        </div>
      )}
      <TemplatePreviewDialog
        open={!!selected}
        dismissible={!busy}
        onClose={() => !busy && setSelected(null)}
        title={selected?.name || "模板预览"}
        description={selected?.description}
        actions={
          selected &&
          (!u ? (
            <>
              <span className="template-footer-note">连接钱包后可使用模板</span>
              <WalletControl />
            </>
          ) : (
            <>
              <span className="template-footer-note">
                当前余额 {u.credits} 积分 · 创建失败不扣分
              </span>
              <Button
                isPending={busy}
                isDisabled={
                  u.acquisitionPaused ||
                  cost > u.credits ||
                  (version !== selected.versionId && !source.data)
                }
                onPress={acquire}
              >
                确认并创建云端简历 <ArrowUpRight size={16} />
              </Button>
            </>
          ))
        }
      >
        {selected && (
          <div className="template-preview-layout">
            <CommunityPreviewReader key={selected.id + ":" + version} template={selected} version={version || selected.versionId} />
            <aside
              className="template-preview-info"
              aria-label="作者与获取条件"
            >
              <div className="community-identity">
                <WalletAvatar seed={selected.author.avatar} />
                <div>
                  <strong>{selected.author.nickname}</strong>
                  <p>{selected.uses} 个账号首次有效使用</p>
                </div>
              </div>
              <div className="community-cost">
                <strong>
                  {selected.unlocked
                    ? "已解锁"
                    : selected.price
                      ? selected.price + " 积分"
                      : "免费模板"}
                </strong>
                {u && (
                  <p>
                    {selected.unlocked
                      ? "可重复使用"
                      : selected.own
                        ? "作者自用"
                        : u.vip
                          ? "永久 VIP · 平台补贴作者"
                          : `本次获取需 ${cost} 积分`}
                  </p>
                )}
              </div>
              {canRead && !!versions.data?.length && (
                <StudioSelect
                  label="模板版本"
                  value={version}
                  onChange={(v) => {
                    setVersion(v);
                    key.current = crypto.randomUUID();
                  }}
                  options={versions.data.map((v) => ({
                    id: v.id,
                    label:
                      "第 " +
                      v.revision +
                      " 版" +
                      (v.id === selected.acquiredVersion
                        ? " · 已取得"
                        : " · 最新"),
                  }))}
                />
              )}
              {u?.acquisitionPaused && (
                <p role="alert">账号获取模板已暂停，已有简历仍可编辑。</p>
              )}
              {u && cost > u.credits && (
                <p>积分不足，可以发布作品获取收益或开通 VIP。</p>
              )}
              {canRead && (
                <Button
                  variant="outline"
                  isDisabled={!source.data}
                  onPress={() =>
                    source.data &&
                    downloadFile(
                      source.data.markdown,
                      source.data.name + ".md",
                      "text/markdown",
                    )
                  }
                >
                  <Download size={15} />
                  下载 Markdown 源码
                </Button>
              )}
              {canRead && (
                <Button
                  variant="ghost"
                  isDisabled={!source.data}
                  onPress={() =>
                    source.data &&
                    downloadFile(
                      JSON.stringify(source.data, null, 2),
                      source.data.name + ".template.json",
                      "application/json",
                    )
                  }
                >
                  下载完整模板源文件
                </Button>
              )}
              {u && (
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    setReport(true);
                    setReportReason("");
                  }}
                >
                  <Flag size={14} />
                  反馈此模板
                </Button>
              )}
              <small>
                积分永久有效，仅用于站内模板，不可提现。一次获取，重复使用不扣分。
              </small>
            </aside>
          </div>
        )}
      </TemplatePreviewDialog>
      <Dialog open={report} onClose={() => setReport(false)} title="反馈模板">
        <form
          className="form-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selected) return;
            setBusy(true);
            try {
              await api("community/" + selected.id + "/report", "POST", {
                reason: reportReason,
              });
              setReport(false);
              notice("已提交平台核查");
            } catch (e) {
              notice((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <ReportField value={reportReason} onChange={setReportReason} />
          <Button
            type="submit"
            isPending={busy}
            isDisabled={reportReason.trim().length < 3}
          >
            提交反馈
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
/** 限制反馈说明的输入长度。 */
function ReportField({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <TextField value={value} onChange={onChange}>
      <Label>说明问题</Label>
      <TextArea rows={4} maxLength={2000} />
    </TextField>
  );
}
