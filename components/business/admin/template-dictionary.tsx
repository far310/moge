"use client";

import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, ComboBox, FieldError, Input, Label, ListBox, buttonVariants } from "@heroui/react";
import { ArrowDown, ArrowDownUp, ArrowLeft, ArrowUp, BookOpen, ChevronDown, ChevronRight, Folder, FolderTree, PencilLine, Plus } from "lucide-react";
import { cn } from "cn";
import { Controller, useForm } from "react-hook-form";
import { api } from "@/lib/http/platform-client";
import { LibrarySearch } from "@/components/ui/forms/library-search";
import { DataGrid, type GridColumn, type GridReorderEvent } from "@/components/ui/table/data-grid";
import { templateDictionaryNamespace, type SystemDictionaryEntry, type TemplateDictionaryKind } from "@/features/templates/config/template-dictionary";
import { AdminCheckbox, AdminField, AdminSelect, AdminTextArea } from "./controls";
import { AdminAlert, AdminDialog, Badge, QueryState, useAdminAction } from "./shared";
import styles from "./styles/dictionary.module.css";

/** 兼容模板编辑器使用的旧字典响应。 */
function normalizeDictionaryEntry(value: unknown): SystemDictionaryEntry | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<SystemDictionaryEntry> & { kind?: TemplateDictionaryKind; key?: string };
  if (item.namespace && item.code && item.label) return { namespace: item.namespace, code: item.code, label: item.label, active: item.active !== false, metadata: item.metadata ?? {} };
  if (!item.kind || !item.label) return null;
  return { namespace: templateDictionaryNamespace[item.kind], code: item.key ?? item.label, label: item.label, active: item.active !== false, metadata: {} };
}

/** 查询模板编辑器使用的兼容字典。 */
export function useTemplateDictionary(enabled = true) {
  return useQuery({
    queryKey: ["private-admin-system-dictionary"],
    queryFn: async () => (await api<unknown[]>("admin/dictionary")).flatMap((value) => {
      const item = normalizeDictionaryEntry(value);
      return item ? [item] : [];
    }),
    enabled,
  });
}

const templateLabels = { role: "岗位", category: "分类" } as const;

/** 模板表单中的岗位和分类选择器。 */
export function TemplateDictionaryField({ kind, value, onChange, options, isLoading, error }: {
  kind: TemplateDictionaryKind;
  value: string;
  onChange: (value: string) => void;
  options: SystemDictionaryEntry[];
  isLoading: boolean;
  error?: string;
}) {
  const label = templateLabels[kind];
  // 模板保存显示名称，同名词条共用一个选项。
  const items = [...new Set(options.filter((item) => item.namespace === templateDictionaryNamespace[kind] && item.active).map((item) => item.label))].map((id) => ({ id }));
  const optionCount = items.length;
  if (value && !items.some((item) => item.id === value)) items.unshift({ id: value });
  return <ComboBox className="adm-field min-w-0" variant="secondary" menuTrigger="focus" defaultItems={items} value={value || null} onChange={(key) => onChange(key === null ? "" : String(key))} isRequired={kind === "category"} isInvalid={!!error} validationBehavior="aria" isDisabled={isLoading} allowsEmptyCollection>
    <Label>{kind === "role" ? "适用岗位" : label}</Label>
    <ComboBox.InputGroup><Input placeholder={isLoading ? "加载中…" : "搜索" + label} /><ComboBox.Trigger aria-label={`查看全部${label}（${optionCount} 项）`} /></ComboBox.InputGroup>
    <ComboBox.Popover>
      <ListBox<{ id: string }> className="max-h-72 overflow-y-auto" renderEmptyState={() => "没有匹配的" + label}>
        {({ id }) => <ListBox.Item id={id} textValue={id}>{id}</ListBox.Item>}
      </ListBox>
    </ComboBox.Popover>
    {error && <FieldError>{error}</FieldError>}
  </ComboBox>;
}

/** 后台树接口返回的词条，parentId 为空时表示字典分组。 */
type DictionaryNode = {
  id: string;
  parentId: string | null;
  key: string;
  value: string;
  attributes: Record<string, unknown>;
  active: boolean;
  sort: number;
};

/** 字典表单暂存可编辑的 JSON 文本，提交时再解析成对象。 */
type DictionaryForm = {
  key: string;
  value: string;
  attributesJson: string;
  active: boolean;
  sort: number;
};

