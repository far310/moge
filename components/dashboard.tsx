"use client";
import { useState, useRef, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import dayjs from "dayjs";
import {
  Plus,
  Search,
  LayoutGrid,
  List,
  ArrowUpRight,
  FileText,
  Upload,
  Download,
  MoreHorizontal,
  Copy,
  Trash2,
  Pencil,
  ArrowDownUp,
  ShieldCheck,
  FolderOpen,
  Cloud,
  Crown,
} from "lucide-react";
import { WorkspaceShell } from "./shell";
import { CreateDialog } from "./create-dialog";
import { Dialog } from "./dialog";
import { ResumePaper } from "./resume-paper";
import {
  useLibrary,
  insertResume,
  deleteResume,
  importBackup,
  exportBackup,
  exportOriginalBackup,
  saveVersion,
} from "@/lib/store";
import { createResume, type Resume } from "@/lib/model";
import { useNotice } from "./providers";
export function Dashboard() {
  const { library, ready, recoveryRaw } = useLibrary();
  const router = useRouter();
  const notice = useNotice();
  const [create, setCreate] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState<Resume | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "updatedAt", desc: true },
  ]);
  const inputRef = useRef<HTMLInputElement>(null);
  const data = useMemo(
    () =>
      library.resumes.filter((r) =>
        r.title.toLowerCase().includes(search.toLowerCase()),
      ),
    [library.resumes, search],
  );
  function duplicate(r: Resume) {
    const copy = {
      ...createResume(
        `${r.title.slice(0, 74)} · 副本`,
        r.markdown,
        r.appearance,
      ),
      plugins: [...r.plugins],
    };
    insertResume(copy);
    notice("已创建简历副本");
    setMenu(null);
  }
  const columns = useMemo<ColumnDef<Resume>[]>(
    () => [
      {
        accessorKey: "title",
        header: "简历名称",
        cell: ({ row }) => (
          <Link className="table-title" href={`/editor/${row.original.id}`}>
            <FileText size={18} />
            {row.original.title}
          </Link>
        ),
      },
      {
        accessorKey: "updatedAt",
        header: "最近更新",
        cell: ({ getValue }) =>
          dayjs(getValue<string>()).format("YYYY.MM.DD HH:mm"),
      },
      {
        id: "versions",
        header: "历史版本",
        cell: ({ row }) =>
          `${library.history[row.original.id]?.length || 0} 个版本`,
      },
      {
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <div className="row-actions">
            <button
              aria-label={`复制 ${row.original.title}`}
              onClick={() => duplicate(row.original)}
            >
              <Copy size={16} />
            </button>
            <button
              aria-label={`删除 ${row.original.title}`}
              onClick={() => setDeleting(row.original)}
            >
              <Trash2 size={16} />
            </button>
            <Link
              aria-label={`编辑 ${row.original.title}`}
              href={`/editor/${row.original.id}`}
            >
              <ArrowUpRight size={17} />
            </Link>
          </div>
        ),
      },
    ],
    [library.history],
  );
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  return (
    <WorkspaceShell>
      <div className="dashboard page-content">
        <div className="page-heading">
          <div>
            <div className="eyebrow">YOUR PERSONAL SPACE</div>
            <h1>
              我的简历
              <span className="count-tag">{library.resumes.length}</span>
            </h1>
            <p>每一份认真准备，都在为下一次机会铺路。</p>
          </div>
          <Button className="primary-btn" onPress={() => setCreate(true)}>
            <Plus size={17} /> 新建简历
          </Button>
        </div>
        <div className="welcome-banner">
          <div>
            <span className="banner-label">写下你的下一站</span>
            <h2>让每一段经历，都有恰好的表达。</h2>
            <p>从一份喜欢的模板开始，让好内容遇见好排版。</p>
            <Link href="/templates">
              挑选一个模板 <ArrowRightIcon />
            </Link>
          </div>
          <div className="banner-paper" aria-hidden="true">
            <div>
              <img src="/brand/mark.png" alt="" />
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
            <Sparkle />
          </div>
        </div>
        <section className="dashboard-cloud-entry" aria-label="云端服务">
          <Cloud size={23} aria-hidden="true" />
          <div>
            <h2>把认真准备，带到云端。</h2>
            <p>钱包登录后勾选认领本地简历，分享预览，与伙伴实时协作。</p>
          </div>
          <div className="dashboard-cloud-actions">
            <Link href="/account" className="primary-btn">
              进入云端空间 <ArrowUpRight size={15} />
            </Link>
            <Link href="/vip">
              <Crown size={15} /> 永久 VIP
            </Link>
          </div>
        </section>
        <div className="library-toolbar">
          <div className="library-tabs">
            <button className="active">
              全部简历 <span>{library.resumes.length}</span>
            </button>
          </div>
          <div className="library-tools">
            <label className="search-field">
              <Search size={16} />
              <input
                aria-label="搜索简历"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索简历…"
              />
            </label>
            <div className="segmented">
              <button
                aria-label="卡片视图"
                aria-pressed={view === "grid"}
                className={view === "grid" ? "active" : ""}
                onClick={() => setView("grid")}
              >
                <LayoutGrid size={16} />
              </button>
              <button
                aria-label="列表视图"
                aria-pressed={view === "list"}
                className={view === "list" ? "active" : ""}
                onClick={() => setView("list")}
              >
                <List size={17} />
              </button>
            </div>
          </div>
        </div>
        <div className="backup-toolbar">
          <span>
            <ShieldCheck size={13} /> 仅保存在当前浏览器
          </span>
          <button onClick={() => inputRef.current?.click()}>
            <Upload size={13} /> 导入 MD / 备份
          </button>
          <button onClick={exportBackup}>
            <Download size={13} /> 下载完整备份
          </button>
          {recoveryRaw && (
            <button onClick={exportOriginalBackup}>
              <Download size={13} /> 下载受保护的原始数据
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".md,.markdown,.json"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                if (file.size > 10 * 1024 * 1024)
                  throw Error("文件不能超过 10MB");
                const raw = await file.text();
                if (file.name.endsWith(".json")) {
                  if (!importBackup(raw))
                    throw Error(
                      "导入内容已载入内存，但浏览器未保存，请先下载备份",
                    );
                  notice("备份已合并，已有简历不会被覆盖");
                } else {
                  if (raw.length > 150000)
                    throw Error("Markdown 最多 150,000 字符");
                  const r = createResume(undefined, raw);
                  insertResume(r);
                  router.push(`/editor/${r.id}`);
                }
              } catch (error) {
                notice(
                  error instanceof Error
                    ? error.message
                    : "导入失败，请检查文件",
                );
              }
              e.target.value = "";
            }}
          />
        </div>
        {!ready ? (
          <div className="empty-state">正在读取你的本地空间…</div>
        ) : view === "list" && data.length ? (
          <div className="table-wrap">
            <table className="resume-table">
              <thead>
                {table.getHeaderGroups().map((g) => (
                  <tr key={g.id}>
                    {g.headers.map((h) => (
                      <th key={h.id}>
                        <button onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(
                            h.column.columnDef.header,
                            h.getContext(),
                          )}
                          {h.column.getCanSort() && <ArrowDownUp size={12} />}
                        </button>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="resume-grid">
            {data
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
              .map((r) => (
                <article className="resume-card" key={r.id}>
                  <Link
                    href={`/editor/${r.id}`}
                    className="resume-card-preview"
                    aria-label={`编辑 ${r.title}`}
                  >
                    <div className="resume-card-scale">
                      <ResumePaper
                        markdown={r.markdown}
                        appearance={r.appearance}
                        compact
                      />
                    </div>
                    <div className="edit-overlay">
                      <Pencil size={15} /> 继续编辑
                    </div>
                  </Link>
                  <div className="resume-card-info">
                    <Link href={`/editor/${r.id}`}>
                      <h3>{r.title}</h3>
                      <p>
                        {dayjs(r.updatedAt).format("MM月DD日 HH:mm")} 更新{" "}
                        <span>· A4</span>
                      </p>
                    </Link>
                    <div className="card-menu-wrap">
                      <button
                        className="icon-button"
                        aria-label={`${r.title}的更多操作`}
                        aria-expanded={menu === r.id}
                        onClick={() => setMenu(menu === r.id ? null : r.id)}
                      >
                        <MoreHorizontal size={20} />
                      </button>
                      {menu === r.id && (
                        <>
                          <button
                            className="menu-dismiss"
                            aria-label="关闭菜单"
                            onClick={() => setMenu(null)}
                          />
                          <div className="card-menu">
                            <button onClick={() => duplicate(r)}>
                              <Copy size={14} /> 复制简历
                            </button>
                            <button
                              onClick={() => {
                                saveVersion(r.id);
                                setMenu(null);
                                notice("已保存历史版本");
                              }}
                            >
                              <FileText size={14} /> 保存版本
                            </button>
                            <button
                              className="danger-text"
                              onClick={() => {
                                setDeleting(r);
                                setMenu(null);
                              }}
                            >
                              <Trash2 size={14} /> 删除简历
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            <button className="new-resume-card" onClick={() => setCreate(true)}>
              <span>
                <Plus size={24} />
              </span>
              <b>
                {library.resumes.length
                  ? "再开启一份可能"
                  : "创建你的第一份简历"}
              </b>
              <small>从空白或示例开始，自由书写</small>
            </button>
          </div>
        )}
        {search && !data.length && (
          <div className="empty-search">
            <FolderOpen size={30} />
            <p>没有找到“{search}”相关简历</p>
            <button className="text-btn" onClick={() => setSearch("")}>
              清除搜索
            </button>
          </div>
        )}
        <p className="dashboard-bottom">
          好简历是一点点打磨出来的。今天，也向前一步。
        </p>
      </div>
      <CreateDialog open={create} onClose={() => setCreate(false)} />
      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="删除这份简历？"
        description="简历与它的历史版本将从当前浏览器移除。建议先下载备份。"
      >
        <p className="delete-name">{deleting?.title}</p>
        <div className="dialog-actions">
          <Button variant="outline" onPress={() => setDeleting(null)}>
            再想一下
          </Button>
          <Button
            variant="danger"
            onPress={() => {
              if (deleting) deleteResume(deleting.id);
              setDeleting(null);
              notice("简历已删除");
            }}
          >
            确认删除
          </Button>
        </div>
      </Dialog>
    </WorkspaceShell>
  );
}
function ArrowRightIcon() {
  return <ArrowUpRight size={16} />;
}
function Sparkle() {
  return <span className="banner-spark">✦</span>;
}
