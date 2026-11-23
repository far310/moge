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
  Table,
  Tabs,
  buttonVariants,
} from "@heroui/react";
import { ArrowLeft, Plus } from "lucide-react";
import { useForm } from "react-hook-form";
import { api } from "@/lib/http/platform-client";
import {
  systemDictionaryNamespaces,
  systemDictionaryNamespaceSchema,
  templateDictionaryKey,
  templateDictionaryNamespace,
  type SystemDictionaryEntry,
  type SystemDictionaryNamespace,
  type TemplateDictionaryKind,
} from "@/features/templates/config/template-dictionary";
import { AdminField } from "./controls";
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
    (templateDictionaryKey(entry.label).includes(searchKey) || entry.code.includes(searchKey)),
  ) ?? [];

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
        description="集中维护业务分类和状态显示文案；状态编码与业务流转规则由系统代码控制。"
        action={<Link href="/admin" className={buttonVariants({ variant: "outline" })}><ArrowLeft size={15} /> 返回平台管理</Link>}
      />
      <div className="min-w-0 rounded-2xl border border-(--adm-line) bg-(--adm-canvas) p-3 sm:p-5">
        <Tabs
          variant="secondary"
          selectedKey={namespace}
          onSelectionChange={(key) => {
            const next = systemDictionaryNamespaceSchema.safeParse(key);
            if (!next.success) return;
            setNamespace(next.data);
            setSearch("");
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
          <Tabs.Panel id={namespace} className="grid gap-3 pt-3">
            {!creating && action.error && <AdminAlert>{action.error}</AdminAlert>}
            <p className="text-sm text-muted">{definition.description}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SearchField aria-label={`搜索${displayLabel}`} value={search} onChange={setSearch} variant="secondary">
                <SearchField.Group><SearchField.SearchIcon /><SearchField.Input placeholder={`搜索${displayLabel}`} /><SearchField.ClearButton aria-label="清除搜索" /></SearchField.Group>
              </SearchField>
              <Button size="sm" isDisabled={dictionary.isPending || !!dictionary.error || action.busy} onPress={() => { action.clearError(); form.reset(); setCreating(true); }}>
                <Plus size={15} /> 新增{displayLabel}
              </Button>
            </div>
            {dictionary.data ? (
              <Table>
                <Table.ScrollContainer>
                  <Table.Content aria-label={`${displayLabel}字典`}>
                    <Table.Header>
                      {definition.codeEditable && <Table.Column isRowHeader>编码</Table.Column>}
                      <Table.Column isRowHeader>{definition.kind === "status" ? "显示名称" : `${definition.label}名称`}</Table.Column>
                      <Table.Column>状态</Table.Column><Table.Column>操作</Table.Column>
                    </Table.Header>
                    <Table.Body items={entries} renderEmptyState={() => `没有匹配的${displayLabel}`}>
                      {(entry) => (
                        <Table.Row id={`${entry.namespace}:${entry.code}`}>
                          {definition.codeEditable && <Table.Cell><code>{entry.code}</code></Table.Cell>}
                          <Table.Cell>{entry.label}</Table.Cell>
                          <Table.Cell><Badge value={entry.active ? "active" : "inactive"} label={entry.active ? "已启用" : "已停用"} /></Table.Cell>
                          <Table.Cell>
                            <Button size="sm" variant="ghost" aria-label={`${entry.active ? "停用" : "启用"}${entry.label}`} isDisabled={action.busy} onPress={() => { void action.run(() => api("admin/dictionary", "POST", { namespace, code: entry.code, label: entry.label, active: !entry.active }), entry.active ? "词条已停用" : "词条已启用"); }}>
                              {entry.active ? "停用" : "启用"}
                            </Button>
                          </Table.Cell>
                        </Table.Row>
                      )}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
              </Table>
            ) : <QueryState pending={dictionary.isPending} error={dictionary.error} retry={dictionary.refetch} />}
          </Tabs.Panel>
        </Tabs>
      </div>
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