const builtInLabels = new Map([
  ["template.role", "模板岗位"],
  ["template.category", "模板分类"],
  ["order.status", "订单状态"],
  ["user.status", "用户状态"],
  ["review.status", "审核状态"],
]);
const dictionaryEndpoint = "admin/dictionary/tree";
const statusOptions: [string, string][] = [
  ["all", "全部状态"],
  ["active", "已启用"],
  ["inactive", "已停用"],
];

/** 根分组兼容旧库中的机器名称，自定义显示值仍优先展示。 */
function dictionaryLabel(node: DictionaryNode) {
  return node.parentId === null && node.value === node.key
    ? (builtInLabels.get(node.key) ?? node.value)
    : node.value;
}

/** 后台字典工作区，通过索引切换父节点，并在当前层级维护词条。 */
export function TemplateDictionaryAdmin() {
  const dictionary = useQuery({
    queryKey: ["private-admin-dictionary-tree"],
    queryFn: () => api<DictionaryNode[]>(dictionaryEndpoint),
  });
  const action = useAdminAction();
  const [selection, setSelection] = useState<string | null>();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [indexOpen, setIndexOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sorting, setSorting] = useState(false);
  const [dialogMode, setDialogMode] = useState<"create" | "edit" | null>(null);
  const [editing, setEditing] = useState<DictionaryNode | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const indexId = useId();
  const listTitle = useRef<HTMLHeadingElement>(null);
  const form = useForm<DictionaryForm>({
    defaultValues: { key: "", value: "", attributesJson: "{}", active: true, sort: 0 },
  });
  // 弹窗打开后字段才挂载，显式传入 reset 写入的值。
  const formValues = form.watch();

  // 索引、列表与同级排序共用一份分组数据。
  const nodes = dictionary.data ?? [];
  const children = new Map<string | null, DictionaryNode[]>();
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  for (const node of [...nodes].sort((a, b) => a.sort - b.sort)) {
    const siblings = children.get(node.parentId);
    if (siblings) siblings.push(node);
    else children.set(node.parentId, [node]);
  }
  const roots = children.get(null) ?? [];
  const selected = selection === undefined ? roots[0] : nodeById.get(selection ?? "");
  const selectedId = selected?.id ?? null;
  const parent = selected?.parentId ? nodeById.get(selected.parentId) : undefined;
  const title = selected ? dictionaryLabel(selected) : "全部字典";
  const currentNodes = children.get(selectedId) ?? [];
  const query = search.trim().toLocaleLowerCase();
  const filtered = !!query || statusFilter !== "all";
  const rows = currentNodes.filter((node) =>
    (statusFilter === "all" || (statusFilter === "active") === node.active) &&
    (!query || (node.key + " " + dictionaryLabel(node)).toLocaleLowerCase().includes(query)),
  );
  const isSorting = sorting && !filtered && currentNodes.length > 1;

  /** 切换层级时清空旧筛选，并在移动端收起索引。 */
  function selectNode(id: string | null) {
    setSelection(id);
    setSearch("");
    setStatusFilter("all");
    setSorting(false);
    if (indexOpen) {
      setIndexOpen(false);
      listTitle.current?.focus();
    }
    // 从表格进入节点时展开其祖先，保持索引可定位。
    const ancestors = new Set<string>();
    let ancestorId = id ? nodeById.get(id)?.parentId : null;
    while (ancestorId && !ancestors.has(ancestorId)) {
      ancestors.add(ancestorId);
      ancestorId = nodeById.get(ancestorId)?.parentId;
    }
    if (ancestors.size) setExpanded((current) => new Set([...current, ...ancestors]));
  }

  /** 切换分支的展开状态，保留当前选中的字典。 */
  function toggleNode(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** 打开表单，新节点排在同级已有节点之后。 */
  function openForm(mode: "create" | "edit", node?: DictionaryNode) {
    const destination = mode === "edit" ? (node?.parentId ?? null) : selectedId;
    const siblings = children.get(destination) ?? [];
    action.clearError();
    setEditing(node ?? null);
    setParentId(destination);
    form.reset(node ? {
      key: node.key,
      value: node.value,
      attributesJson: JSON.stringify(node.attributes ?? {}, null, 2),
      active: node.active,
      sort: node.sort,
    } : {
      key: "",
      value: "",
      attributesJson: "{}",
      active: true,
      sort: (siblings.at(-1)?.sort ?? -1) + 1,
    });
    setDialogMode(mode);
  }

  /** 表单取消或保存成功后关闭弹窗。 */
  function closeForm() {
    setDialogMode(null);
    setEditing(null);
  }

  /** JSON 必须为对象，接口负责持久化和后台查询失效。 */
  const submit = form.handleSubmit(async (values) => {
    let attributes: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(values.attributesJson);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
      attributes = parsed as Record<string, unknown>;
    } catch {
      form.setError("attributesJson", { message: "请输入有效的 JSON 对象" });
      return;
    }
    const saved = await action.run(
      () => api(dictionaryEndpoint, "POST", {
        id: editing?.id,
        parentId,
        key: values.key.trim(),
        value: values.value.trim(),
        attributes,
        active: values.active,
        sort: Number(values.sort),
      }),
      dialogMode === "edit" ? "字典节点已保存" : "字典节点已添加",
    );
    if (saved) closeForm();
  });

  /** 拖放与逐项移动共用同一条保存路径，提交完整的同级顺序。 */
  function saveOrder(order: DictionaryNode[]) {
    if (action.busy) return;
    void action.run(() => api(dictionaryEndpoint, "POST", {
      parentId: selectedId,
      ids: order.map((node) => node.id),
    }), "字典排序已保存");
  }

  /** 按钮移动一个位置，便于使用触控屏和键盘的管理员排序。 */
  function moveNode(index: number, offset: -1 | 1) {
    const order = [...currentNodes];
    const target = index + offset;
    [order[index], order[target]] = [order[target], order[index]];
    saveOrder(order);
  }

  /** 递归绘制分支，选择与展开各有独立的键盘入口。 */
  function renderNodes(items: DictionaryNode[], depth = 0): ReactNode {
    return (
      <ul className={cn(styles.indexList, { [styles.indexBranch]: depth > 0 })}>
        {items.map((node) => {
          const label = dictionaryLabel(node);
          const descendants = children.get(node.id) ?? [];
          const isExpanded = expanded.has(node.id);
          return (
            <li key={node.id}>
              <div className={cn(styles.indexRow, { [styles.indexActive]: selectedId === node.id })}>
                <Button
                  variant="ghost"
                  aria-current={selectedId === node.id ? "location" : undefined}
                  aria-label={label === node.key ? label : label + " " + node.key}
                  className={styles.indexChoice}
                  onPress={() => selectNode(node.id)}
                >
                  {depth === 0 && <Folder size={16} aria-hidden="true" />}
                  <span className={styles.indexLabel}>
                    <strong>{label}</strong>
                    {label !== node.key && <code>{node.key}</code>}
                  </span>
                </Button>
                {descendants.length > 0 && (
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-expanded={isExpanded}
                    aria-label={(isExpanded ? "收起" : "展开") + label}
                    className={styles.indexExpand}
                    onPress={() => toggleNode(node.id)}
                  >
                    {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </Button>
                )}
              </div>
              {isExpanded && descendants.length > 0 && renderNodes(descendants, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  /** 普通列表和排序视图共用名称列与位置列。 */
  const nameColumn: GridColumn<DictionaryNode> = {
    id: "value",
    title: selected ? "词条名称" : "字典名称",
    minWidth: 128,
    rowHeader: true,
    render: (node) => (
      <Button variant="ghost" size="sm" className={styles.entryLink}
        aria-label={"查看" + dictionaryLabel(node)} onPress={() => selectNode(node.id)}>
        {dictionaryLabel(node)}
        <ChevronRight size={13} aria-hidden="true" />
      </Button>
    ),
  };
  const orderColumn: GridColumn<DictionaryNode> = {
    id: "sort", title: "排序", width: 64, minWidth: 64, align: "center",
    render: (node) => node.sort,
  };
  const columns: GridColumn<DictionaryNode>[] = [
    nameColumn,
    {
      id: "key",
      title: "键名",
      minWidth: 104,
      render: (node) => <code className={styles.entryKey}>{node.key}</code>,
    },
    {
      id: "active",
      title: "状态",
      width: 86,
      minWidth: 86,
      render: (node) => <Badge value={node.active ? "active" : "inactive"} label={node.active ? "已启用" : "已停用"} />,
    },
    {
      id: "attributes",
      title: "扩展属性",
      minWidth: 108,
      render: (node) => Object.keys(node.attributes ?? {}).length
        ? <code className={styles.entryJson} title={JSON.stringify(node.attributes)}>{JSON.stringify(node.attributes)}</code>
        : <span className="text-muted" aria-label="无扩展属性">—</span>,
    },
    orderColumn,
    {
      id: "actions",
      title: "操作",
      align: "end",
      width: 154,
      minWidth: 154,
      hideable: false,
      render: (node) => (
        <div className="flex items-center justify-end">
          <Button size="sm" variant="ghost" aria-label={"编辑" + node.value}
            isDisabled={action.busy} onPress={() => openForm("edit", node)}>
            <PencilLine size={14} />编辑
          </Button>
          <Button size="sm" variant="ghost" aria-label={(node.active ? "停用" : "启用") + node.value}
            isDisabled={action.busy} onPress={() => void action.run(
              () => api(dictionaryEndpoint, "POST", { ...node, active: !node.active }),
              node.active ? "节点已停用" : "节点已启用",
            )}>
            {node.active ? "停用" : "启用"}
          </Button>
        </div>
      ),
    },
  ];
  // 排序视图只保留名称、位置和移动动作，窄屏也能直接操作。
  const sortingColumns: GridColumn<DictionaryNode>[] = [
    nameColumn,
    orderColumn,
    {
      id: "move",
      title: "移动",
      width: 100,
      minWidth: 100,
      hideable: false,
      render: (node) => {
        const position = currentNodes.indexOf(node);
        const label = dictionaryLabel(node);
        return (
          <div className="flex items-center">
            <Button isIconOnly size="sm" variant="ghost" aria-label={"上移" + label}
              isDisabled={action.busy || position <= 0} onPress={() => moveNode(position, -1)}>
              <ArrowUp size={15} />
            </Button>
            <Button isIconOnly size="sm" variant="ghost" aria-label={"下移" + label}
              isDisabled={action.busy || position >= currentNodes.length - 1} onPress={() => moveNode(position, 1)}>
              <ArrowDown size={15} />
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className={styles.dictionary}>
      <header className={styles.pageHeader}>
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <span className={styles.pageIcon}><BookOpen size={23} aria-hidden="true" /></span>
          <div className="min-w-0">
            <h1 className={styles.pageTitle}>字典管理</h1>
            <p className="mt-1 text-sm leading-relaxed text-muted">维护模板、订单和审核等业务使用的词条。</p>
          </div>
        </div>
        <Link href="/admin" aria-label="返回平台管理" className={cn(buttonVariants({ variant: "outline", size: "sm" }), styles.pageBack)}>
          <ArrowLeft size={14} aria-hidden="true" /><span>返回平台管理</span>
        </Link>
      </header>
      <section className={styles.workspace} aria-label="字典工作区">
        <aside className={styles.index}>
          <h2 className={styles.indexHeading}>
            <FolderTree size={16} aria-hidden="true" />字典索引
          </h2>
          <Button variant="ghost" className={styles.indexToggle}
            aria-controls={indexId} aria-expanded={indexOpen}
            onPress={() => setIndexOpen(!indexOpen)}>
            <FolderTree size={17} aria-hidden="true" />
            <span>字典索引</span>
            <ChevronDown size={16} aria-hidden="true" />
          </Button>
          <nav id={indexId} aria-label="字典索引" data-open={indexOpen} className={styles.indexNav}>
            <Button variant="ghost"
              className={cn(styles.indexChoice, styles.indexAll, { [styles.indexActive]: selectedId === null })}
              isDisabled={!dictionary.data} aria-current={selectedId === null ? "location" : undefined}
              onPress={() => selectNode(null)}>
              <BookOpen size={16} aria-hidden="true" />
              <strong>全部字典</strong>
              {dictionary.data && <span className={styles.indexCount}>{roots.length}</span>}
            </Button>
            {renderNodes(roots)}
          </nav>
        </aside>
        <section className={styles.panel} aria-labelledby={indexId + "-title"}>
          <div className={styles.panelHeader}>
            <div className="min-w-0">
              {selected?.parentId && (
                <Button size="sm" variant="ghost" className={styles.parentLink}
                  onPress={() => selectNode(parent?.id ?? null)}>
                  <ArrowLeft size={14} aria-hidden="true" />
                  {parent ? dictionaryLabel(parent) : "全部字典"}
                </Button>
              )}
              <h2 id={indexId + "-title"} ref={listTitle} tabIndex={-1} className={styles.panelTitle}>{title}</h2>
              {dictionary.data && (
                <div className={styles.panelMeta}>
                  {selected && <code>{selected.key}</code>}
                  <span>{filtered ? rows.length + " / " : ""}{currentNodes.length} {selected ? "个词条" : "个字典"}</span>
                </div>
              )}
            </div>
            {dictionary.data && (
              <div className="flex flex-wrap items-center gap-2">
                {selected && (
                  <Button size="sm" variant="outline" onPress={() => openForm("edit", selected)}
                    isDisabled={action.busy} aria-label={"编辑当前节点 " + title}>
                    <PencilLine size={14} />编辑{selected.parentId ? "节点" : "字典"}
                  </Button>
                )}
                <Button size="sm" onPress={() => openForm("create")} isDisabled={action.busy}>
                  <Plus size={16} />{selected ? "新增子节点" : "新增字典"}
                </Button>
              </div>
            )}
          </div>
          <div className={styles.panelBody}>
            {action.error && !dialogMode && <AdminAlert>{action.error}</AdminAlert>}
            {!dictionary.data ? (
              <QueryState pending={dictionary.isPending} error={dictionary.error} retry={dictionary.refetch} />
            ) : (
              <DataGrid
                label={title + "字典节点"}
                rows={rows}
                columns={isSorting ? sortingColumns : columns}
                getRowId={(node) => node.id}
                onReorder={isSorting ? (event: GridReorderEvent<DictionaryNode>) => saveOrder(event.reorderedData) : undefined}
                responsiveRecords
                variant="secondary"
                refreshing={dictionary.isFetching || action.busy}
                onRefresh={() => void dictionary.refetch()}
                className={styles.grid}
                contentClassName={styles.table}
                toolbar={
                  <>
                    <div className={styles.search}>
                      <LibrarySearch
                        label={selected ? "搜索子节点" : "搜索字典"}
                        placeholder="搜索名称或键名"
                        value={search}
                        onChange={(value) => { setSearch(value); setSorting(false); }}
                      />
                    </div>
                    <AdminSelect label="筛选状态" value={statusFilter} options={statusOptions}
                      onChange={(value) => { setStatusFilter(value); setSorting(false); }} />
                    {!filtered && currentNodes.length > 1 && (
                      <Button size="sm" variant="secondary" onPress={() => setSorting(!isSorting)}
                        aria-pressed={isSorting} isDisabled={action.busy}>
                        <ArrowDownUp size={14} />{isSorting ? "完成排序" : "调整顺序"}
                      </Button>
                    )}
                  </>
                }
                emptyTitle={filtered ? "没有符合条件的结果" : selected ? "暂无子节点" : "暂无字典"}
                emptyDescription={filtered ? "试试其他关键词或状态。" : selected ? "为当前节点添加第一条词条。" : "创建字典后即可添加词条。"}
              />
            )}
          </div>
        </section>
      </section>
      <AdminDialog open={dialogMode !== null} onClose={closeForm}
        title={(dialogMode === "edit" ? "编辑" : "新增") + (parentId ? "字典节点" : "字典")}
        description={parentId && nodeById.has(parentId) ? "所属节点 · " + dictionaryLabel(nodeById.get(parentId)!) : undefined}
        dismissible={!action.busy}>
        <form className="adm-form" onSubmit={submit}>
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          <AdminField label="Value" autoFocus maxLength={100} placeholder="输入显示名称"
            error={form.formState.errors.value?.message}
            {...form.register("value", { validate: (value) => !!value.trim() || "请输入显示名称" })}
            value={formValues.value} />
          {/* 数字输入有固有宽度，限制表单字段和输入框都在网格列内。 */}
          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_6rem] [&>*]:min-w-0">
            <AdminField label="Key" className="w-full min-w-0" maxLength={Math.max(80, editing?.key.length ?? 0)} placeholder="例如 order.status"
              error={form.formState.errors.key?.message}
              {...form.register("key", { validate: (value) => (value.trim() === editing?.key || /^[a-zA-Z0-9._-]{1,80}$/.test(value.trim())) || "仅支持英文、数字、点、下划线和连字符" })}
              value={formValues.key} />
            <AdminField label="排序" className="w-full min-w-0" type="number" min={0} error={form.formState.errors.sort?.message}
              {...form.register("sort", { required: "请输入排序值", valueAsNumber: true, min: { value: 0, message: "排序值不能小于 0" } })}
              value={Number.isFinite(formValues.sort) ? formValues.sort : ""} />
          </div>
          <AdminTextArea label="其他属性 JSON" rows={4} className="font-mono text-sm"
            error={form.formState.errors.attributesJson?.message} {...form.register("attributesJson")}
            value={formValues.attributesJson} />
          <Controller
            name="active"
            control={form.control}
            render={({ field }) => (
              <AdminCheckbox label="启用" name={field.name} isSelected={field.value}
                onChange={field.onChange} onBlur={field.onBlur} />
            )}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onPress={closeForm} isDisabled={action.busy}>取消</Button>
            <Button type="submit" isPending={action.busy}>{dialogMode === "edit" ? "保存修改" : "创建节点"}</Button>
          </div>
        </form>
      </AdminDialog>
    </div>
  );
}

/** 在发布设置中提供前往通用字典管理的导航。 */
export function TemplateDictionaryLink() {
  return <Link className="text-sm font-medium text-accent" href="/admin/dictionary">管理岗位与分类</Link>;
}
