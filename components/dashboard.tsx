"use client";
import { useState, useRef, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Button,
  Dropdown,
  Label,
  Table,
  TextField,
  Input,
  FieldError,
} from "@heroui/react";
import { StudioSelect, StudioSegments } from "./ui/studio-controls";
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
  FolderOpen,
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
  updateResume,
  downloadFile,
} from "@/lib/store";
import { createResume, fileName, type Resume } from "@/lib/model";
import { getPaperSize } from "@/lib/paper";
import { useNotice } from "./providers";
export function Dashboard() {
  const { library, ready, recoveryRaw } = useLibrary();
  const router = useRouter();
  const notice = useNotice();
  const [create, setCreate] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState<Resume | null>(null);
  const [name, setName] = useState("");
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [deleting, setDeleting] = useState<Resume | null>(null);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "updatedAt", desc: true },
  ]);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      const prefs = JSON.parse(
        localStorage.getItem("moge.studio.view") || "null",
      );
      if (prefs?.view === "grid" || prefs?.view === "list") setView(prefs.view);
      if (["title", "updatedAt"].includes(prefs?.sort?.id))
        setSorting([prefs.sort]);
    } catch {
      /* Fall back to the default view. */
    }
    setPreferencesReady(true);
  }, []);
  useEffect(() => {
    if (!preferencesReady) return;
    try {
      localStorage.setItem(
        "moge.studio.view",
        JSON.stringify({ view, sort: sorting[0] }),
      );
    } catch {
      /* Preferences are optional. */
    }
  }, [view, sorting, preferencesReady]);
  const data = useMemo(
    () =>
      library.resumes.filter((r) =>
        r.title.toLowerCase().includes(search.trim().toLowerCase()),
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
    notice(
      insertResume(copy)
        ? "已创建简历副本"
        : "副本暂存于内存，请下载备份后重试保存",
    );
  }
  function actions(r: Resume) {
    return (
      <Dropdown>
        <Button
          isIconOnly
          variant="ghost"
          size="sm"
          aria-label={`${r.title}的更多操作`}
        >
          <MoreHorizontal size={19} />
        </Button>
        <Dropdown.Popover className="studio-popover">
          <Dropdown.Menu
            aria-label="简历操作"
            onAction={(key) => {
              if (key === "rename") {
                setName(r.title);
                setRenaming(r);
              }
              if (key === "copy") duplicate(r);
              if (key === "download")
                downloadFile(r.markdown, `${fileName(r.title)}.md`);
              if (key === "save")
                notice(
                  saveVersion(r.id)
                    ? "已保存历史版本"
                    : "版本保存失败，请下载备份",
                );
              if (key === "delete") setDeleting(r);
            }}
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
              <FileText size={15} />
              <Label>保存版本</Label>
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
  const columns: ColumnDef<Resume>[] = [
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
      cell: ({ row }) => actions(row.original),
    },
  ];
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
            <h1>
              简历工作台
              <span className="count-tag">{library.resumes.length}</span>
            </h1>
            <p>本地自动保存 · 选择一份继续编辑，或创建新的投递版本。</p>
          </div>
          <div className="mg-dashboard-actions">
            {ready && library.resumes.length > 0 && (
              <Dropdown>
                <Button
                  variant="outline"
                  className="mg-data-menu-trigger"
                  aria-label="打开导入与备份菜单"
                >
                  <Upload size={15} /> 导入 / 备份 <MoreHorizontal size={15} />
                </Button>
                <Dropdown.Popover className="studio-popover">
                  <Dropdown.Menu
                    aria-label="导入与备份"
                    onAction={(key) => {
                      if (key === "import") inputRef.current?.click();
                      if (key === "backup") exportBackup();
                      if (key === "raw") exportOriginalBackup();
                    }}
                  >
                    <Dropdown.Item id="import" textValue="导入 MD 或备份">
                      <Upload size={15} />
                      <Label>导入 MD / 备份</Label>
                    </Dropdown.Item>
                    <Dropdown.Item id="backup" textValue="下载完整备份">
                      <Download size={15} />
                      <Label>下载完整备份</Label>
                    </Dropdown.Item>
                    {recoveryRaw && (
                      <Dropdown.Item id="raw" textValue="下载受保护的原始数据">
                        <Download size={15} />
                        <Label>下载受保护的原始数据</Label>
                      </Dropdown.Item>
                    )}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
            )}
            <input
              ref={inputRef}
              type="file"
              accept=".md,.markdown,.json"
              hidden
              onChange={async (e) => {
                const input = e.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                try {
                  if (file.size > 10 * 1024 * 1024)
                    throw Error("文件不能超过 10MB");
                  const raw = await file.text();
                  if (file.name.toLowerCase().endsWith(".json")) {
                    if (!importBackup(raw))
                      throw Error(
                        "导入内容已载入内存，但浏览器未保存，请先下载备份",
                      );
                    notice("备份已合并，已有简历不会被覆盖");
                  } else {
                    if (raw.length > 150000)
                      throw Error("Markdown 最多 150,000 字符");
                    const r = createResume(undefined, raw);
                    if (!insertResume(r))
                      throw Error("导入内容暂存于内存，请下载备份后重试保存");
                    router.push(`/editor/${r.id}`);
                  }
                } catch (error) {
                  notice(
                    error instanceof Error
                      ? error.message
                      : "导入失败，请检查文件",
                  );
                }
                input.value = "";
              }}
            />
            <Button className="primary-btn" onPress={() => setCreate(true)}>
              <Plus size={17} /> 新建简历
            </Button>
          </div>
        </div>
        {ready && !library.resumes.length ? (
          <section className="mg-start-panel" aria-label="开始准备简历">
            <div className="mg-start-copy">
              <span>从一份简历开始</span>
              <h2>把经历整理成清晰、好读的简历。</h2>
              <p>从示例或空白开始，Markdown 与可视化编辑随时切换。</p>
              <div>
                <Button className="primary-btn" onPress={() => setCreate(true)}>
                  <Plus size={15} />
                  新建简历
                </Button>
                <Link href="/templates">
                  浏览模板 <ArrowUpRight size={14} />
                </Link>
              </div>
            </div>
            <div className="mg-start-aside">
              <FileText size={30} aria-hidden="true" />
              <span>本地创作</span>
              <small>无需注册，内容保存在当前浏览器</small>
            </div>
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
              <StudioSelect
                label="简历排序"
                value={
                  (sorting[0]?.id || "updatedAt") +
                  ":" +
                  (sorting[0]?.desc ? "desc" : "asc")
                }
                onChange={(value) => {
                  const [id, direction] = value.split(":");
                  setSorting([{ id, desc: direction === "desc" }]);
                }}
                options={[
                  { id: "updatedAt:desc", label: "最近更新" },
                  { id: "updatedAt:asc", label: "最早更新" },
                  { id: "title:asc", label: "名称 A → Z" },
                  { id: "title:desc", label: "名称 Z → A" },
                ]}
              />
              <StudioSegments
                label="简历视图"
                value={view}
                onChange={setView}
                className="mg-view-switch"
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
                    icon: <List size={17} />,
                    iconOnly: true,
                  },
                ]}
              />
            </div>
          </div>
        )}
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
            {table.getSortedRowModel().rows.map(({ original: r }) => (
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
                      <span>
                        · {getPaperSize(r.appearance.paperSize).label}
                      </span>
                    </p>
                  </Link>
                  {actions(r)}
                </div>
              </article>
            ))}
          </div>
        )}
        {search && !data.length && (
          <div className="empty-search">
            <FolderOpen size={30} />
            <p>没有找到“{search}”相关简历</p>
            <Button variant="ghost" onPress={() => setSearch("")}>
              清除搜索
            </Button>
          </div>
        )}
        <p className="dashboard-bottom">
          好简历是一点点打磨出来的。今天，也向前一步。
        </p>
      </div>
      <CreateDialog open={create} onClose={() => setCreate(false)} />
      <Dialog
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title="重命名简历"
        description="用名称区分不同的投递版本。"
      >
        <form
          className="studio-rename-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!renaming || !name.trim() || name.trim().length > 80) return;
            if (updateResume(renaming.id, { title: name.trim() })) {
              setRenaming(null);
              notice("简历名称已更新");
            } else notice("名称暂存于内存，请下载备份后重试保存");
          }}
        >
          <TextField
            value={name}
            onChange={setName}
            isInvalid={!name.trim() || name.trim().length > 80}
          >
            <Label>简历名称</Label>
            <Input autoFocus maxLength={80} />
            <FieldError>请输入 1–80 个字的名称</FieldError>
          </TextField>
          <div className="dialog-actions">
            <Button variant="outline" onPress={() => setRenaming(null)}>
              取消
            </Button>
            <Button
              type="submit"
              className="primary-btn"
              isDisabled={!name.trim() || name.trim().length > 80}
            >
              保存名称
            </Button>
          </div>
        </form>
      </Dialog>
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
              if (deleting)
                notice(
                  deleteResume(deleting.id)
                    ? "简历已删除"
                    : "删除尚未保存，请下载备份并重试",
                );
              setDeleting(null);
            }}
          >
            确认删除
          </Button>
        </div>
      </Dialog>
    </WorkspaceShell>
  );
}
