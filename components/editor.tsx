"use client";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Button } from "@heroui/react";
import type { Editor as TiptapEditor } from "@tiptap/react";
import dayjs from "dayjs";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Code2,
  Eye,
  Download,
  History,
  Save,
  Palette,
  SlidersHorizontal,
  Puzzle,
  Plus,
  Upload,
  FileText,
  ShieldCheck,
  ImagePlus,
  Trash2,
  Undo2,
  Search,
  Copy,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  Maximize2,
  Type,
  FileCode2,
  ScanLine,
  RefreshCw,
  Columns2,
} from "lucide-react";
import { Brand } from "./shell";
import { Dialog } from "./dialog";
import { ResumePaper } from "./resume-paper";
import {
  useLibrary,
  updateResume,
  saveVersion,
  restoreVersion,
  downloadFile,
  exportBackup,
  editorStore,
} from "@/lib/store";
import {
  defaultAppearance,
  fileName,
  type Appearance,
  pluginIds,
} from "@/lib/model";
import { themes } from "@/lib/templates";
import { checkMarkdown, fixIssues, writingHints } from "@/lib/checker";
import { iconSymbols } from "@/lib/markdown";
import { useNotice } from "./providers";
const RichEditor = dynamic(
  () => import("./rich-editor").then((m) => m.RichEditor),
  {
    ssr: false,
    loading: () => <div className="loading-editor">正在准备可视化编辑器…</div>,
  },
);
const pluginInfo = [
  ["check", "规则纠错", "检查常见错字、重复词与技术名词"],
  ["fit", "智能一页", "调整字号，尽量容纳到一张 A4"],
  ["sync", "滚动跟随", "编辑时同步滚动右侧预览"],
  ["font", "更换字体", "选择适合内容的字体"],
  ["color", "主题配色", "自由调整主题强调色"],
  ["photo", "证件照", "添加本地头像或证件照"],
  ["spacing", "页面排版", "调整行距与页面留白"],
  ["size", "字体大小", "让内容保持舒适的阅读密度"],
  ["css", "自定义 CSS", "为简历内容添加额外样式"],
] as const;
type ModalName = "export" | "history" | "icons" | "check" | null;
export function Editor({ id }: { id: string }) {
  const { library, ready, saveState } = useLibrary();
  const resume = library.resumes.find((r) => r.id === id);
  const notice = useNotice();
  const [mode, setMode] = useState<"source" | "visual">("source");
  const [tab, setTab] = useState<"theme" | "style" | "plugins">("theme");
  const [modal, setModal] = useState<ModalName>(null);
  const [settings, setSettings] = useState(true);
  const [mobile, setMobile] = useState<"edit" | "preview">("edit");
  const [format, setFormat] = useState<"pdf" | "png" | "md">("pdf");
  const [busy, setBusy] = useState(false);
  const [scale, setScale] = useState(0.65);
  const [paperHeight, setPaperHeight] = useState(1123);
  const [fitScale, setFitScale] = useState(1);
  const [iconSearch, setIconSearch] = useState("");
  const [showFile, setShowFile] = useState(false);
  const [snapshotId, setSnapshotId] = useState("");
  const [sourceHistory, setSourceHistory] = useState<string[]>([]);
  const [sourceFuture, setSourceFuture] = useState<string[]>([]);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 850px)").matches) setSettings(false);
  }, []);
  const paperZone = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const rich = useRef<TiptapEditor | null>(null);
  const onRichReady = useCallback((editor: TiptapEditor | null) => {
    rich.current = editor;
  }, []);
  const appearance = resume?.appearance || defaultAppearance;
  const markdown = resume?.markdown || "";
  const issues = useMemo(() => checkMarkdown(markdown), [markdown]);
  const hints = useMemo(() => writingHints(markdown), [markdown]);
  const history = library.history[id] || [];
  const selectedSnapshot = history.find((s) => s.id === snapshotId);
  const change = useCallback(
    (text: string) => {
      if (text.length > 150000) {
        notice("简历内容最多 150,000 字符");
        return;
      }
      updateResume(id, { markdown: text });
    },
    [id, notice],
  );
  function sourceChange(text: string) {
    setSourceHistory((h) => [...h.slice(-49), markdown]);
    setSourceFuture([]);
    change(text);
  }
  function undoSource() {
    const last = sourceHistory.at(-1);
    if (last === undefined) return;
    setSourceFuture((h) => [...h, markdown]);
    setSourceHistory((h) => h.slice(0, -1));
    change(last);
  }
  function redoSource() {
    const last = sourceFuture.at(-1);
    if (last === undefined) return;
    setSourceHistory((h) => [...h, markdown]);
    setSourceFuture((h) => h.slice(0, -1));
    change(last);
  }
  function setAppearance(patch: Partial<Appearance>) {
    updateResume(id, { appearance: { ...appearance, ...patch } });
  }
  useEffect(() => {
    setFitScale(1);
  }, [
    markdown,
    appearance.fontSize,
    appearance.font,
    appearance.lineHeight,
    appearance.pagePadding,
    appearance.theme,
    appearance.fit,
    appearance.photo,
    appearance.css,
  ]);
  useEffect(() => {
    const zone = paperZone.current;
    if (!zone) return;
    const resize = new ResizeObserver(() =>
      setScale(Math.min(0.94, Math.max(0.2, (zone.clientWidth - 48) / 794))),
    );
    resize.observe(zone);
    return () => resize.disconnect();
  }, [ready, resume?.id, settings, mobile]);
  useEffect(() => {
    const paper = document.getElementById("editor-paper");
    if (!paper) return;
    const resize = new ResizeObserver(() => {
      const height = paper.scrollHeight;
      setPaperHeight(height);
      if (appearance.fit && height > 1124 && fitScale > 0.75)
        setFitScale((s) => Math.max(0.75, s * (1085 / height)));
    });
    resize.observe(paper);
    return () => resize.disconnect();
  }, [ready, resume?.id, appearance.fit, fitScale]);
  useEffect(() => {
    if (!resume) return;
    const timer = setTimeout(() => saveVersion(id, "自动快照"), 15000);
    return () => clearTimeout(timer);
  }, [id, markdown, appearance, resume?.id]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        saveVersion(id);
        notice("已保存到本地并创建历史版本");
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [id, notice]);
  function switchMode(next: "source" | "visual") {
    if (mode === next) return;
    saveVersion(id, "切换模式前备份");
    setMode(next);
  }
  function insertText(text: string) {
    if (mode === "visual" && rich.current) {
      rich.current
        .chain()
        .focus()
        .insertContent(text, { contentType: "markdown" })
        .run();
      return;
    }
    const area = sourceRef.current;
    const start = area?.selectionStart ?? markdown.length;
    const end = area?.selectionEnd ?? start;
    sourceChange(markdown.slice(0, start) + text + markdown.slice(end));
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(start + text.length, start + text.length);
    });
  }
  async function doExport() {
    if (!resume) return;
    if (format === "md") {
      downloadFile(markdown, `${fileName(resume.title)}.md`);
      notice("Markdown 已导出");
      return;
    }
    const paper = document.getElementById("editor-paper");
    if (!paper) return;
    setBusy(true);
    try {
      const { exportResume } = await import("@/lib/export");
      await exportResume(paper, resume.title, format);
      notice(format === "pdf" ? "PDF 已生成并下载" : "高清长图已生成并下载");
    } catch (error) {
      notice("导出失败。若含外部图片，请改用本地图片；也可使用浏览器打印。");
      console.error(error);
    } finally {
      setBusy(false);
    }
  }
  if (!ready) return <div className="loading-page">正在打开你的简历…</div>;
  if (!resume)
    return (
      <div className="not-found">
        <Brand />
        <FileText size={48} />
        <h1>这份简历不在当前浏览器中</h1>
        <p>本地简历不会自动同步到其他设备，你可以在工作台导入 JSON 备份。</p>
        <Link href="/resumes" className="primary-btn">
          返回我的简历
        </Link>
      </div>
    );
  return (
    <div className={`editor-page ${settings ? "" : "settings-hidden"}`}>
      <header className="editor-header">
        <Link href="/resumes" className="editor-back" aria-label="返回我的简历">
          <ArrowLeft size={19} />
        </Link>
        <Brand />
        <span className="editor-header-divider" />
        <div className="editor-title">
          <input
            aria-label="简历名称"
            value={titleDraft ?? resume.title}
            maxLength={80}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              const title = titleDraft?.trim();
              if (title) updateResume(id, { title });
              setTitleDraft(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          <span className={saveState === "error" ? "danger-text" : ""}>
            {saveState === "error" ? (
              <AlertCircle size={11} />
            ) : (
              <Check size={11} />
            )}
            {saveState === "error"
              ? "保存失败"
              : saveState === "saving"
                ? "保存中…"
                : "已保存到本地"}
          </span>
        </div>
        <div className="editor-header-actions">
          <Button
            aria-label="历史版本"
            variant="ghost"
            className="history-button"
            onPress={() => {
              setSnapshotId("");
              setModal("history");
            }}
          >
            <History size={16} />
            <span>历史版本</span>
          </Button>
          <Button
            aria-label="保存版本"
            variant="outline"
            onPress={() => {
              if (saveVersion(id)) notice("已保存到本地并创建历史版本");
            }}
          >
            <Save size={15} />
            <span>保存版本</span>
          </Button>
          <Button
            aria-label="导出简历"
            className="primary-btn"
            onPress={() => setModal("export")}
          >
            <Download size={16} />
            <span>导出简历</span>
          </Button>
        </div>
      </header>
      <div className="editor-subbar">
        <div className="editor-left-tools">
          <div className="file-menu-wrap">
            <button onClick={() => setShowFile(!showFile)}>
              文件 <ChevronDown size={12} />
            </button>
            {showFile && (
              <>
                <button
                  className="menu-dismiss"
                  aria-label="关闭文件菜单"
                  onClick={() => setShowFile(false)}
                />
                <div className="file-menu">
                  <button
                    onClick={() => {
                      importRef.current?.click();
                      setShowFile(false);
                    }}
                  >
                    <Upload size={14} /> 导入 Markdown
                  </button>
                  <button
                    onClick={() => {
                      downloadFile(markdown, `${fileName(resume.title)}.md`);
                      setShowFile(false);
                    }}
                  >
                    <Download size={14} /> 导出 Markdown
                  </button>
                  <button
                    onClick={() => {
                      exportBackup();
                      setShowFile(false);
                    }}
                  >
                    <ShieldCheck size={14} /> 下载完整备份
                  </button>
                </div>
              </>
            )}
          </div>
          <button onClick={() => setModal("icons")}>
            <Plus size={14} /> 插入图标
          </button>
          <Link href="/help" target="_blank">
            Markdown 指南 <ArrowUpRight size={12} />
          </Link>
        </div>
        <div className="editor-subbar-right">
          <span>
            <span className="status-dot" /> 所有更改自动保存
          </span>
          <button
            aria-label={settings ? "收起设置" : "展开设置"}
            onClick={() => setSettings(!settings)}
          >
            {settings ? (
              <PanelRightClose size={17} />
            ) : (
              <PanelRightOpen size={17} />
            )}
          </button>
        </div>
      </div>
      <div className="mobile-editor-switch segmented">
        <button
          className={mobile === "edit" ? "active" : ""}
          onClick={() => setMobile("edit")}
        >
          <Code2 size={14} /> 编辑
        </button>
        <button
          className={mobile === "preview" ? "active" : ""}
          onClick={() => setMobile("preview")}
        >
          <Eye size={14} /> 预览
        </button>
        <button onClick={() => setSettings(!settings)}>
          <SlidersHorizontal size={14} /> 样式
        </button>
      </div>
      <div className={`editor-body mobile-${mobile}`}>
        <section className="content-editor">
          <div className="editor-pane-heading">
            <div className="editor-mode-tabs">
              <button
                className={mode === "source" ? "active" : ""}
                onClick={() => switchMode("source")}
              >
                <Code2 size={15} /> Markdown
              </button>
              <button
                className={mode === "visual" ? "active" : ""}
                onClick={() => switchMode("visual")}
              >
                <Type size={15} /> 可视化
              </button>
            </div>
            <span className="pane-label">自由书写</span>
          </div>
          {mode === "source" ? (
            <>
              <div className="source-toolbar">
                <button
                  aria-label="撤销源码修改"
                  disabled={!sourceHistory.length}
                  onClick={undoSource}
                >
                  <Undo2 size={15} />
                </button>
                <button
                  aria-label="重做源码修改"
                  disabled={!sourceFuture.length}
                  onClick={redoSource}
                >
                  <RefreshCw size={14} />
                </button>
                <span />
                <button onClick={() => insertText("\n## 新的章节\n")}>
                  H2
                </button>
                <button onClick={() => insertText("**重点内容**")}>B</button>
                <button onClick={() => insertText("\n- 列表内容\n")}>≡</button>
                <button
                  onClick={() =>
                    insertText(
                      "\n::: left\n左侧内容\n:::\n::: right\n右侧内容\n:::\n",
                    )
                  }
                  title="插入左右布局"
                >
                  <Columns2 size={15} />
                </button>
                <small>Markdown</small>
              </div>
              <div className="source-scroll">
                <div className="line-numbers" aria-hidden="true">
                  {markdown.split("\n").map((_, i) => (
                    <div key={i}>{i + 1}</div>
                  ))}
                </div>
                <textarea
                  ref={sourceRef}
                  data-testid="markdown-source"
                  aria-label="Markdown 简历源码"
                  spellCheck={false}
                  value={markdown}
                  onChange={(e) => sourceChange(e.target.value)}
                  onScroll={(e) => {
                    const area = e.currentTarget;
                    const gutter = area.previousElementSibling;
                    if (gutter) gutter.scrollTop = area.scrollTop;
                    if (!resume.plugins.includes("sync") || !previewRef.current)
                      return;
                    previewRef.current.scrollTop =
                      (area.scrollTop /
                        Math.max(1, area.scrollHeight - area.clientHeight)) *
                      (previewRef.current.scrollHeight -
                        previewRef.current.clientHeight);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Tab") {
                      e.preventDefault();
                      insertText("  ");
                    }
                    if ((e.metaKey || e.ctrlKey) && e.key === "z") {
                      e.preventDefault();
                      if (e.shiftKey) redoSource();
                      else undoSource();
                    }
                  }}
                />
              </div>
            </>
          ) : (
            <div
              className="rich-scroll"
              onScroll={(e) => {
                if (resume.plugins.includes("sync") && previewRef.current) {
                  const area = e.currentTarget;
                  previewRef.current.scrollTop =
                    (area.scrollTop /
                      Math.max(1, area.scrollHeight - area.clientHeight)) *
                    (previewRef.current.scrollHeight -
                      previewRef.current.clientHeight);
                }
              }}
            >
              <RichEditor
                markdown={markdown}
                onChange={change}
                onReady={onRichReady}
              />
            </div>
          )}
          <div className="editor-pane-footer">
            <span>
              {markdown.length.toLocaleString()} 字符 ·{" "}
              {markdown.split("\n").length} 行
            </span>
            <span>Markdown × 简历</span>
          </div>
        </section>
        <section className="preview-panel" ref={paperZone}>
          <div className="editor-pane-heading">
            <b>
              <Eye size={15} /> 实时预览
            </b>
            <div>
              <span className="page-size-label">
                A4 · {Math.max(1, Math.ceil(paperHeight / 1123))} 页
                {appearance.fit && fitScale < 1 ? " · 已压缩排版" : ""}
              </span>
              <button
                title="浏览器打印 / 可选中文字的 PDF"
                onClick={() => window.print()}
              >
                <Printer size={15} />
              </button>
            </div>
          </div>
          <div className="preview-tools">
            {resume.plugins.includes("check") && (
              <button
                className={issues.length ? "has-issues" : ""}
                onClick={() => setModal("check")}
              >
                <ScanLine size={14} /> 规则纠错
                {issues.length > 0 && <span>{issues.length}</span>}
              </button>
            )}
            {resume.plugins.includes("fit") && (
              <label className="fit-toggle">
                <input
                  type="checkbox"
                  checked={appearance.fit}
                  onChange={(e) => setAppearance({ fit: e.target.checked })}
                />
                <Sparkles size={13} /> 智能一页
              </label>
            )}
            <span className="zoom-label">{Math.round(scale * 100)}%</span>
          </div>
          <div className="paper-scroll" ref={previewRef}>
            {appearance.fit && paperHeight > 1124 && fitScale <= 0.75 && (
              <div className="fit-message">
                内容较多，已保留最小可读字号。导出时将自动分页。
              </div>
            )}
            <div
              className="paper-viewport"
              style={{ width: 794 * scale, height: paperHeight * scale }}
            >
              <div
                className="paper-scaler"
                style={{ transform: `scale(${scale})` }}
              >
                <ResumePaper
                  id="editor-paper"
                  markdown={markdown}
                  appearance={{
                    ...appearance,
                    css: resume.plugins.includes("css") ? appearance.css : "",
                  }}
                  fitScale={fitScale}
                />
              </div>
            </div>
            <div className="paper-bottom-note">
              你的每一段经历，都值得被看见。
            </div>
          </div>
          <div className="editor-pane-footer">
            <span>
              <ShieldCheck size={11} /> 内容只在本地
            </span>
            <span>标准 A4 · 210 × 297 mm</span>
          </div>
        </section>
        {settings && (
          <aside className="editor-settings">
            <div className="settings-tabs">
              {[
                [Palette, "主题", "theme"],
                [SlidersHorizontal, "排版", "style"],
                [Puzzle, "插件", "plugins"],
              ].map(([Icon, label, value]) => {
                const I = Icon as typeof Palette;
                return (
                  <button
                    key={String(value)}
                    className={tab === value ? "active" : ""}
                    onClick={() => setTab(value as typeof tab)}
                  >
                    <I size={17} />
                    {String(label)}
                  </button>
                );
              })}
            </div>
            <div className="settings-scroll">
              {tab === "theme" ? (
                <>
                  <div className="settings-section-title">
                    <h3>选择一种表达</h3>
                    <p>换个主题，内容依然是你的。</p>
                  </div>
                  <div className="theme-options">
                    {themes.map((t) => (
                      <button
                        key={t.id}
                        className={`theme-option ${appearance.theme === t.id ? "active" : ""}`}
                        onClick={() =>
                          setAppearance({
                            theme: t.id,
                            color: t.color,
                            font:
                              t.style === "serif" ? "serif" : appearance.font,
                          })
                        }
                      >
                        <div
                          className={`theme-mini theme-mini-${t.style}`}
                          style={
                            { "--mini-color": t.color } as React.CSSProperties
                          }
                        >
                          <b />
                          <i />
                          <i />
                          <strong />
                          <i />
                          <i />
                        </div>
                        <span>{t.name}</span>
                        {appearance.theme === t.id && (
                          <span className="theme-check">
                            <Check size={11} />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="settings-tip">
                    <Sparkles size={16} />
                    <p>简洁的排版，让招聘者先看见你的价值。</p>
                  </div>
                </>
              ) : tab === "style" ? (
                <>
                  <div className="settings-section-title">
                    <h3>让细节，刚刚好。</h3>
                    <p>每次调整，都会实时呈现。</p>
                  </div>
                  {resume.plugins.includes("color") && (
                    <div className="setting-field">
                      <label>
                        主题颜色<span>{appearance.color.toUpperCase()}</span>
                      </label>
                      <div className="color-swatches">
                        {[
                          "#4f5ee8",
                          "#1688ff",
                          "#8056c2",
                          "#14816c",
                          "#b25e48",
                          "#172238",
                        ].map((c) => (
                          <button
                            aria-label={`使用颜色 ${c}`}
                            key={c}
                            className={appearance.color === c ? "selected" : ""}
                            style={{ background: c }}
                            onClick={() => setAppearance({ color: c })}
                          >
                            {appearance.color === c && <Check size={13} />}
                          </button>
                        ))}
                        <label className="custom-color">
                          <Plus size={15} />
                          <input
                            aria-label="自定义主题颜色"
                            type="color"
                            value={appearance.color}
                            onChange={(e) =>
                              setAppearance({ color: e.target.value })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  )}
                  {resume.plugins.includes("font") && (
                    <label className="setting-field">
                      简历字体
                      <select
                        aria-label="简历字体"
                        value={appearance.font}
                        onChange={(e) =>
                          setAppearance({
                            font: e.target.value as Appearance["font"],
                          })
                        }
                      >
                        <option value="sans">清晰 · 无衬线</option>
                        <option value="serif">雅致 · 宋体</option>
                        <option value="mono">理性 · 等宽</option>
                      </select>
                    </label>
                  )}
                  {resume.plugins.includes("size") && (
                    <label className="setting-field">
                      正文大小 <span>{appearance.fontSize} px</span>
                      <input
                        aria-label="正文大小"
                        type="range"
                        min="9"
                        max="18"
                        step=".5"
                        value={appearance.fontSize}
                        onChange={(e) =>
                          setAppearance({ fontSize: Number(e.target.value) })
                        }
                      />
                    </label>
                  )}
                  {resume.plugins.includes("spacing") && (
                    <>
                      <label className="setting-field">
                        行间距 <span>{appearance.lineHeight}</span>
                        <input
                          aria-label="行间距"
                          type="range"
                          min="1.2"
                          max="2.4"
                          step=".05"
                          value={appearance.lineHeight}
                          onChange={(e) =>
                            setAppearance({
                              lineHeight: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                      <label className="setting-field">
                        页面留白 <span>{appearance.pagePadding} px</span>
                        <input
                          aria-label="页面留白"
                          type="range"
                          min="24"
                          max="70"
                          step="2"
                          value={appearance.pagePadding}
                          onChange={(e) =>
                            setAppearance({
                              pagePadding: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                    </>
                  )}
                  {resume.plugins.includes("photo") && (
                    <div className="setting-field">
                      <label>
                        证件照 <small>PNG / JPG / WebP · ≤ 1 MB</small>
                      </label>
                      {appearance.photo ? (
                        <div className="photo-preview">
                          <img src={appearance.photo} alt="当前证件照" />
                          <button
                            aria-label="移除证件照"
                            onClick={() => setAppearance({ photo: "" })}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ) : (
                        <button
                          className="upload-photo"
                          onClick={() => photoRef.current?.click()}
                        >
                          <ImagePlus size={23} />
                          <span>添加你的照片</span>
                          <small>只保存在本地</small>
                        </button>
                      )}
                      <input
                        ref={photoRef}
                        type="file"
                        hidden
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (
                            file.size > 1024 * 1024 ||
                            !["image/png", "image/jpeg", "image/webp"].includes(
                              file.type,
                            )
                          ) {
                            notice("请使用 1 MB 以内的 PNG、JPG 或 WebP 图片");
                            e.target.value = "";
                            return;
                          }
                          const reader = new FileReader();
                          reader.onload = () =>
                            setAppearance({ photo: String(reader.result) });
                          reader.readAsDataURL(file);
                          e.target.value = "";
                        }}
                      />
                    </div>
                  )}
                  {resume.plugins.includes("css") && (
                    <label className="setting-field">
                      自定义 CSS
                      <textarea
                        aria-label="自定义 CSS"
                        rows={7}
                        value={appearance.css}
                        maxLength={5000}
                        onChange={(e) => setAppearance({ css: e.target.value })}
                        placeholder={"h2 { letter-spacing: 2px; }"}
                      />
                      <small>
                        仅支持普通选择器和声明，自动限定在简历内容内。
                      </small>
                    </label>
                  )}
                  <button
                    className="reset-style"
                    onClick={() =>
                      setAppearance({
                        ...defaultAppearance,
                        photo: appearance.photo,
                      })
                    }
                  >
                    <Undo2 size={13} /> 恢复默认排版
                  </button>
                </>
              ) : (
                <>
                  <div className="settings-section-title">
                    <h3>需要的，才留下。</h3>
                    <p>按你的习惯，整理编辑空间。</p>
                  </div>
                  {pluginInfo.map(([value, name, description]) => (
                    <label className="plugin-option" key={value}>
                      <span>
                        <b>{name}</b>
                        <small>{description}</small>
                      </span>
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label={name}
                        checked={resume.plugins.includes(value)}
                        onChange={(e) =>
                          updateResume(id, {
                            plugins: e.target.checked
                              ? [...resume.plugins, value]
                              : resume.plugins.filter((p) => p !== value),
                          })
                        }
                      />
                    </label>
                  ))}
                  <p className="settings-footnote">
                    翻译与 AI
                    润色暂未接入。这里的纠错使用本地规则，不发送你的内容。
                  </p>
                </>
              )}
            </div>
            <div className="settings-bottom">
              <img src="/brand/mark.png" alt="" /> 用心表达，自有回响。
            </div>
          </aside>
        )}
      </div>
      <input
        ref={importRef}
        type="file"
        accept=".md,.markdown"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            if (file.size > 600000) throw Error("文件过大");
            const text = await file.text();
            if (text.length > 150000) throw Error("简历内容最多 150,000 字符");
            saveVersion(id, "导入前备份");
            sourceChange(text);
            notice("已导入，原内容已保存为历史版本");
          } catch (error) {
            notice(error instanceof Error ? error.message : "导入失败");
          }
          e.target.value = "";
        }}
      />
      <Dialog
        open={modal === "export"}
        onClose={() => {
          if (!busy) setModal(null);
        }}
        title="认真准备，现在出发。"
        description="选择适合投递的格式，把你的经历交到对的人手中。"
      >
        <div className="export-format-grid">
          {[
            ["pdf", "PDF 文档", FileText, "适合正式投递"],
            ["png", "高清长图", ImagePlus, "适合快速预览"],
            ["md", "Markdown", FileCode2, "保留完整源码"],
          ].map(([value, label, Icon, description]) => {
            const I = Icon as typeof FileText;
            return (
              <button
                disabled={busy}
                key={String(value)}
                className={format === value ? "active" : ""}
                onClick={() => setFormat(value as typeof format)}
              >
                <I size={26} />
                <b>{String(label)}</b>
                <small>{String(description)}</small>
                {format === value && <CheckCircle2 size={15} />}
              </button>
            );
          })}
        </div>
        <div className="export-summary">
          <span>文件名称</span>
          <b>
            {resume.title}.{format}
          </b>
          <span>页面规格</span>
          <b>A4 · {Math.max(1, Math.ceil(paperHeight / 1123))} 页</b>
        </div>
        <p className="export-note">
          PDF 使用高清图片保留版式。需要可选中文字的
          PDF，请使用浏览器打印并选择“另存为
          PDF”。外部图片需允许跨域才能生成图片与 PDF。
        </p>
        <div className="dialog-actions">
          <Button
            variant="outline"
            isDisabled={busy}
            onPress={() => window.print()}
          >
            <Printer size={15} /> 浏览器打印
          </Button>
          <Button isDisabled={busy} className="primary-btn" onPress={doExport}>
            <Download size={16} />
            {busy ? "正在生成…" : "导出并下载"}
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={modal === "history"}
        onClose={() => setModal(null)}
        title="每一次修改，都有迹可循。"
        description="保留最近 30 个版本；恢复前会备份当前内容。"
        wide
      >
        <div className="history-layout">
          <div className="history-list">
            <Button
              variant="outline"
              onPress={() => {
                saveVersion(id);
                notice("当前版本已保存");
              }}
            >
              <Plus size={14} /> 保存当前版本
            </Button>
            {!history.length && (
              <p className="muted">还没有历史版本。保存一次，留下这个起点。</p>
            )}
            {history.map((s) => (
              <button
                className={s.id === snapshotId ? "active" : ""}
                key={s.id}
                onClick={() => setSnapshotId(s.id)}
              >
                <History size={15} />
                <span>
                  <b>{s.label}</b>
                  <small>{dayjs(s.savedAt).format("MM.DD HH:mm:ss")}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="history-preview">
            {selectedSnapshot ? (
              <>
                <h4>{selectedSnapshot.resume.title}</h4>
                <pre>{selectedSnapshot.resume.markdown}</pre>
                <Button
                  className="primary-btn"
                  onPress={() => {
                    restoreVersion(id, selectedSnapshot);
                    setModal(null);
                    notice("历史版本已恢复，原内容已备份");
                  }}
                >
                  恢复此版本
                </Button>
              </>
            ) : (
              <div className="empty-state">
                <History size={28} />
                <p>选择一个版本查看内容</p>
              </div>
            )}
          </div>
        </div>
      </Dialog>
      <Dialog
        open={modal === "check"}
        onClose={() => setModal(null)}
        title="投递前，再检查一遍。"
        description="本地规则检查常见错字与技术名词，不等同于全面校对。"
      >
        <div className="check-result">
          {issues.length ? (
            <>
              <div className="check-result-title">
                <AlertCircle size={21} />
                <b>发现 {issues.length} 处可以改进的表达</b>
              </div>
              {issues.map((issue) => (
                <div className="issue-row" key={issue.index}>
                  <span>
                    <del>{issue.text}</del>
                    <ArrowUpRight size={13} />
                    <b>{issue.suggestion}</b>
                    <small>{issue.reason}</small>
                  </span>
                </div>
              ))}
              <Button
                className="primary-btn"
                onPress={() => {
                  saveVersion(id, "纠错前备份");
                  change(fixIssues(markdown));
                  notice("已修正常见错误，原内容已备份");
                }}
              >
                修正全部 {issues.length} 处
              </Button>
            </>
          ) : (
            <div className="check-ok">
              <CheckCircle2 size={38} />
              <h3>没有发现规则范围内的问题</h3>
              <p>投递前，仍建议再人工通读一次。</p>
            </div>
          )}
          {hints.length > 0 && (
            <div className="writing-hints">
              <h4>
                <Sparkles size={15} /> 内容小建议
              </h4>
              {hints.map((h) => (
                <p key={h}>{h}</p>
              ))}
            </div>
          )}
        </div>
      </Dialog>
      <Dialog
        open={modal === "icons"}
        onClose={() => setModal(null)}
        title="给信息，一个小小的标记。"
        description="点击插入当前位置，也可以直接在源码中输入 icon:名称。"
      >
        <label className="search-field">
          <Search size={15} />
          <input
            aria-label="搜索图标"
            placeholder="搜索 email、phone、github…"
            value={iconSearch}
            onChange={(e) => setIconSearch(e.target.value)}
          />
        </label>
        <div className="icon-library">
          {Object.entries(iconSymbols)
            .filter(([name]) => name.includes(iconSearch.toLowerCase()))
            .map(([name, symbol]) => (
              <button
                key={name}
                onClick={() => {
                  insertText(`icon:${name} `);
                  setModal(null);
                  notice("图标已插入");
                }}
              >
                <span>{symbol}</span>
                <small>{name}</small>
              </button>
            ))}
        </div>
      </Dialog>
    </div>
  );
}
