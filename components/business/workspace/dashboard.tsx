"use client";
import { useState, useRef, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Dropdown, Label, TextField, Input } from "@heroui/react";
import {
  Plus,
  LayoutGrid,
  List,
  Upload,
  Download,
  MoreHorizontal,
  Copy,
  Trash2,
  Pencil,
  FileText,
  Cloud,
  ArrowUpRight,
  ArrowRight,
  Clock3,
  LayoutTemplate,
  CircleHelp,
  LockKeyhole,
} from "lucide-react";
import dayjs from "dayjs";
import { CreateDialog } from "./create-dialog";
import { Dialog } from "@/components/ui/overlay/dialog";
import { ResumePaper } from "../resume/resume-paper";
import { LibrarySearch } from "@/components/ui/forms/library-search";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import { DataGrid } from "@/components/ui/table/data-grid";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import {
  createResume,
  librarySchema,
  fileName,
} from "@/features/resume/model/model";
import type { Resume, Snapshot } from "@/types/business/resume/model";
import { downloadFile } from "@/lib/browser/download-file";
import { WalletControl } from "../account/wallet/wallet";
import { useNotice } from "@/components/common/feedback/notice-provider";
export type CloudRow = {
  id: string;
  resume: Resume;
  revision: number;
  updatedAt: string;
  sourceKind?: string;
};
type ImportItem = {
  resume: Resume;
  history: Snapshot[];
  status: string;
  error?: string;
  cloud?: Resume;
  cloudId?: string;
};
/** 展示当前账号的云端简历与管理操作，并为访客提供登录入口。 */
export function Dashboard() {
  const session = useSession(),
    u = session.data?.user,
    client = useQueryClient(),
    router = useRouter(),
    notice = useNotice();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  const docs = useQuery({
    queryKey: ["private-cloud", u?.id],
    queryFn: () => api<CloudRow[]>("resumes"),
    enabled: !!u,
    staleTime: 0,
    retry: false,
  });
  const [create, setCreate] = useState(false),
    [view, setView] = useState("grid"),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("updated"),
    [rename, setRename] = useState<CloudRow | null>(null),
    [name, setName] = useState(""),
    [deleting, setDeleting] = useState<CloudRow | null>(null),
    [busy, setBusy] = useState(false),
    [imports, setImports] = useState<ImportItem[]>([]),
    [importOpen, setImportOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    actionIds = useRef(new Map<string, string>()),
    importsRef = useRef<ImportItem[]>([]);
  const query = search.trim();
  const rows = useMemo(
    () =>
      [...(docs.data || [])]
        .filter((d) =>
          d.resume.title.toLowerCase().includes(query.toLowerCase()),
        )
        .sort((a, b) =>
          sort === "name"
            ? a.resume.title.localeCompare(b.resume.title)
            : +new Date(b.updatedAt) - +new Date(a.updatedAt),
        ),
    [docs.data, query, sort],
  );
  const latest = useMemo(
    () =>
      [...(docs.data || [])].sort(
        (a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt),
      )[0],
    [docs.data],
  );
  const refresh = () =>
    Promise.all([
      docs.refetch(),
      client.invalidateQueries({ queryKey: ["private-account", u?.id] }),
    ]);
  function requestId(key: string) {
    if (!actionIds.current.has(key))
      actionIds.current.set(key, crypto.randomUUID());
    return actionIds.current.get(key)!;
  }
  async function act(d: CloudRow, key: string) {
    if (busy) return;
    if (key === "rename") {
      setRename(d);
      setName(d.resume.title);
      return;
    }
    if (key === "delete") {
      setDeleting(d);
      return;
    }
    if (key === "publish") {
      router.push("/my-templates/new?source=" + d.id);
      return;
    }
    setBusy(true);
    try {
      if (key === "copy") {
        const r = await api<{ id: string }>(
          "resumes/" + d.id + "/duplicate",
          "POST",
          { requestId: requestId("copy:" + d.id) },
        );
        actionIds.current.delete("copy:" + d.id);
        router.push("/editor-v2/" + r.id);
      }
      if (key === "download") {
        const r = await api<{ resume: Resume }>("resumes/" + d.id);
        downloadFile(
          r.resume.markdown,
          fileName(r.resume.title) + ".md",
          "text/markdown",
        );
      }
      if (key === "save") {
        await api("resumes/" + d.id + "/history", "POST");
        notice("已保存云端历史版本");
      }
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function actions(d: CloudRow) {
    return (
      <Dropdown>
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          aria-label={"操作 " + d.resume.title}
          isDisabled={busy}
        >
          <MoreHorizontal size={18} />
        </Button>
        <Dropdown.Popover className="studio-popover">
          <Dropdown.Menu
            aria-label="简历操作"
            onAction={(key) => void act(d, String(key))}
          >
            <Dropdown.Item id="rename" textValue="重命名">
              <Pencil size={15} />
              <Label>重命名</Label>
            </Dropdown.Item>
            <Dropdown.Item id="copy" textValue="复制简历">
              <Copy size={15} />
              <Label>复制简历</Label>
            </Dropdown.Item>
            <Dropdown.Item id="download" textValue="下载 Markdown">
              <Download size={15} />
              <Label>下载 Markdown</Label>
            </Dropdown.Item>
            <Dropdown.Item id="save" textValue="保存版本">
              <Cloud size={15} />
              <Label>保存云端版本</Label>
            </Dropdown.Item>
            <Dropdown.Item id="publish" textValue="转为原创模板">
              <LayoutGrid size={15} />
              <Label>转为原创模板</Label>
            </Dropdown.Item>
            <Dropdown.Item id="delete" textValue="删除简历" variant="danger">
              <Trash2 size={15} />
              <Label>删除简历</Label>
            </Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    );
  }
  async function loadFile(file: File) {
    try {
      if (file.size > 25 * 1024 * 1024) throw Error("导入文件最多25MB");
      const raw = await file.text();
      let items: ImportItem[];
      if (file.name.toLowerCase().endsWith(".json")) {
        const l = librarySchema.parse(JSON.parse(raw));
        items = l.resumes.map((resume) => ({
          resume,
          history: (l.history[resume.id] || []).slice(0, 30),
          status: "待导入",
        }));
      } else {
        if (raw.length > 150000) throw Error("Markdown最多150,000字符");
        items = [
          {
            resume: createResume(undefined, raw),
            history: [],
            status: "待导入",
          },
        ];
      }
      importsRef.current = items;
      setImports(items);
      setImportOpen(true);
    } catch (e) {
      notice((e as Error).message);
    }
  }
  async function importOne(
    index: number,
    choice: "inspect" | "copy" | "replace" | "skip",
  ) {
    const item = importsRef.current[index];
    try {
      const r = await api<{ status: string; id?: string; cloud?: Resume }>(
        "claims",
        "POST",
        { resume: item.resume, history: item.history, choice },
      );
      if (r.status === "ready") return importOne(index, "copy");
      const updated = {
        ...item,
        status:
          r.status === "conflict"
            ? "需处理冲突"
            : r.status === "skipped"
              ? "已跳过"
              : "已完成",
        error: undefined,
        cloud: r.cloud,
        cloudId: r.id,
      };
      importsRef.current = importsRef.current.map((x, i) =>
        i === index ? updated : x,
      );
      setImports([...importsRef.current]);
    } catch (e) {
      importsRef.current = importsRef.current.map((x, i) =>
        i === index ? { ...x, status: "失败", error: (e as Error).message } : x,
      );
      setImports([...importsRef.current]);
    }
  }
  async function runImport() {
    if (busy) return;
    setBusy(true);
    try {
      for (let i = 0; i < importsRef.current.length; i++)
        if (["待导入", "失败"].includes(importsRef.current[i].status))
          await importOne(i, "inspect");
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="dashboard page-content">
        <div className="page-heading">
          <div>
            <h1>我的简历</h1>
            <p>在云端管理简历，随时接着写。</p>
          </div>
          <div className="mg-dashboard-actions">
            {u && (
              <Button variant="outline" onPress={() => input.current?.click()}>
                <Upload size={15} />
                导入简历
              </Button>
            )}
            <Button onPress={() => setCreate(true)}>
              <Plus size={17} />
              新建简历
            </Button>
          </div>
        </div>
        <input
          ref={input}
          type="file"
          accept=".md,.markdown,.json"
          hidden
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) void loadFile(f);
            e.currentTarget.value = "";
          }}
        />
        {/* 会话与简历库加载时保留首屏结构，避免短暂显示访客或空库。 */}
        {!hydrated || session.isPending || (u && docs.isPending) ? (
          <div className="workspace-dashboard-loading" role="status">
            <span className="sr-only">正在加载简历工作台</span>
            <div aria-hidden="true" />
            <div aria-hidden="true" />
          </div>
        ) : (
          <div className="workspace-launch-grid">
            {latest ? (
              <section className="workspace-focus" aria-label="最近编辑">
                <div className="workspace-focus-copy">
                  <span className="workspace-focus-label">
                    <Clock3 size={15} /> 最近编辑
                  </span>
                  <h2 title={latest.resume.title}>{latest.resume.title}</h2>
                  <p>
                    {dayjs(latest.updatedAt).format("MM月DD日 HH:mm")} 更新 · 第{" "}
                    {latest.revision} 版
                  </p>
                  <Link
                    className="workspace-focus-action"
                    href={"/editor-v2/" + latest.id}
                  >
                    继续编辑 <ArrowRight size={16} />
                  </Link>
                </div>
                <div className="workspace-focus-art" aria-hidden="true" inert>
                  <div className="workspace-focus-paper">
                    <ResumePaper
                      markdown={latest.resume.markdown}
                      appearance={latest.resume.appearance}
                      compact
                    />
                  </div>
                </div>
              </section>
            ) : (
              <section
                className="workspace-focus workspace-focus-start"
                aria-label={u ? "开始准备简历" : "云端简历空间"}
              >
                <div className="workspace-focus-copy">
                  <span className="workspace-focus-label">
                    <Cloud size={16} /> 云端简历空间
                  </span>
                  <h2>
                    {u && docs.isSuccess
                      ? "从第一份简历开始"
                      : "把经历，写成一张能投的纸"}
                  </h2>
                  <p>
                    {u
                      ? "从示例内容或空白纸面开始，边写边预览。"
                      : "连接钱包登录，即可创建和管理云端简历。"}
                  </p>
                  {!u && <WalletControl />}
                </div>
              </section>
            )}
            <aside className="workspace-shortcuts" aria-label="创作资源">
              <Link href="/templates">
                <span className="workspace-shortcut-icon">
                  <LayoutTemplate size={21} />
                </span>
                <span>
                  <strong>模板中心</strong>
                  <small>挑选适合目标岗位的版式</small>
                </span>
                <ArrowUpRight size={17} />
              </Link>
              <Link href="/help">
                <span className="workspace-shortcut-icon">
                  <CircleHelp size={21} />
                </span>
                <span>
                  <strong>使用指南</strong>
                  <small>了解编辑、导出和分享</small>
                </span>
                <ArrowUpRight size={17} />
              </Link>
            </aside>
          </div>
        )}
        {hydrated && u && !docs.isPending && (
          <section
            className="workspace-library"
            aria-labelledby="workspace-library-title"
          >
            <div className="library-toolbar">
              <div className="mg-library-label">
                <h2 id="workspace-library-title">全部简历</h2>
                {docs.data && (
                  <span aria-label={`共 ${docs.data.length} 份`}>
                    {docs.data.length}
                  </span>
                )}
              </div>
              {!!docs.data?.length && (
                <div className="library-tools">
                  <LibrarySearch
                    label="搜索简历"
                    placeholder="搜索简历…"
                    value={search}
                    onChange={setSearch}
                  />
                  <StudioSelect
                    label="简历排序"
                    value={sort}
                    onChange={setSort}
                    options={[
                      { id: "updated", label: "最近更新" },
                      { id: "name", label: "名称排序" },
                    ]}
                  />
                  <StudioSegments
                    label="简历视图"
                    value={view}
                    onChange={setView}
                    options={[
                      {
                        id: "grid",
                        label: "卡片视图",
                        icon: <LayoutGrid size={16} />,
                        iconOnly: true,
                      },
                      {
                        id: "list",
                        label: "列表视图",
                        icon: <List size={16} />,
                        iconOnly: true,
                      },
                    ]}
                  />
                </div>
              )}
            </div>
            {docs.error ? (
              <div className="platform-panel" role="alert">
                <p>{docs.error.message}</p>
                <Button variant="outline" onPress={() => void docs.refetch()}>
                  重新加载
                </Button>
              </div>
            ) : !rows.length ? (
              <div className="empty-state">
                <span className="workspace-empty-icon">
                  <FileText size={23} />
                </span>
                <h3>{query ? "没有找到匹配的简历" : "还没有云端简历"}</h3>
                <p>
                  {query
                    ? `试试其他关键词，或清除「${query}」。`
                    : "新建或导入后，简历会出现在这里。"}
                </p>
                {query && (
                  <Button variant="outline" onPress={() => setSearch("")}>
                    清除搜索
                  </Button>
                )}
              </div>
            ) : view === "list" ? (
              <DataGrid
                label="我的云端简历"
                rows={rows}
                columns={[
                  {
                    id: "title",
                    title: "简历名称",
                    rowHeader: true,
                    render: (r) => (
                      <Link className="table-title" href={"/editor-v2/" + r.id}>
                        {r.resume.title}
                      </Link>
                    ),
                  },
                  {
                    id: "updated",
                    title: "最近更新",
                    render: (r) =>
                      dayjs(r.updatedAt).format("YYYY.MM.DD HH:mm"),
                  },
                  {
                    id: "revision",
                    title: "版本",
                    render: (r) => "第 " + r.revision + " 版",
                  },
                  { id: "actions", title: "操作", render: actions },
                ]}
              />
            ) : (
              <div className="resume-grid">
                {rows.map((d) => (
                  <article className="resume-card" key={d.id}>
                    <div className="resume-card-preview">
                      {/* 预览里的 Markdown 链接与进入编辑器的链接互为独立节点。 */}
                      <div
                        className="resume-card-scale"
                        aria-hidden="true"
                        inert
                      >
                        <ResumePaper
                          markdown={d.resume.markdown}
                          appearance={d.resume.appearance}
                          compact
                        />
                      </div>
                      <Link
                        href={"/editor-v2/" + d.id}
                        className="resume-card-preview-link"
                        aria-label={"编辑 " + d.resume.title}
                      >
                        <span className="edit-overlay">
                          <Pencil size={15} />
                          继续编辑
                        </span>
                      </Link>
                    </div>
                    <div className="resume-card-info">
                      <Link href={"/editor-v2/" + d.id}>
                        <h3>{d.resume.title}</h3>
                        <p>
                          <Cloud size={13} aria-hidden="true" />
                          {dayjs(d.updatedAt).format("MM月DD日 HH:mm")} 更新
                        </p>
                      </Link>
                      {actions(d)}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {!hydrated || session.isPending || session.isError || u ? null : (
          <section
            className="workspace-library"
            aria-labelledby="workspace-guest-title"
          >
            <div className="mg-library-label">
              <h2 id="workspace-guest-title">全部简历</h2>
            </div>
            <div className="empty-state">
              <span className="workspace-empty-icon">
                <LockKeyhole size={22} />
              </span>
              <h3>登录后查看简历</h3>
              <p>云端简历仅在你的账号下显示。</p>
            </div>
          </section>
        )}
      </div>
      <CreateDialog open={create} onClose={() => setCreate(false)} />
      <Dialog
        open={!!rename}
        onClose={() => !busy && setRename(null)}
        className="workspace-resume-dialog"
        title="重命名简历"
      >
        <form
          className="form-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!rename || busy) return;
            setBusy(true);
            try {
              await api("resumes/" + rename.id + "/rename", "PATCH", {
                title: name,
              });
              setRename(null);
              await refresh();
            } catch (e) {
              notice((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <TextField value={name} onChange={setName}>
            <Label>简历名称</Label>
            <Input autoFocus maxLength={80} />
          </TextField>
          <Button type="submit" isPending={busy} isDisabled={!name.trim()}>
            保存名称
          </Button>
        </form>
      </Dialog>
      <Dialog
        open={!!deleting}
        onClose={() => !busy && setDeleting(null)}
        className="workspace-resume-dialog"
        title="删除云端简历？"
        description="删除后分享停止访问，历史版本不再可用，请先导出需要保留的内容。"
      >
        <p>{deleting?.resume.title}</p>
        <div className="dialog-actions">
          <Button variant="outline" onPress={() => setDeleting(null)}>
            取消
          </Button>
          <Button
            variant="danger"
            isPending={busy}
            onPress={async () => {
              if (!deleting || busy) return;
              setBusy(true);
              try {
                await api("resumes/" + deleting.id, "DELETE");
                setDeleting(null);
                await refresh();
              } catch (e) {
                notice((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            确认删除
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={importOpen}
        onClose={() => !busy && setImportOpen(false)}
        className="workspace-resume-dialog"
        title="导入到云端"
        description="按条目导入；失败可以重试，已完成的条目不会重复创建。"
      >
        <div className="form-stack">
          {imports.map((item, i) => (
            <div className="community-import-row" key={item.resume.id}>
              <strong>{item.resume.title}</strong>
              <span>{item.status}</span>
              {item.error && <p role="alert">{item.error}</p>}
              {item.cloud && item.status === "需处理冲突" && (
                <>
                  <div className="compare-grid">
                    <pre>{item.resume.markdown}</pre>
                    <pre>{item.cloud.markdown}</pre>
                  </div>
                  <div className="dialog-actions">
                    {(["copy", "replace", "skip"] as const).map((choice, j) => (
                      <Button
                        key={choice}
                        variant="outline"
                        size="sm"
                        isDisabled={busy}
                        onPress={async () => {
                          setBusy(true);
                          await importOne(i, choice);
                          await refresh();
                          setBusy(false);
                        }}
                      >
                        {["保留两份", "覆盖云端", "跳过"][j]}
                      </Button>
                    ))}
                  </div>
                </>
              )}
              {item.cloudId && item.status === "已完成" && (
                <Link href={"/editor-v2/" + item.cloudId}>打开简历</Link>
              )}
            </div>
          ))}
          <Button
            isPending={busy}
            onPress={runImport}
            isDisabled={
              !imports.some((x) => ["待导入", "失败"].includes(x.status))
            }
          >
            确认导入 / 重试失败项
          </Button>
        </div>
      </Dialog>
    </>
  );
}
