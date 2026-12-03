"use client";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { useState, useEffect, useRef } from "react";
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
  Sparkles,
} from "lucide-react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { WalletControl } from "../account/wallet/wallet";
import { CommunityMarket } from "./community/market";
import { ResumePaper } from "../resume/resume-paper";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { fileName } from "@/features/resume/model/model";
import { downloadFile } from "@/lib/browser/download-file";
import { TemplateThumbnail } from "./template-thumbnail";
import { publishedTemplateAppearance } from "@/features/templates/config/published-appearance";
import { usePublishedTemplates } from "@/features/templates/config/published-queries";

/** 筛选的全选项使用固定标识，与作者实际保存的分类和风格名称区分。 */
const allTemplates = "__all_templates__";

/** 从发布目录生成选项，并标识在另一维筛选下没有模板的项。 */
function catalogFacetOptions(
  labels: readonly string[],
  available: ReadonlySet<string>,
  allLabel: string,
) {
  return [
    { id: allTemplates, label: allLabel },
    ...labels.map((label) => ({ id: label, label, disabled: !available.has(label) })),
  ];
}
/** 展示模板中心封面和发布入口，支持切换来源、筛选模板并按批次浏览平台目录。 */
export function TemplateLibrary() {
  const router = useRouter();
  const [tab, setTab] = useState("community"),
    [login, setLogin] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  const session = useSession(),
    notice = useNotice();
  // 混用 Pages API 时，Next 导航类型允许路由上下文缺省。
  const params = useSearchParams() ?? new URLSearchParams();
  const [selectedCategory, setCategory] = useState(allTemplates);
  const [selectedStyle, setStyle] = useState(allTemplates);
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
  } = usePublishedTemplates();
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
  // 求职方向只用服务端认定的在用字典分类，旧分类不进入筛选项。
  const categories = Array.from(new Set(templates.flatMap((t) => t.catalogCategory ? [t.catalogCategory] : [])));
  const styles = Array.from(new Set(templates.map((t) => t.style).filter(Boolean)));
  const category = categories.includes(selectedCategory) ? selectedCategory : allTemplates;
  const availableStyles = new Set(
    templates.filter((t) => category === allTemplates || t.catalogCategory === category).map((t) => t.style),
  );
  const style = availableStyles.has(selectedStyle) ? selectedStyle : allTemplates;
  const availableCategories = new Set(
    templates.filter((t) => style === allTemplates || t.style === style).flatMap((t) => t.catalogCategory ? [t.catalogCategory] : []),
  );
  const query = search.trim().toLowerCase();
  const filtered = templates.filter(
    (t) =>
      (category === allTemplates || t.catalogCategory === category) &&
      (style === allTemplates || t.style === style) &&
      // 图集来源描述保留中文、英文等原关键词，改分类后仍可搜索。
      [t.name, t.role, t.category, t.catalogCategory, t.description].some((value) => value?.toLowerCase().includes(query)),
  );
  const hasFilters = category !== allTemplates || style !== allTemplates || !!query;

  /** 恢复完整平台目录及其首批结果。 */
  function resetFilters() {
    setSearch("");
    setCategory(allTemplates);
    setStyle(allTemplates);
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
      router.push("/editor/" + r.id);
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
            {/* AI 入口打开独立草稿，按作者工作台的流程保存和提审。 */}
            <div className="flex flex-wrap gap-x-2">
              <Link className="workspace-action-link" href="/my-templates/new?generate=ai">
                <Sparkles size={16} aria-hidden="true" /> AI 生成模板
              </Link>
              <Link className="workspace-action-link" href="/my-templates/new">
                <Plus size={16} aria-hidden="true" /> 发布原创模板
              </Link>
            </div>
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
            {/* 版式风格用已发布的基础样式名称，与求职方向和关键词一起筛选。 */}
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
                  options={catalogFacetOptions(categories, availableCategories, "全部")}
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
                  options={catalogFacetOptions(styles, availableStyles, "全部风格")}
                />
              </div>
            </section>
            {/* 筛选面板只放两组条件，搜索与结果数量在模板列表上方。 */}
            <div className="template-facet-toolbar">
              <div className="template-facet-search">
                <LibrarySearch
                  label="搜索模板"
                  placeholder="搜索名称、岗位或分类"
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
                <p>试试其他关键词，或调整分类和版式。</p>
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
                        {t.catalogCategory && <span>{t.catalogCategory}</span>}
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
                    appearance={publishedTemplateAppearance(selected)}
                  />
                )}
              </div>
            </div>
            <aside className="template-preview-info" aria-label="模板资料">
              <div className="template-preview-info-title">
                <FileText size={17} /> 模板资料
              </div>
              <dl className="template-preview-facts">
                {selected.catalogCategory && (
                  <div>
                    <dt>求职方向</dt>
                    <dd>{selected.catalogCategory}</dd>
                  </div>
                )}
                {!selected.catalogCategory && selected.category && (
                  <div>
                    <dt>原分类</dt>
                    <dd>{selected.category}</dd>
                  </div>
                )}
                {selected.role && (
                  <div>
                    <dt>适用岗位</dt>
                    <dd>{selected.role}</dd>
                  </div>
                )}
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
