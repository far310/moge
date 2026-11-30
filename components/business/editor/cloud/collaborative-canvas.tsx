"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { LocalDraft } from "./local-draft";
import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, useEditorState } from "@tiptap/react";
import { Markdown } from "@tiptap/markdown";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { MarkdownImage } from "@/features/editor/content/markdown-image";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { Button } from "@heroui/react";
import {
  ArrowLeft,
  Bold,
  Italic,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Undo2,
  Redo2,
  Code2,
  Download,
  Cloud,
  IdCard,
  Underline,
  Highlighter,
  Strikethrough,
  Quote,
  Code,
  Minus,
  Table,
  Link as LinkIcon,
} from "lucide-react";
import { contentExtensions, markdownManager } from "@/features/editor/collaboration/collaboration-schema";
import { project } from "@/features/editor/collaboration/content";
import type { Resume, Appearance } from "@/types/business/resume/model";
import { themes } from "@/features/resume/config/themes";
import { api } from "@/lib/http/platform-client";
import { sharedResume } from "@/features/sharing/share-assets";
import { downloadFile } from "@/lib/browser/download-file";
import { exportResume } from "@/features/resume/rendering/export";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { DocumentTools } from "./document-tools";
import { AIDialog } from "../assistant/ai-dialog";
import type { DocumentTranslation } from "@/features/resume/translation/translate-document";
import { applyCollaborativeTranslation, remapTranslationAppearance } from "@/features/resume/translation/translation-layout";
import { Dialog } from "@/components/ui/overlay/dialog";
import { SettingSlider } from "@/components/ui/forms/setting-slider";
import { CssSource } from "../shared/css-source";
import type { Join } from "@/types/business/editor/sync";
type Props = {
  id: string;
  share?: string;
  initial: Resume;
  join: Join;
  accessError?: string;
  onExclusive: (v: boolean) => void;
  onRefresh: () => void;
};
type Source = { token: string; resume: Resume };
export default function CollaborativeCanvas(props: Props) {
  const [runtime, setRuntime] = useState<{
    doc: Y.Doc;
    provider: HocuspocusProvider;
  } | null>(null);
  const tokenRef = useRef(props.join.token);
  tokenRef.current = props.join.token;
  useEffect(() => {
    const doc = new Y.Doc();
    const provider = new HocuspocusProvider({
      url: props.join.url,
      name: props.join.room,
      document: doc,
      token: () => tokenRef.current,
    });
    setRuntime({ doc, provider });
    return () => {
      provider.destroy();
      doc.destroy();
    };
  }, [props.join.room, props.join.url]);
  if (!runtime) return <div className="empty-state">正在连接实时协作…</div>;
  return <Session {...props} {...runtime} />;
}
function Session({
  id,
  share,
  initial,
  accessError,
  join,
  onExclusive,
  onRefresh,
  doc,
  provider,
}: Props & { doc: Y.Doc; provider: HocuspocusProvider }) {
  const notice = useNotice(),
    paper = useRef<HTMLDivElement>(null),
    [resume, setResume] = useState(initial),
    [status, setStatus] = useState("connecting"),
    [synced, setSynced] = useState(false),
    [pending, setPending] = useState(true),
    [error, setError] = useState(""),
    [source, setSource] = useState<Source | null>(null),
    [sourceText, setSourceText] = useState(""),
    [busy, setBusy] = useState(false),
    [selection, setSelection] = useState(""),
    [recovery, setRecovery] = useState<Resume | null>(null),
    [sourceRecovery, setSourceRecovery] = useState<Resume | null>(null),
    [linkOpen, setLinkOpen] = useState(false),
    [linkURL, setLinkURL] = useState("");
  const suffix = share ? "?share=" + encodeURIComponent(share) : "",
    draftKey = "moge.cloud-draft." + join.wallet.toLowerCase() + "." + id;
  const published = useQuery({
    queryKey: ["published-themes"],
    queryFn: async () => {
      const r = await fetch("/api/themes");
      if (!r.ok) throw Error("主题服务暂不可用");
      return r.json() as Promise<
        {
          id: string;
          name: string;
          style: Appearance["layout"];
          color: string;
          css: string;
        }[]
      >;
    },
  });
  const availableThemes =
    published.data || themes.map((t) => ({ ...t, css: "" }));
  // 兼容分享资源地址，同时保留 V2 写入的正文图片布局。
  const image = MarkdownImage.extend({
    renderHTML({ HTMLAttributes }) {
      const attrs = { ...HTMLAttributes };
      if (
        share &&
        typeof attrs.src === "string" &&
        attrs.src.startsWith("/api/platform/assets/")
      )
        attrs.src = attrs.src + "?share=" + encodeURIComponent(share);
      return ["img", attrs];
    },
  }).configure({ allowBase64: false });
  const editor = useEditor(
    {
      extensions: [
        ...contentExtensions().filter((x) => x.name !== "image"),
        image,
        Markdown,
        Collaboration.configure({ document: doc, field: "default" }),
        CollaborationCaret.configure({
          provider,
          user: {
            name: join.wallet.slice(0, 6) + "…" + join.wallet.slice(-4),
            color: "#4f5ee8",
          },
        }),
      ],
      immediatelyRender: false,
      editable: false,
      editorProps: {
        attributes: { class: "rich-content", "aria-label": "云端协作简历正文" },
      },
      onSelectionUpdate: ({ editor }) => {
        const { from, to, $from, $to, empty } = editor.state.selection;
        if (empty) {
          setSelection("");
          return;
        }
        // Whole enclosing blocks preserve Markdown marks and make replacement unambiguous.
        const start = $from.depth ? $from.before(1) : from,
          end = $to.depth ? $to.after(1) : to;
        setSelection(
          markdownManager()
            .serialize(editor.state.doc.cut(start, end).toJSON())
            .trim(),
        );
      },
    },
    [doc, provider],
  );
  useEditorState({ editor, selector: (ctx) => ctx.editor?.state });
  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.resume && parsed.unsynced) setRecovery(parsed.resume);
      }
      const sourceSaved = localStorage.getItem(draftKey + ".source");
      if (sourceSaved) setSourceRecovery(JSON.parse(sourceSaved));
    } catch {}
  }, [draftKey]);
  useEffect(() => {
    const render = (_: unknown, origin: unknown) => {
      try {
        const r = project(doc, initial);
        setResume(r);
        if (origin !== provider) {
          localStorage.setItem(
            draftKey,
            JSON.stringify({ resume: r, unsynced: true, epoch: join.epoch }),
          );
        }
      } catch (e) {
        setError((e as Error).message);
      }
    };
    const update = () => {
      try {
        setResume(project(doc, initial));
      } catch {}
    };
    const closed = () => {
      setSynced(false);
      setStatus("disconnected");
    };
    const state = ({ status }: { status: string }) => setStatus(status),
      sync = ({ state }: { state: boolean }) => {
        setSynced(state);
        if (state) update();
      };
    const unsynced = ({ number }: { number: number }) => {
      setPending(number > 0);
      if (number === 0) {
        try {
          const saved = localStorage.getItem(draftKey);
          if (saved) {
            const old = JSON.parse(saved);
            if (old.epoch === join.epoch)
              localStorage.setItem(
                draftKey,
                JSON.stringify({ ...old, unsynced: false }),
              );
          }
        } catch {}
      }
    };
    const stateless = ({ payload }: { payload: string }) => {
      try {
        const data = JSON.parse(payload);
        if (data.error) setError(data.error);
      } catch {}
    };
    doc.on("update", render);
    const rejected = ({ reason }: { reason: string }) => {
      setError(reason || "协作鉴权失败，请重新检查登录与分享权限");
      setSynced(false);
    };
    provider.on("authenticationFailed", rejected);
    provider.on("close", closed);
    provider.on("status", state);
    provider.on("synced", sync);
    provider.on("unsyncedChanges", unsynced);
    provider.on("stateless", stateless);
    setStatus(provider.configuration.websocketProvider.status);
    if (provider.synced) {
      setSynced(true);
      update();
      setPending(provider.hasUnsyncedChanges);
    }
    return () => {
      doc.off("update", render);
      provider.off("authenticationFailed", rejected);
      provider.off("close", closed);
      provider.off("status", state);
      provider.off("synced", sync);
      provider.off("unsyncedChanges", unsynced);
      provider.off("stateless", stateless);
    };
  }, [doc, provider, draftKey, join.epoch, initial]);
  useEffect(() => {
    editor?.setEditable(
      synced && !join.readonly && !source && !error && !accessError,
    );
  }, [editor, synced, join.readonly, source, error, accessError]);
  useEffect(() => {
    if (!source) return;
    const timer = setInterval(() => {
      void api("resumes/" + id + "/lease" + suffix, "PATCH", {
        token: source.token,
      }).catch((e) => setError(e.message));
    }, 30000);
    return () => clearInterval(timer);
  }, [source, id, suffix]);
  function appearance(patch: Partial<Appearance>) {
    if (join.readonly || source || !synced || error || accessError) return;
    doc.transact(() => {
      for (const [key, value] of Object.entries(patch))
        doc.getMap("appearance").set(key, value);
    });
  }
  /** 对协作原稿先备份再提交译文事务，协作期间的版本变化由候选稿再次检查。 */
  async function applyTranslation(translation: DocumentTranslation) {
    if (provider.hasUnsyncedChanges || !translation.matches(editor)) {
      notice("原稿未同步或已变化，请重新翻译后再应用");
      return false;
    }
    await api("resumes/" + id + "/history" + suffix, "POST", { label: "翻译前原稿" });
    const current = project(doc, initial);
    const patch = remapTranslationAppearance(current.markdown, translation.markdown, current.appearance);
    if (provider.hasUnsyncedChanges || !applyCollaborativeTranslation(editor, doc, translation, patch)) {
      notice("原稿未同步或已变化，请重新翻译后再应用");
      return false;
    }
    return true;
  }
  async function beginSource() {
    if (pending) {
      notice("请等待当前改动同步后再进入源码");
      return;
    }
    setBusy(true);
    onExclusive(true);
    try {
      const l = await api<Source>("resumes/" + id + "/lease" + suffix, "POST");
      setSource(l);
      setSourceText(l.resume.markdown);
      setError("");
    } catch (e) {
      onExclusive(false);
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function endSource(save: boolean) {
    if (!source) return;
    setBusy(true);
    try {
      if (save)
        await api("resumes/" + id + "/source" + suffix, "POST", {
          token: source.token,
          resume: { ...source.resume, markdown: sourceText },
        });
      else
        await api("resumes/" + id + "/lease" + suffix, "DELETE", {
          token: source.token,
        });
      localStorage.removeItem(draftKey + ".source");
      setSourceRecovery(null);
      setSource(null);
      setError("");
      onExclusive(false);
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
      notice("保存未完成，源码草稿仍在本机");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!source) return;
    try {
      localStorage.setItem(
        draftKey + ".source",
        JSON.stringify({ ...source.resume, markdown: sourceText }),
      );
    } catch {
      setError("浏览器空间不足，请下载源码草稿");
    }
  }, [source, sourceText, draftKey]);
  async function exportPDF() {
    if (!paper.current) return;
    setBusy(true);
    try {
      await exportResume(
        paper.current.querySelector(".resume-paper") as HTMLElement,
        resume.title,
        "pdf",
      );
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const readonly =
    join.readonly || !!source || !synced || !!error || !!accessError;
  const tools = editor
    ? ([
        [Undo2, "撤销", () => editor.chain().focus().undo().run()],
        [Redo2, "重做", () => editor.chain().focus().redo().run()],
        [
          Heading1,
          "一级标题",
          () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
        ],
        [
          Heading2,
          "二级标题",
          () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
        ],
        [Bold, "加粗", () => editor.chain().focus().toggleBold().run()],
        [Italic, "斜体", () => editor.chain().focus().toggleItalic().run()],
        [
          Underline,
          "下划线",
          () => editor.chain().focus().toggleUnderline().run(),
        ],
        [
          Highlighter,
          "高亮",
          () => editor.chain().focus().toggleHighlight().run(),
        ],
        [
          Strikethrough,
          "删除线",
          () => editor.chain().focus().toggleStrike().run(),
        ],
        [Quote, "引用", () => editor.chain().focus().toggleBlockquote().run()],
        [Code, "行内代码", () => editor.chain().focus().toggleCode().run()],
        [
          Minus,
          "分隔线",
          () => editor.chain().focus().setHorizontalRule().run(),
        ],
        [
          Table,
          "插入表格",
          () =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 2, withHeaderRow: true })
              .run(),
        ],
        [
          LinkIcon,
          "插入链接",
          () => {
            setLinkURL(editor.getAttributes("link").href || "");
            setLinkOpen(true);
          },
        ],
        [
          List,
          "无序列表",
          () => editor.chain().focus().toggleBulletList().run(),
        ],
        [
          ListOrdered,
          "有序列表",
          () => editor.chain().focus().toggleOrderedList().run(),
        ],
      ] as const)
    : [];
  const preview = sharedResume(resume, share);
  return (
    <div className="cloud-editor">
      <header className="cloud-editor-header">
        <Link href="/resumes" aria-label="返回我的简历">
          <ArrowLeft size={20} />
        </Link>
        <div className="cloud-editor-name">
          <input
            aria-label="简历名称"
            value={resume.title}
            maxLength={80}
            disabled={readonly}
            onChange={(e) =>
              doc.getMap("meta").set("title", e.target.value || "未命名简历")
            }
          />
          <small
            className={
              pending || status !== "connected" ? "sync-pending" : "sync-ready"
            }
          >
            <Cloud size={12} />
            {error
              ? "未保存到云端"
              : status !== "connected"
                ? "连接中断 · 本机保留改动"
                : pending
                  ? "正在保存…"
                  : "已保存到云端"}
          </small>
        </div>
        <div className="cloud-editor-actions">
          <LocalDraft
            id={id}
            share={share}
            resume={resume}
            storageKey={draftKey}
            onRefresh={onRefresh}
          />
          {join.owner && <DocumentTools id={id} onRefresh={onRefresh} />}
          <AIDialog
            id={id}
            share={share}
            selection={selection}
            disabled={readonly || pending}
            onRefresh={onRefresh}
            onApplyTranslation={applyTranslation}
          />
          <Button
            size="sm"
            variant="outline"
            isDisabled={busy || pending || readonly}
            onPress={beginSource}
          >
            <Code2 size={14} />
            源码独占
          </Button>
          <Button
            className="primary-btn"
            size="sm"
            isDisabled={busy}
            onPress={exportPDF}
          >
            <Download size={14} />
            PDF
          </Button>
        </div>
      </header>
      {(join.readonly || error || accessError || status !== "connected") && (
        <div className="cloud-alert" role="status">
          {accessError ||
            error ||
            (join.readonly
              ? "另一位编辑者正在独占编辑源码，当前暂时只读。"
              : "连接中断。改动仅保留在本机，尚未同步到云端。")}
          <Button
            variant="ghost"
            size="sm"
            onPress={() =>
              downloadFile(
                source ? sourceText : resume.markdown,
                resume.title + ".md",
              )
            }
          >
            下载本机草稿
          </Button>
          <Button size="sm" variant="ghost" onPress={onRefresh}>
            重新检查
          </Button>
        </div>
      )}
      {recovery && (
        <div className="cloud-alert">
          发现此账号上次未同步的本机草稿。
          <Button
            size="sm"
            variant="outline"
            onPress={() =>
              downloadFile(recovery.markdown, recovery.title + "-未同步.md")
            }
          >
            下载保护副本
          </Button>
          <Button size="sm" variant="ghost" onPress={() => setRecovery(null)}>
            收起
          </Button>
        </div>
      )}
      {sourceRecovery && !source && (
        <div className="cloud-alert">
          发现上次中断的源码草稿。
          <Button
            size="sm"
            variant="outline"
            onPress={() =>
              downloadFile(
                sourceRecovery.markdown,
                sourceRecovery.title + "-源码草稿.md",
              )
            }
          >
            下载源码保护副本
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => setSourceRecovery(null)}
          >
            收起
          </Button>
        </div>
      )}
      <div className="cloud-layout">
        <section className="cloud-writing">
          <div className="rich-toolbar">
            {tools.map(([Icon, label, action]) => (
              <button
                key={label}
                title={label}
                aria-label={label}
                disabled={readonly}
                onMouseDown={(e) => e.preventDefault()}
                onClick={action}
              >
                <Icon size={16} />
              </button>
            ))}
            <label className="cloud-image-upload" title="上传证件照">
              <IdCard size={16} />
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={readonly}
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  try {
                    const form = new FormData();
                    form.set("file", file);
                    const r = await api<{ url: string }>(
                      "resumes/" + id + "/assets" + suffix,
                      "POST",
                      form,
                    );
                    appearance({ photo: r.url });
                  } catch (err) {
                    notice((err as Error).message);
                  } finally {
                    setBusy(false);
                    e.target.value = "";
                  }
                }}
              />
            </label>
          </div>
          <EditorContent editor={editor} />
        </section>
        <aside className="cloud-preview">
          <div className="cloud-appearance">
            <label>
              主题
              <select
                value={resume.appearance.theme}
                disabled={readonly}
                onChange={(e) => {
                  const t = availableThemes.find(
                    (t) => t.id === e.target.value,
                  );
                  if (t)
                    appearance({
                      theme: t.id,
                      layout: t.style as Appearance["layout"],
                      css: t.css,
                      color: t.color,
                    });
                }}
              >
                {!availableThemes.some(
                  (t) => t.id === resume.appearance.theme,
                ) && (
                  <option value={resume.appearance.theme}>当前保留主题</option>
                )}
                {availableThemes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              强调色
              <input
                type="color"
                disabled={readonly}
                value={resume.appearance.color}
                onChange={(e) => appearance({ color: e.target.value })}
              />
            </label>
            <SettingSlider
              label="正文大小"
              min={9}
              max={18}
              step={0.5}
              unit=" px"
              disabled={readonly}
              value={resume.appearance.fontSize}
              onChange={(fontSize) => appearance({ fontSize })}
            />
            <label>
              字体
              <select
                disabled={readonly}
                value={resume.appearance.font}
                onChange={(e) =>
                  appearance({ font: e.target.value as Appearance["font"] })
                }
              >
                <option value="sans">无衬线</option>
                <option value="serif">衬线</option>
                <option value="mono">等宽</option>
              </select>
            </label>
            <SettingSlider
              label="行间距"
              min={1.2}
              max={2.4}
              step={0.05}
              disabled={readonly}
              value={resume.appearance.lineHeight}
              onChange={(lineHeight) => appearance({ lineHeight })}
            />
            <SettingSlider
              label="页面留白"
              min={24}
              max={70}
              step={2}
              unit=" px"
              disabled={readonly}
              value={resume.appearance.pagePadding}
              onChange={(pagePadding) => appearance({ pagePadding })}
            />
            <label className="check-label">
              <input
                type="checkbox"
                disabled={readonly}
                checked={resume.appearance.fit}
                onChange={(e) => appearance({ fit: e.target.checked })}
              />
              单页压缩
            </label>
            <div className="grid w-full min-w-0 gap-1.5">
              <span>自定义 CSS</span>
              {/* 协作外观仍写入同一个 Yjs 文档，连接不可写时允许查看和复制。 */}
              <CssSource
                className="h-28"
                maxLength={12_000}
                readOnly={readonly}
                value={resume.appearance.css}
                onChange={(css) => appearance({ css })}
                onLimit={() => notice("简历 CSS 最多 12,000 字符")}
              />
            </div>
            {resume.appearance.photo && (
              <Button
                variant="ghost"
                size="sm"
                isDisabled={readonly}
                onPress={() => appearance({ photo: "" })}
              >
                移除照片
              </Button>
            )}
          </div>
          <div className="cloud-paper-frame" ref={paper}>
            <ResumePaper
              markdown={preview.markdown}
              appearance={preview.appearance}
            />
          </div>
        </aside>
      </div>
      <Dialog
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        title="编辑链接"
      >
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!editor) return;
            try {
              const u = new URL(linkURL);
              if (!["https:", "http:", "mailto:", "tel:"].includes(u.protocol))
                throw Error();
              editor
                .chain()
                .focus()
                .extendMarkRange("link")
                .setLink({ href: linkURL })
                .run();
              setLinkOpen(false);
            } catch {
              notice("请输入 HTTPS、HTTP、邮箱或电话链接");
            }
          }}
        >
          <label>
            链接地址
            <input
              aria-label="链接地址"
              value={linkURL}
              onChange={(e) => setLinkURL(e.target.value)}
            />
          </label>
          <div className="dialog-actions">
            <Button
              variant="outline"
              onPress={() => {
                editor?.chain().focus().unsetLink().run();
                setLinkOpen(false);
              }}
            >
              移除链接
            </Button>
            <Button type="submit" className="primary-btn">
              应用链接
            </Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={!!source}
        onClose={() => {}}
        title="Markdown 源码独占编辑"
        description="其他协作者暂时只读。保存后恢复共同编辑；原始空格等写法可能被规范化。"
        wide
      >
        <div className="form-stack">
          <label>
            导入 Markdown 文件（保存前可预览源码）
            <input
              type="file"
              accept=".md,.markdown,text/markdown"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 600000) {
                  notice("Markdown 文件过大");
                  return;
                }
                setSourceText(await file.text());
                e.target.value = "";
              }}
            />
          </label>
          <textarea
            aria-label="云端 Markdown 源码"
            className="source-code-field"
            rows={20}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <div className="dialog-actions">
            <Button
              variant="ghost"
              onPress={() =>
                downloadFile(sourceText, resume.title + "-源码草稿.md")
              }
            >
              下载草稿
            </Button>
            <Button
              variant="outline"
              isDisabled={busy}
              onPress={() => endSource(false)}
            >
              放弃并结束独占
            </Button>
            <Button
              className="primary-btn"
              isPending={busy}
              onPress={() => endSource(true)}
            >
              保存并恢复协作
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
