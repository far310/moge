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
import { createResume, librarySchema, fileName } from "@/features/resume/model/model";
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
  const rows = useMemo(
    () =>
      [...(docs.data || [])]
        .filter((d) =>
          d.resume.title.toLowerCase().includes(search.trim().toLowerCase()),
        )
        .sort((a, b) =>
          sort === "name"
            ? a.resume.title.localeCompare(b.resume.title)
            : +new Date(b.updatedAt) - +new Date(a.updatedAt),
        ),
    [docs.data, search, sort],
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
            <span className="workspace-eyebrow">
              每一份准备，都在靠近新的可能
            </span>
            <h1>我的简历</h1>
            <p>专注写好经历，墨格为你保存每一步。</p>
          </div>
          <div className="mg-dashboard-actions">
            {u && (
              <Button variant="outline" onPress={() => input.current?.click()}>
                <Upload size={15} />
                导入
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
        {!hydrated || session.isPending ? (
          <div
            className="empty-state"
            aria-label="正在读取账号"
            aria-busy="true"
          />
        ) : !u ? (
          <>
            <section className="workspace-welcome">
              <div className="workspace-welcome-copy">
                <span className="workspace-card-kicker">
                  <span /> YOUR NEXT CHAPTER
                </span>
                <h2>
                  好好表达，
                  <br />
                  让下一步更从容。
                </h2>
                <p>
                  连接钱包，开启你的云端创作空间。
                  <br />
                  从第一行经历，到最后一次打磨，都安心保存。
                </p>
                <WalletControl />
              </div>
              <div className="workspace-paper-art" aria-hidden="true">
                <div className="workspace-paper-sheet">
                  <span>MOGE / RESUME</span>
                  <b>你的名字</b>
                  <small>每一段经历，都有自己的分量。</small>
                  <i />
                  <i />
                  <i />
                  <em>工作经历</em>
                  <i />
                  <i />
                  <i />
                  <em>教育背景</em>
                  <i />
                  <i />
                </div>
                <span className="workspace-paper-note">
                  从一张纸，走向更大的世界。
                </span>
              </div>
            </section>
            <div className="workspace-onboarding-links">
              <Link href="/templates">
                <LayoutTemplate size={20} />
                <span>
                  <b>从喜欢的模板开始</b>
                  <small>找到适合你的表达方式</small>
                </span>
                <ArrowUpRight size={18} />
              </Link>
              <Link href="/help">
                <FileText size={20} />
                <span>
                  <b>第一次使用墨格？</b>
                  <small>看看如何写出一份好简历</small>
                </span>
                <ArrowUpRight size={18} />
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="workspace-launch-grid">
              {latest ? (
                <Link
                  href={"/editor-v2/" + latest.id}
                  className="workspace-continue-card"
                >
                  <div>
                    <span className="workspace-card-kicker">
                      <Clock3 size={13} /> 接着上次的灵感
                    </span>
                    <h2>{latest.resume.title}</h2>
                    <p>
                      {dayjs(latest.updatedAt).format("MM月DD日 HH:mm")} 更新 ·
                      第 {latest.revision} 版
                    </p>
                    <span className="workspace-continue-action">
                      继续编辑 <ArrowRight size={16} />
                    </span>
                  </div>
                  <span className="workspace-document-icon" aria-hidden="true">
                    <FileText size={46} strokeWidth={1} />
                  </span>
                </Link>
              ) : (
                <section className="workspace-continue-card">
                  <div>
                    <span className="workspace-card-kicker">A FRESH START</span>
                    <h2>下一段故事，从这里开始。</h2>
                    <p>用一份认真准备的简历，打开新的可能。</p>
                    <span className="workspace-continue-action">
                      <Cloud size={14} /> 创作与修改，都会同步到云端
                    </span>
                  </div>
                  <span className="workspace-document-icon" aria-hidden="true">
                    <FileText size={46} strokeWidth={1} />
                  </span>
                </section>
              )}
              <Link href="/templates" className="workspace-discover-card">
                <LayoutTemplate size={24} strokeWidth={1.4} />
                <span className="workspace-card-kicker">一点新的灵感</span>
                <h2>
                  好的内容，
                  <br />
                  也需要合适的留白。
                </h2>
                <span>
                  探索模板中心 <ArrowUpRight size={16} />
                </span>
              </Link>
            </div>
            <div className="library-toolbar">
              <div className="mg-library-label">
                全部简历 <span>{docs.data?.length ?? "—"}</span>
              </div>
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
            </div>
            {docs.error ? (
              <div className="platform-panel" role="alert">
                <p>{docs.error.message}</p>
                <Button variant="outline" onPress={() => void docs.refetch()}>
                  重新加载
                </Button>
              </div>
            ) : docs.isPending ? (
              <div className="resume-grid">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="community-skeleton" />
                ))}
              </div>
            ) : !rows.length ? (
              <section className="empty-state">
                <FileText size={32} />
                <h2>{search ? "没有找到匹配的简历" : "开始你的下一份简历"}</h2>
                <p>新建一份，或到模板中心找一点灵感。</p>
                <Button
                  variant="outline"
                  onPress={() => (search ? setSearch("") : setCreate(true))}
                >
                  {search ? "清除搜索" : "新建简历"}
                </Button>
              </section>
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
                    <Link
                      href={"/editor-v2/" + d.id}
                      className="resume-card-preview"
                      aria-label={"编辑 " + d.resume.title}
                    >
                      <div className="resume-card-scale">
                        <ResumePaper
                          markdown={d.resume.markdown}
                          appearance={d.resume.appearance}
                          compact
                        />
                      </div>
                      <div className="edit-overlay">
                        <Pencil size={15} />
                        继续编辑
                      </div>
                    </Link>
                    <div className="resume-card-info">
                      <Link href={"/editor-v2/" + d.id}>
                        <h3>{d.resume.title}</h3>
                        <p>
                          <span className="resume-cloud-dot" />
                          {dayjs(d.updatedAt).format("MM月DD日 HH:mm")} 更新
                        </p>
                      </Link>
                      {actions(d)}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <CreateDialog open={create} onClose={() => setCreate(false)} />
      <Dialog
        open={!!rename}
        onClose={() => !busy && setRename(null)}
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
