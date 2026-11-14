"use client";
import { useState, useRef, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Dropdown, Label, Table } from "@heroui/react";
import { LibrarySearch } from "./ui/library-search";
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
  ShieldCheck,
  FolderOpen,
  Cloud,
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
  const recent = [...library.resumes].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  )[0];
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
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              aria-label={`复制 ${row.original.title}`}
              onPress={() => duplicate(row.original)}
            >
              <Copy size={16} />
            </Button>
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              aria-label={`删除 ${row.original.title}`}
              onPress={() => setDeleting(row.original)}
            >
              <Trash2 size={16} />
            </Button>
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
    getRowId: (row) => row.id,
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
        {ready && !library.resumes.length ? (
          <section className="mg-start-panel" aria-label="开始准备简历">
            <div className="mg-start-copy">
              <span>A FRESH PAGE. A NEW CHAPTER.</span>
              <h2>
                下一段故事，
                <br />
                从这一页开始。
              </h2>
              <p>不必从零想起，先给你的经历一个好框架。</p>
              <div>
                <Button className="primary-btn" onPress={() => setCreate(true)}>
                  <Plus size={15} />
                  开始写第一份
                </Button>
                <Link href="/templates">
                  先看看模板 <ArrowUpRight size={14} />
                </Link>
              </div>
            </div>
            <div className="mg-start-steps">
              <div className="mg-start-step">
                <span>01</span>
                <div>
                  <b>选个起点</b>
                  <p>从示例、空白或已有 Markdown 开始</p>
                </div>
              </div>
              <div className="mg-start-step">
                <span>02</span>
                <div>
                  <b>专注表达</b>
                  <p>写下你的经历，排版实时呈现</p>
                </div>
              </div>
              <div className="mg-start-step">
                <span>03</span>
                <div>
                  <b>准备好，出发</b>
                  <p>导出 PDF，或同步云端邀请伙伴打磨</p>
                </div>
              </div>
            </div>
          </section>
        ) : recent ? (
          <section className="mg-return-panel" aria-label="最近编辑">
            <div className="mg-return-icon">
              <FileText size={22} />
            </div>
            <div>
              <small>从上次停下的地方继续</small>
              <h2>{recent.title}</h2>
              <p>
                {dayjs(recent.updatedAt).format("MM月DD日 HH:mm")} 更新 ·
                保存在本地
              </p>
            </div>
            <Link href={`/editor/${recent.id}`}>
              继续编辑 <ArrowUpRight size={16} />
            </Link>
          </section>
        ) : null}
        {library.resumes.length > 0 && (
          <div className="library-toolbar">
            <div className="mg-library-label">
              全部简历 <span>{library.resumes.length}</span>
            </div>
            <div className="library-tools">
              <LibrarySearch
                label="搜索简历"
                placeholder="搜索简历…"
                value={search}
                onChange={setSearch}
              />
              <div
                className="mg-view-switch"
                role="group"
                aria-label="简历视图"
              >
                <Button
                  isIconOnly
                  variant="ghost"
                  size="sm"
                  aria-label="卡片视图"
                  aria-pressed={view === "grid"}
                  onPress={() => setView("grid")}
                >
                  <LayoutGrid size={16} />
                </Button>
                <Button
                  isIconOnly
                  variant="ghost"
                  size="sm"
                  aria-label="列表视图"
                  aria-pressed={view === "list"}
                  onPress={() => setView("list")}
                >
                  <List size={17} />
                </Button>
              </div>
            </div>
          </div>
        )}
        <div className="backup-toolbar">
          <span>
            <ShieldCheck size={13} /> 仅保存在当前浏览器
          </span>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => inputRef.current?.click()}
          >
            <Upload size={13} /> 导入 MD / 备份
          </Button>
          {library.resumes.length > 0 && (
            <Button variant="ghost" size="sm" onPress={exportBackup}>
              <Download size={13} /> 下载完整备份
            </Button>
          )}
          {recoveryRaw && (
            <Button variant="ghost" size="sm" onPress={exportOriginalBackup}>
              <Download size={13} /> 下载受保护的原始数据
            </Button>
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
          <Table className="mg-resume-table">
            <Table.ScrollContainer>
              <Table.Content
                aria-label="我的简历列表"
                sortDescriptor={{
                  column: sorting[0]?.id || "updatedAt",
                  direction: sorting[0]?.desc ? "descending" : "ascending",
                }}
                onSortChange={(d) =>
                  setSorting([
                    {
                      id: String(d.column),
                      desc: d.direction === "descending",
                    },
                  ])
                }
              >
                <Table.Header>
                  {table.getHeaderGroups()[0].headers.map((h) => (
                    <Table.Column
                      key={h.id}
                      id={h.id}
                      isRowHeader={h.id === "title"}
                      allowsSorting={h.column.getCanSort()}
                    >
                      <Table.SortableColumnHeader>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                      </Table.SortableColumnHeader>
                    </Table.Column>
                  ))}
                </Table.Header>
                <Table.Body
                  items={table.getRowModel().rows}
                  dependencies={[library.history]}
                >
                  {(row) => (
                    <Table.Row
                      key={row.original.id}
                      id={row.original.id}
                      textValue={row.original.title}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <Table.Cell key={cell.id}>
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </Table.Cell>
                      ))}
                    </Table.Row>
                  )}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        ) : (
          <div className="resume-grid">
            {[...data]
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
                    <Dropdown>
                      <Button
                        isIconOnly
                        variant="ghost"
                        size="sm"
                        aria-label={`${r.title}的更多操作`}
                      >
                        <MoreHorizontal size={19} />
                      </Button>
                      <Dropdown.Popover>
                        <Dropdown.Menu
                          aria-label="简历操作"
                          onAction={(key) => {
                            if (key === "copy") duplicate(r);
                            if (key === "save") {
                              saveVersion(r.id);
                              notice("已保存历史版本");
                            }
                            if (key === "delete") setDeleting(r);
                          }}
                        >
                          <Dropdown.Item id="copy" textValue="复制简历">
                            <Copy size={15} />
                            <Label>复制简历</Label>
                          </Dropdown.Item>
                          <Dropdown.Item id="save" textValue="保存版本">
                            <FileText size={15} />
                            <Label>保存版本</Label>
                          </Dropdown.Item>
                          <Dropdown.Item
                            id="delete"
                            textValue="删除简历"
                            variant="danger"
                          >
                            <Trash2 size={15} />
                            <Label>删除简历</Label>
                          </Dropdown.Item>
                        </Dropdown.Menu>
                      </Dropdown.Popover>
                    </Dropdown>
                  </div>
                </article>
              ))}
            {library.resumes.length > 0 && !search && (
              <button
                className="new-resume-card"
                onClick={() => setCreate(true)}
              >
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
            )}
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
        <section className="mg-library-cloud" aria-label="云端服务">
          <Cloud size={20} />
          <div>
            <h2>在不同设备继续，也和伙伴一起打磨。</h2>
            <p>钱包登录后，自主选择同步哪些本地简历。</p>
          </div>
          <Link href="/account">
            连接云端空间 <ArrowUpRight size={14} />
          </Link>
        </section>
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
