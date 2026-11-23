"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { useState, useEffect, useRef, type CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@heroui/react";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import { LibrarySearch } from "@/components/ui/forms/library-search";
import {
  ArrowUpRight,
  Check,
  Download,
  Code2,
  Eye,
  LayoutGrid,
  RefreshCw,
} from "lucide-react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { WalletControl } from "../account/wallet/wallet";
import { CommunityMarket } from "./community/market";
import { ResumePaper } from "../resume/resume-paper";
import { categories, styles } from "@/features/templates/config/templates";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { createResume, defaultAppearance, fileName } from "@/features/resume/model/model";
import { downloadFile } from "@/lib/browser/download-file";
export function TemplateLibrary() {
  const router = useRouter();
  const [tab,setTab]=useState("community"),[login,setLogin]=useState(false);
  const requestId=useRef(crypto.randomUUID());
  const session = useSession(),
    notice = useNotice();
  const params = useSearchParams();
  const [category, setCategory] = useState("全部");
  const [style, setStyle] = useState("全部风格");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ResumeTemplate | null>(null);
  const [source, setSource] = useState(false);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(0.3);
  useEffect(() => {
    const preview = previewRef.current;
    if (!preview || source) return;
    const measure = () => {
      const paper = preview.querySelector<HTMLElement>(".resume-paper");
      if (!paper) return;
      const styles = getComputedStyle(preview);
      const available =
        preview.clientWidth -
        parseFloat(styles.paddingLeft) -
        parseFloat(styles.paddingRight);
      setPreviewScale(
        Math.min(1, Math.max(0.1, available / paper.offsetWidth)),
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    measure();
    return () => observer.disconnect();
  }, [selected, source]);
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
      setSelected(templates.find((t) => t.id === id) || null);
      setSource(false);
    }
  }, [params, templates]);
  const filtered = templates.filter(
    (t) =>
      (category === "全部" || t.category === category) &&
      (style === "全部风格" || t.style === style) &&
      t.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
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
  async function useTemplate(t: ResumeTemplate) {
    if (creatingRef.current) return;
    if (!session.data?.user) { setLogin(true); return; }
    if (t.premium && !session.data.user.vip) { router.push('/account?tab=membership'); return; }
    creatingRef.current=true;setCreating(true);
    try {
      const r=await api<{id:string}>('resumes','POST',{templateId:t.id,requestId:requestId.current});
      requestId.current=crypto.randomUUID();router.push('/editor-v2/'+r.id);
    } catch(e) { notice((e as Error).message); }
    finally {creatingRef.current=false;setCreating(false);}
  }

  return (
    <>
      <div className="page-content template-library">
        <div className="page-heading">
          <div>
            <div className="eyebrow">FIND YOUR STARTING POINT</div>
            <h1>让好的模板，为你开个好头。</h1>
            <p>有序的版式，恰好的留白。找到适合你的表达方式。</p>
          </div>
          <span className="template-total">
            <LayoutGrid size={16} />
            {templates.length} 个精选模板
          </span>
        </div>
        <StudioSegments label="模板来源" value={tab} onChange={setTab} options={[{id:"community",label:"社区模板"},{id:"platform",label:"平台精选"}]} />
        {tab === "community" ? <CommunityMarket /> : <>
        <div className="filter-panel">
          <div className="filter-row">
            <span>求职方向</span>
            <div>
              {Array.from(
                new Set([...categories, ...templates.map((t) => t.category)]),
              ).map((c) => (
                <Button
                  variant="ghost"
                  size="sm"
                  key={c}
                  aria-pressed={category === c}
                  onPress={() => setCategory(c)}
                >
                  {c}
                </Button>
              ))}
            </div>
          </div>
          <div className="filter-row">
            <span>版式风格</span>
            <div>
              {Array.from(
                new Set([...styles, ...templates.map((t) => t.style)]),
              ).map((s) => (
                <Button
                  variant="ghost"
                  size="sm"
                  key={s}
                  aria-pressed={style === s}
                  onPress={() => setStyle(s)}
                >
                  {s}
                </Button>
              ))}
            </div>
          </div>
        </div>
        <div className="template-toolbar">
          <b>
            精选模板 <small>{filtered.length}</small>
          </b>
          <LibrarySearch
            label="搜索模板"
            placeholder="搜索岗位或模板…"
            value={search}
            onChange={setSearch}
          />
        </div>
        {isPending ? (
          <div className="loading-message" role="status">正在准备模板…</div>
        ) : isError ? (
          <div className="empty-state">
            模板加载失败，请重试。
            <Button variant="outline" onPress={() => refetch()}>
              <RefreshCw size={15} /> 重新加载
            </Button>
          </div>
        ) : !filtered.length ? (
          <div className="empty-state">
            没有匹配的模板。
            <Button
              variant="ghost"
              onPress={() => {
                setSearch("");
                setCategory("全部");
                setStyle("全部风格");
              }}
            >
              清除筛选
            </Button>
          </div>
        ) : (
          <div className="template-grid">
            {filtered.map((t, i) => (
              <button
                className="template-card"
                key={t.id}
                onClick={() => {
                  setSelected(t);
                  setSource(false);
                }}
              >
                <div className={`template-stage stage-${i % 4}`}>
                  <span className="template-format">A4 · {t.style}</span>
                  {t.cover ? (
                    <img
                      className="template-cover"
                      src={t.cover}
                      alt={t.name + "模板封面"}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                  ) : (
                    <div className="template-paper-scale">
                      <ResumePaper
                        markdown={t.markdown}
                        appearance={t.publishedAppearance ?? {
                          ...defaultAppearance,
                          theme: t.theme,
                          layout: t.publishedTheme?.style,
                          sidebarWidth: t.sidebarWidth,
                          css: t.publishedTheme?.css || "",
                          color: t.color,
                        }}
                        compact
                      />
                    </div>
                  )}
                  <div className="template-hover">
                    预览并使用 <ArrowUpRight size={17} />
                  </div>
                </div>
                <div className="template-info">
                  <h3>
                    {t.name}{" "}
                    {t.premium && <small className="vip-badge">VIP</small>}
                    <ArrowUpRight size={17} />
                  </h3>
                  <p>
                    <span>{t.category}</span>
                    <span>{t.style}</span>
                    <i style={{ background: t.color }} />
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
        <p className="dashboard-bottom">
          <Check size={14} /> 免费模板可直接使用，高级模板由永久 VIP
          解锁。已有简历可继续编辑导出。
        </p>
        </>}
      </div>
      <Dialog open={login} onClose={()=>setLogin(false)} title="登录后获取模板"><WalletControl /></Dialog>
      <Dialog
        open={!!selected}
        dismissible={!creating}
        onClose={closePreview}
        title={selected?.name || "模板预览"}
        description={selected?.description}
        wide
      >
        {selected && (
          <>
            <div className="template-detail-actions">
              <StudioSegments
                label="模板查看方式"
                value={source ? "source" : "preview"}
                onChange={(value) => setSource(value === "source")}
                options={[
                  { id: "preview", label: "版式预览", icon: <Eye size={14} /> },
                  {
                    id: "source",
                    label: "Markdown 源码",
                    icon: <Code2 size={14} />,
                  },
                ]}
              />
              <Button
                variant="outline"
                onPress={() =>
                  downloadFile(
                    selected.markdown,
                    `${fileName(selected.name)}.md`,
                  )
                }
              >
                <Download size={14} /> 下载 MD
              </Button>
            </div>
            <div
              className="template-detail-preview"
              ref={previewRef}
              style={{ "--preview-zoom": previewScale } as CSSProperties}
            >
              {source ? (
                <pre>{selected.markdown}</pre>
              ) : (
                <ResumePaper
                  markdown={selected.markdown}
                  appearance={selected.publishedAppearance ?? {
                    ...defaultAppearance,
                    theme: selected.theme,
                    layout: selected.publishedTheme?.style,
                    sidebarWidth: selected.sidebarWidth,
                    css: selected.publishedTheme?.css || "",
                    color: selected.color,
                  }}
                />
              )}
            </div>
            <div className="dialog-actions">
              <span className="muted">新建简历，不会覆盖已有内容。</span>
              <Button
                className="primary-btn"
                isPending={creating}
                onPress={() => useTemplate(selected)}
              >
                {selected.premium && !session.data?.user?.vip
                  ? "解锁永久 VIP"
                  : "使用此模板"}{" "}
                <ArrowUpRight size={16} />
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}
