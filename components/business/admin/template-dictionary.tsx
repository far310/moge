"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  ComboBox,
  FieldError,
  Input,
  Label,
  ListBox,
  SearchField,
  Tabs,
  buttonVariants,
} from "@heroui/react";
import { ArrowLeft, Plus, RefreshCw } from "lucide-react";
import { useForm } from "react-hook-form";
import { api } from "@/lib/http/platform-client";
import { DataGrid, type GridColumn } from "@/components/ui/table/data-grid";
import {
  systemDictionaryNamespaces,
  systemDictionaryNamespaceSchema,
  templateDictionaryKey,
  templateDictionaryNamespace,
  type SystemDictionaryEntry,
  type SystemDictionaryNamespace,
  type TemplateDictionaryKind,
} from "@/features/templates/config/template-dictionary";
import { AdminField, AdminSelect } from "./controls";
import {
  AdminAlert,
  AdminDialog,
  Badge,
  Heading,
  QueryState,
  useAdminAction,
} from "./shared";

/** 将旧模板字典响应转换为系统字典，兼容尚未更新的后台代理和测试夹具。 */
function normalizeDictionaryEntry(value: unknown): SystemDictionaryEntry | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<SystemDictionaryEntry> & {
    kind?: TemplateDictionaryKind;
    key?: string;
  };
  if (item.namespace && item.code && item.label) {
    return {
      namespace: item.namespace,
      code: item.code,
      label: item.label,
      active: item.active !== false,
      metadata: item.metadata ?? {},
    };
  }
  if (!item.kind || !item.label) return null;
  const namespace = templateDictionaryNamespace[item.kind];
  return {
    namespace,
    code: item.key ?? templateDictionaryKey(item.label),
    label: item.label,
    active: item.active !== false,
    metadata: {},
  };
}

/** 查询所有系统字典，模板编辑器只消费其中的 template 命名空间。 */
export function useTemplateDictionary(enabled = true) {
  return useQuery({
    queryKey: ["private-admin-system-dictionary"],
    queryFn: async () => {
      const values = await api<unknown[]>("admin/dictionary");
      return values.flatMap((value) => {
        const item = normalizeDictionaryEntry(value);
        return item ? [item] : [];
      });
    },
    enabled,
  });
}

const templateLabels = { role: "岗位", category: "分类" } as const;
const dictionaryPath = "/admin/dictionary";

