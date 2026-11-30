"use client";

import { ComboBox, FieldError, Input, Label, ListBox } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/http/platform-client";
import {
  templateDictionaryNamespace,
  type SystemDictionaryEntry,
  type TemplateDictionaryKind,
} from "@/features/templates/config/template-dictionary";

const templateLabels = { role: "岗位", category: "分类" } as const;

/** 后台和作者发布设置查询同一份已启用的词条，打开设置时刷新。 */
export function useTemplatePublishOptions(enabled: boolean) {
  return useQuery({
    queryKey: ["template-publish-options"],
    queryFn: () => api<SystemDictionaryEntry[]>("community/submission-options"),
    enabled,
    retry: false,
    staleTime: 0,
  });
}

/** 模板表单中的岗位和分类选择器。 */
export function TemplateDictionaryField({
  kind,
  value,
  onChange,
  options,
  isLoading,
  isDisabled,
  error,
}: {
  kind: TemplateDictionaryKind;
  value: string;
  onChange: (value: string) => void;
  options: SystemDictionaryEntry[];
  isLoading: boolean;
  isDisabled?: boolean;
  error?: string;
}) {
  const label = templateLabels[kind];
  // 模板保存显示名称，同名词条共用一个选项。
  const items = [
    ...new Set(
      options
        .filter(
          (item) =>
            item.namespace === templateDictionaryNamespace[kind] && item.active,
        )
        .map((item) => item.label),
    ),
  ].map((id) => ({ id }));
  const optionCount = items.length;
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
      isDisabled={isLoading || isDisabled}
      allowsEmptyCollection
    >
      <Label>{kind === "role" ? "适用岗位" : label}</Label>
      <ComboBox.InputGroup>
        <Input placeholder={isLoading ? "加载中…" : "搜索" + label} />
        <ComboBox.Trigger
          aria-label={`查看全部${label}（${optionCount} 项）`}
        />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox<{ id: string }>
          className="max-h-72 overflow-y-auto"
          renderEmptyState={() => "没有匹配的" + label}
        >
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
