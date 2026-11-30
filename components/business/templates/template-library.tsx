"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { useState, useEffect, useRef, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Tabs } from "@heroui/react";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import { LibrarySearch } from "@/components/ui/forms/library-search";
import { TemplateCard } from "./template-card";
import { TemplatePreviewDialog } from "./template-preview-dialog";
import {
  ArrowUpRight,
  Download,
  Code2,
  Eye,
  Plus,
  LayoutTemplate,
  UsersRound,
  RefreshCw,
  FileText,
} from "lucide-react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { WalletControl } from "../account/wallet/wallet";
import { CommunityMarket } from "./community/market";
import { ResumePaper } from "../resume/resume-paper";
import { categories, styles } from "@/features/templates/config/templates";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { defaultAppearance, fileName } from "@/features/resume/model/model";
import { downloadFile } from "@/lib/browser/download-file";
import { getPaperSize } from "@/features/resume/rendering/paper";
/** 卡片和详情共用发布外观，旧版模板仍兼容关联主题。 */
function templateAppearance(template: ResumeTemplate) {
  return (
    template.publishedAppearance ?? {
      ...defaultAppearance,
      theme: template.theme,
      layout: template.publishedTheme?.style,
      sidebarWidth: template.sidebarWidth,
      css: template.publishedTheme?.css || "",
      color: template.color,
    }
  );
}

/** 卡片优先显示发布封面，缺少图片或加载失败时按真实纸型渲染正文。 */
function TemplateThumbnail({ template }: { template: ResumeTemplate }) {
  const appearance = templateAppearance(template);
  const paper = getPaperSize(appearance.paperSize);
  const [failedCover, setFailedCover] = useState<string>();
  const cover = template.cover;
  return (
    <div
      className="template-stage"
      style={
        {
          aspectRatio: `${paper.width} / ${paper.height}`,
          "--template-paper-width": `${paper.width}px`,
        } as CSSProperties
      }
    >
      {cover && cover !== failedCover ? (
        <img
          className="template-cover"
          src={cover}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailedCover(cover)}
        />
      ) : (
        <div className="template-paper-scale" aria-hidden="true" inert>
          <ResumePaper
            markdown={template.markdown}
            appearance={appearance}
            compact
          />
        </div>
      )}
    </div>
  );
}