/** 选择已启用模板词条，旧选中值停用时仍可保留或替换。 */
export function TemplateDictionaryField({
  kind,
  value,
  onChange,
  options,
  isLoading,
  error,
}: {
  kind: TemplateDictionaryKind;
  value: string;
  onChange: (value: string) => void;
  options: SystemDictionaryEntry[];
  isLoading: boolean;
  error?: string;
}) {
  const label = templateLabels[kind];
  const items = options
    .filter(
      (item) =>
        item.namespace === templateDictionaryNamespace[kind] && item.active,
    )
    .map((item) => ({ id: item.label }));
  // 旧快照名称按原值呈现，以免打开编辑器时自动修改草稿。
  if (value && !items.some((item) => item.id === value))
    items.unshift({ id: value });
  return (
    <ComboBox
      className="adm-field min-w-0"
      variant="secondary"
      menuTrigger="focus"
      defaultItems={items}
      value={value || null}
      onChange={(key) => onChange(key === null ? "" : String(key))}
      isRequired={kind === "category"}
      isInvalid={!!error}
      validationBehavior="aria"
      isDisabled={isLoading}
      allowsEmptyCollection
    >
      <Label>{kind === "role" ? "适用岗位" : label}</Label>
      <ComboBox.InputGroup>
        <Input placeholder={isLoading ? "加载中…" : `搜索${label}`} />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox<{ id: string }> renderEmptyState={() => `没有匹配的${label}`}>
          {({ id }) => (
            <ListBox.Item id={id} textValue={id}>
              {id}
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
      {error && <FieldError>{error}</FieldError>}
    </ComboBox>
  );
}

/** 通用字典按命名空间管理分类和状态显示词条，不修改应用状态机。 */
export function TemplateDictionaryAdmin() {
  const dictionary = useTemplateDictionary();
  const action = useAdminAction();
  const [namespace, setNamespace] = useState<SystemDictionaryNamespace>("template.role");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [creating, setCreating] = useState(false);
  const form = useForm<{ label: string; code: string }>({
    defaultValues: { label: "", code: "" },
  });
  const definition = systemDictionaryNamespaces.find((item) => item.namespace === namespace)!;
  const displayLabel = namespace === "template.role"
    ? "岗位"
    : namespace === "template.category"
      ? "分类"
      : definition.label;
  const searchKey = templateDictionaryKey(search);
  const entries = dictionary.data?.filter((entry) =>
    entry.namespace === namespace &&
    (statusFilter === "all" || (statusFilter === "active") === entry.active) &&
    (templateDictionaryKey(entry.label).includes(searchKey) || entry.code.includes(searchKey)),
  ) ?? [];
  const enabledCount = dictionary.data?.filter((entry) => entry.namespace === namespace && entry.active).length ?? 0;
  const disabledCount = dictionary.data?.filter((entry) => entry.namespace === namespace && !entry.active).length ?? 0;

  /** 表格行内操作沿用后台统一提交、错误提示和缓存刷新流程。 */
  const columns: GridColumn<SystemDictionaryEntry>[] = [
    ...(definition.codeEditable
      ? [{
          id: "code",
          title: "稳定编码",
          rowHeader: true,
          render: (entry: SystemDictionaryEntry) => <code className="text-xs text-muted">{entry.code}</code>,
        }]
      : []),
    {
      id: "label",
      title: definition.kind === "status" ? "显示名称" : `${definition.label}名称`,
      rowHeader: !definition.codeEditable,
      render: (entry) => <span className="font-medium">{entry.label}</span>,
    },
    {
      id: "status",
      title: "状态",
      render: (entry) => <Badge value={entry.active ? "active" : "inactive"} label={entry.active ? "已启用" : "已停用"} />,
    },
    {
      id: "actions",
      title: "操作",
      align: "end",
      hideable: false,
      render: (entry) => (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`${entry.active ? "停用" : "启用"}${entry.label}`}
          isDisabled={action.busy}
          onPress={() => {
            void action.run(
              () => api("admin/dictionary", "POST", {
                namespace,
                code: entry.code,
                label: entry.label,
                active: !entry.active,
              }),
              entry.active ? "词条已停用" : "词条已启用",
            );
          }}
        >
          {entry.active ? "停用" : "启用"}
        </Button>
      ),
    },
  ];

  /** 提交当前命名空间的词条，状态编码仅作为稳定显示映射。 */
  const addEntry = form.handleSubmit(async ({ label, code }) => {
    const normalizedLabel = label.trim();
    const saved = await action.run(
      () => api("admin/dictionary", "POST", {
        namespace,
        label: normalizedLabel,
        code: definition.codeEditable ? code.trim() : templateDictionaryKey(normalizedLabel),
      }),
      "词条已添加",
    );
    if (saved) {
      setSearch("");
      setCreating(false);
    }
  });

  return (
    <>
      <Heading
        title="字典管理"
        description="维护平台业务选项与状态显示文案。"
        action={<Link href="/admin" className={buttonVariants({ variant: "outline" })}><ArrowLeft size={15} /> 返回平台管理</Link>}
      />
      <section className="min-w-0">
        <Tabs
          variant="secondary"
          selectedKey={namespace}
          onSelectionChange={(key) => {
            const next = systemDictionaryNamespaceSchema.safeParse(key);
            if (!next.success) return;
            setNamespace(next.data);
            setSearch("");
            setStatusFilter("all");
          }}
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label="字典类型">
              {systemDictionaryNamespaces.map(({ namespace: key, label }) => (
                <Tabs.Tab key={key} id={key}>
                  {key === "template.role" ? templateLabels.role : key === "template.category" ? templateLabels.category : label}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
          <Tabs.Panel id={namespace} className="grid gap-4 pt-4">
            {!creating && action.error && <AdminAlert>{action.error}</AdminAlert>}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-(--adm-line) pb-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold">{definition.label}</h2>
                <p className="mt-1 text-sm text-muted">{definition.description}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">共 {enabledCount + disabledCount} 项，{enabledCount} 项启用</span>
                <Button variant="outline" size="sm" isIconOnly aria-label="刷新字典" isDisabled={dictionary.isFetching} onPress={() => void dictionary.refetch()}>
                  <RefreshCw size={15} className={dictionary.isFetching ? "animate-spin" : ""} />
                </Button>
                <Button size="sm" isDisabled={dictionary.isPending || !!dictionary.error || action.busy} onPress={() => { action.clearError(); form.reset(); setCreating(true); }}>
                  <Plus size={15} /> 新增{displayLabel}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField aria-label={`搜索${displayLabel}`} className="min-w-0 flex-[1_1_14rem] sm:max-w-80" value={search} onChange={setSearch} variant="secondary">
                <SearchField.Group><SearchField.SearchIcon /><SearchField.Input placeholder={`搜索${displayLabel}名称或编码`} /><SearchField.ClearButton aria-label="清除搜索" /></SearchField.Group>
              </SearchField>
              <AdminSelect
                label="筛选状态"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[["all", "全部状态"], ["active", "已启用"], ["inactive", "已停用"]]}
              />
            </div>
            {!dictionary.data ? (
              <QueryState pending={dictionary.isPending} error={dictionary.error} retry={dictionary.refetch} />
            ) : (
              <DataGrid
                label={`${displayLabel}字典`}
                ariaLabel={`${displayLabel}字典`}
                rows={entries}
                columns={columns}
                getRowId={(entry) => `${entry.namespace}:${entry.code}`}
                responsiveRecords
                pending={false}
                refreshing={dictionary.isFetching || action.busy}
                onRefresh={() => void dictionary.refetch()}
                emptyTitle={search || statusFilter !== "all" ? "没有符合条件的词条" : `暂无${displayLabel}`}
                emptyDescription={search || statusFilter !== "all" ? "调整搜索条件或状态筛选后重试。" : "新增词条后，将自动显示在这里。"}
              />
            )}
          </Tabs.Panel>
        </Tabs>
      </section>
      <AdminDialog open={creating} onClose={() => setCreating(false)} title={`新增${displayLabel}`} dismissible={!action.busy}>
        <form className="adm-form" onSubmit={addEntry}>
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          <AdminField label={definition.kind === "status" ? "显示名称" : `${displayLabel}名称`} autoFocus maxLength={namespace === "template.category" ? 50 : 100} error={form.formState.errors.label?.message} {...form.register("label", { validate: (value) => !!value.trim() || `请输入${displayLabel}名称` })} />
          {definition.codeEditable && <AdminField label="稳定编码" maxLength={80} error={form.formState.errors.code?.message} {...form.register("code", { validate: (value) => /^[a-zA-Z0-9._-]+$/.test(value.trim()) || "仅支持英文、数字、点、下划线和连字符" })} />}
          <div className="flex justify-end gap-2"><Button variant="secondary" onPress={() => setCreating(false)} isDisabled={action.busy}>取消</Button><Button type="submit" isPending={action.busy}>添加{displayLabel}</Button></div>
        </form>
      </AdminDialog>
    </>
  );
}

/** 在发布设置中提供前往通用字典管理的导航。 */
export function TemplateDictionaryLink() {
  return <Link className="text-sm font-medium text-accent" href={dictionaryPath}>管理岗位与分类</Link>;
}