/** 展示模板中心封面和发布入口，支持切换来源、筛选模板并按批次浏览平台目录。 */
export function TemplateLibrary() {
  const router = useRouter();
  const [tab, setTab] = useState("community"),
    [login, setLogin] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  const session = useSession(),
    notice = useNotice();
  const params = useSearchParams();
  const [category, setCategory] = useState("全部");
  const [style, setStyle] = useState("全部风格");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(24);
  const [selected, setSelected] = useState<ResumeTemplate | null>(null);
  const [source, setSource] = useState(false);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const {
    data: templates = [],
    isPending,
    isError,
    refetch,
  } = useQuery<ResumeTemplate[]>({
    queryKey: ["templates"],
    queryFn: async () => {
      const response = await fetch("/api/templates");
      if (!response.ok) throw Error("模板加载失败");
      return response.json();
    },
  });
  useEffect(() => {
    const id = params.get("template");
    if (id && templates.length) {
      // 旧图片链接仍可打开同一来源已重做的版式。
      const nativeId = id.replace(/^collection-([1-5]-\d{3})$/, "image-$1");
      const template = templates.find((entry) => entry.id === nativeId);
      setSelected(template ?? null);
      setSource(false);
      if (template) setTab("platform");
    }
  }, [params, templates]);
  const query = search.trim().toLowerCase();
  const filtered = templates.filter(
    (t) =>
      (category === "全部" || t.category === category) &&
      (style === "全部风格" || t.style === style) &&
      (t.name.toLowerCase().includes(query) ||
        t.role?.toLowerCase().includes(query)),
  );
  const hasFilters = category !== "全部" || style !== "全部风格" || !!query;

  /** 恢复完整平台目录及其首批结果。 */
  function resetFilters() {
    setSearch("");
    setCategory("全部");
    setStyle("全部风格");
    setLimit(24);
  }

  /** 关闭预览，并移除深链参数，避免关闭后重新打开。 */
  function closePreview() {
    if (creatingRef.current) return;
    setSelected(null);
    if (params.has("template")) {
      const next = new URLSearchParams(params.toString());
      next.delete("template");
      router.replace("/templates" + (next.size ? "?" + next.toString() : ""), {
        scroll: false,
      });
    }
  }
  /** 检查账号权益后，用当前平台模板创建一份云端简历。 */
  async function useTemplate(t: ResumeTemplate) {
    if (creatingRef.current) return;
    if (!session.data?.user) {
      setLogin(true);
      return;
    }
    if (t.premium && !session.data.user.vip) {
      router.push("/account?tab=membership");
      return;
    }
    creatingRef.current = true;
    setCreating(true);
    try {
      const r = await api<{ id: string }>("resumes", "POST", {
        templateId: t.id,
        requestId: requestId.current,
      });
      requestId.current = crypto.randomUUID();
      router.push("/editor-v2/" + r.id);
    } catch (e) {
      notice((e as Error).message);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  return (
    <>
      <div className="page-content template-library">
        {/* 封面和发布入口独立于目录，切换来源时保持位置稳定。 */}
        <header className="workspace-cover template-library-cover">
          <div className="template-library-cover-copy">
            <h1>模板中心</h1>
            <p>浏览社区原创与平台精选，找到适合你的简历版式。</p>
            <Link className="workspace-action-link" href="/my-templates/new">
              <Plus size={16} aria-hidden="true" /> 发布原创模板
            </Link>
          </div>
        </header>
        <Tabs
          className="template-catalog-tabs"
          selectedKey={tab}
          onSelectionChange={(key) => setTab(String(key))}
        >
          {/* 来源页签单独占一行，为移动端保留完整的点击区域。 */}
          <div className="template-catalog-nav">
            <Tabs.List className="template-source-switch" aria-label="模板来源">
              <Tabs.Tab id="community">
                <UsersRound size={16} aria-hidden="true" /> 社区模板
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="platform">
                <LayoutTemplate size={16} aria-hidden="true" /> 平台精选
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </div>
          <Tabs.Panel id="community">
            <CommunityMarket />
          </Tabs.Panel>
          <Tabs.Panel id="platform">
            {/* 同一面板内并列两组条件，两者和关键词同时参与筛选。 */}
            <section className="template-inline-filter" aria-label="筛选模板">
              <div className="template-facet-row">
                <span aria-hidden="true">求职方向</span>
                <StudioSegments
                  label="求职方向"
                  value={category}
                  onChange={(value) => {
                    setCategory(value);
                    setLimit(24);
                  }}
                  options={Array.from(
                    new Set([
                      ...categories,
                      ...templates.map((t) => t.category),
                    ]),
                    (label) => ({ id: label, label }),
                  )}
                />
              </div>
              <div className="template-facet-row">
                <span aria-hidden="true">版式风格</span>
                <StudioSegments
                  label="版式风格"
                  value={style}
                  onChange={(value) => {
                    setStyle(value);
                    setLimit(24);
                  }}
                  options={Array.from(
                    new Set([...styles, ...templates.map((t) => t.style)]),
                    (label) => ({ id: label, label }),
                  )}
                />
              </div>
            </section>
            {/* 筛选面板只放两组条件，搜索与结果数量在模板列表上方。 */}
            <div className="template-facet-toolbar">
              <div className="template-facet-search">
                <LibrarySearch
                  label="搜索模板"
                  placeholder="搜索模板"
                  value={search}
                  onChange={(value) => {
                    setSearch(value);
                    setLimit(24);
                  }}
                />
              </div>
              <div className="template-facet-results">
                <h2 className="sr-only">精选模板</h2>
                {!isPending && !isError && (
                  <span role="status">{filtered.length} 款模板</span>
                )}
                {hasFilters && (
                  <Button
                    className="template-clear-filters"
                    variant="ghost"
                    size="sm"
                    onPress={resetFilters}
                  >
                    清除筛选
                  </Button>
                )}
              </div>
            </div>
            {isPending ? (
              <div className="workspace-panel workspace-state" role="status">
                正在准备模板…
              </div>
            ) : isError ? (
              <div className="workspace-panel workspace-state">
                模板加载失败，请重试。
                <Button variant="outline" onPress={() => refetch()}>
                  <RefreshCw size={15} /> 重新加载
                </Button>
              </div>
            ) : !filtered.length ? (
              <div className="workspace-panel workspace-state">
                <span className="workspace-icon">
                  <LayoutTemplate size={20} />
                </span>
                <h2>没有匹配的模板</h2>
                <p>试试其他关键词，或调整方向和版式。</p>
              </div>
            ) : (
              <div className="template-grid">
                {filtered.slice(0, limit).map((t) => (
                  <TemplateCard
                    key={t.id}
                    id={t.id}
                    title={t.name}
                    badge={t.premium ? "永久 VIP" : "免费"}
                    details={
                      <>
                        <span>{t.category}</span>
                        <span>{t.style}</span>
                      </>
                    }
                    onOpen={() => {
                      setSelected(t);
                      setSource(false);
                    }}
                  >
                    <TemplateThumbnail template={t} />
                  </TemplateCard>
                ))}
              </div>
            )}
            {filtered.length > limit && (
              <Button
                className="template-load-more"
                variant="outline"
                onPress={() => setLimit(limit + 24)}
              >
                显示更多模板（已显示 {limit} / {filtered.length}）
              </Button>
            )}
          </Tabs.Panel>
        </Tabs>
      </div>
      <Dialog
        open={login}
        onClose={() => setLogin(false)}
        title="登录后获取模板"
      >
        <WalletControl />
      </Dialog>
      <TemplatePreviewDialog
        open={!!selected}
        dismissible={!creating}
        onClose={closePreview}
        title={selected?.name || "模板预览"}
        description={selected?.description}
        actions={
          selected && (
            <>
              <span className="template-footer-note">
                将创建一份独立的云端简历
              </span>
              <Button
                isPending={creating}
                onPress={() => useTemplate(selected)}
              >
                {selected.premium && !session.data?.user?.vip
                  ? "解锁永久 VIP"
                  : "使用此模板"}
                <ArrowUpRight size={16} />
              </Button>
            </>
          )
        }
      >
        {selected && (
          <div className="template-preview-layout">
            <div className="template-preview-reader">
              <div className="template-preview-toolbar">
                <StudioSegments
                  label="模板查看方式"
                  value={source ? "source" : "preview"}
                  onChange={(value) => setSource(value === "source")}
                  options={[
                    {
                      id: "preview",
                      label: "版式预览",
                      icon: <Eye size={15} />,
                    },
                    {
                      id: "source",
                      label: "Markdown 源码",
                      icon: <Code2 size={15} />,
                    },
                  ]}
                />
              </div>
              <div className="template-detail-preview">
                {source ? (
                  <pre>{selected.markdown}</pre>
                ) : (
                  <ResumePaper
                    markdown={selected.markdown}
                    appearance={templateAppearance(selected)}
                  />
                )}
              </div>
            </div>
            <aside className="template-preview-info" aria-label="模板资料">
              <div className="template-preview-info-title">
                <FileText size={17} /> 模板资料
              </div>
              <dl className="template-preview-facts">
                <div>
                  <dt>求职方向</dt>
                  <dd>{selected.category}</dd>
                </div>
                <div>
                  <dt>版式风格</dt>
                  <dd>{selected.style}</dd>
                </div>
                <div>
                  <dt>获取条件</dt>
                  <dd>{selected.premium ? "永久 VIP" : "免费"}</dd>
                </div>
              </dl>
              <Button
                variant="outline"
                onPress={() =>
                  downloadFile(
                    selected.markdown,
                    `${fileName(selected.name)}.md`,
                  )
                }
              >
                <Download size={15} /> 下载 MD
              </Button>
            </aside>
          </div>
        )}
      </TemplatePreviewDialog>
    </>
  );
}
