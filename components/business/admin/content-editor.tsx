"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { AdminCheckbox, AdminField, AdminTextArea } from "./controls";
import { Save, Send, SlidersHorizontal } from "lucide-react";
import { api } from "@/lib/http/platform-client";
import { defaultAppearance } from "@/features/resume/model/model";
import type { Appearance } from "@/types/business/resume/model";
import {
  TemplateEditor,
  type TemplateEditorDocument,
} from "../editor/shared/editor";
import { TemplateDictionaryField, TemplateDictionaryLink, useTemplateDictionary } from "./template-dictionary";
import "./styles/template-design.scss";
import {
  AdminAlert,
  AdminDialog,
  QueryState,
  useUnsaved,
  useAdminAction,
  Confirmation,
} from "./shared";
/** 同一份草稿表单包含简历内容、版式和发布所需的配置。 */
type Values = {
  id: string;
  name: string;
  role: string;
  category: string;
  theme: string;
  color: string;
  description: string;
  markdown: string;
  premium: boolean;
  cover: string;
  layout: NonNullable<typeof defaultAppearance.layout>;
  css: string;
  sidebarWidth?: number;
  appearance: Appearance;
};
/** 模板详情已补齐旧草稿缺少的版式数据。 */
type Content = {
  draft: Partial<Values> & { style?: string };
  active: boolean;
};
const defaults: Values = {
  id: "",
  name: "",
  role: "",
  category: "",
  theme: "moge",
  color: "#4f6ee5",
  description: "",
  markdown:
    "# 你的姓名\n\n求职方向 · 联系方式\n\n## 工作经历\n\n在这里补充职位、职责和成果。\n\n## 技能\n\n在这里补充与岗位相关的技能。\n",
  premium: false,
  cover: "",
  layout: "classic",
  css: "",
  appearance: defaultAppearance,
};

/** 复用 V2 的默认预览工具，模板草稿只保存面向读者的纸张外观。 */
const defaultTemplatePlugins: TemplateEditorDocument["resume"]["plugins"] = [
  "fit",
  "sync",
  "font",
  "color",
  "photo",
  "spacing",
  "size",
];

/** 编辑和预览同一份模板，发布使用已保存的草稿。 */
export function ContentEditor({ id }: { id: string }) {
  const router = useRouter();
  const isNew = id === "new";
  const record = useQuery({
    queryKey: ["private-admin-content", "templates", id],
    queryFn: () => api<Content>(`admin/templates/${encodeURIComponent(id)}`),
    enabled: !isNew,
    retry: false,
    staleTime: 0,
  });
  const form = useForm<Values>({ defaultValues: defaults });
  const values = form.watch();
  const action = useAdminAction();
  // 滚动跟随等工具状态属于当前工作台会话，不写进模板表单。
  const [plugins, setPlugins] = useState(defaultTemplatePlugins);
  const [loaded, setLoaded] = useState(false),
    [settings, setSettings] = useState(false),
    [confirm, setConfirm] = useState<{ title: string; message: string } | null>(
      null,
    );
  const dictionary = useTemplateDictionary(settings);
  useEffect(() => {
    // 首次加载时填入现有草稿，后续刷新查询时保留正在输入的内容。
    if (loaded || (!isNew && !record.data)) return;
    const data = record.data;
    const { style, ...metadata } = data?.draft ?? {};
    const draft = { ...defaults, ...metadata };
    // 新草稿从 V2 外观还原，旧草稿用既有字段补齐。
    const appearance = data?.draft.appearance ?? {
      ...defaultAppearance,
      theme: draft.theme,
      layout: draft.layout,
      color: draft.color,
      css: draft.css,
      sidebarWidth: draft.sidebarWidth,
      fit: style === "一页纸",
    };
    form.reset({ ...draft, appearance });
    setLoaded(true);
  }, [isNew, record.data, loaded, form]);
  useUnsaved(form.formState.isDirty);

  /** 按字段类型复用后台控件，并将校验结果交给控件显示。 */
  function field(
    key: keyof Values,
    label: string,
    type = "text",
    note?: string,
  ) {
    const err = form.formState.errors[key];
    if (type === "checkbox")
      return (
        <AdminCheckbox
          key={key}
          label={label}
          note={note}
          isSelected={!!form.watch(key)}
          onChange={(v) =>
            form.setValue(key, v as never, { shouldDirty: true })
          }
        />
      );
    const error = err ? `请检查${label}的内容与格式` : undefined;
    if (type === "textarea")
      return (
        <AdminTextArea
          key={key}
          label={label}
          note={note}
          error={error}
          rows={3}
          {...form.register(key)}
          value={String(values[key] ?? "")}
        />
      );
    return (
      <AdminField
        key={key}
        label={label}
        note={note}
        error={error}
        type={type}
        readOnly={key === "id" && !isNew}
        value={String(values[key] ?? "")}
        {...form.register(key, {
          required: ["id", "name", "category"].includes(key),
          ...(key === "id" ? { pattern: /^(?!new$)[a-z0-9-]{1,60}$/ } : {}),
        })}
      />
    );
  }

  /** 将正文和纸张外观更新到草稿，工具状态保留在当前工作台。 */
  const update: TemplateEditorDocument["update"] = ({
    markdown,
    appearance,
    plugins,
  }) => {
    if (action.busy) return;
    if (plugins !== undefined) setPlugins(plugins);
    if (markdown !== undefined) {
      form.clearErrors("markdown");
      form.setValue("markdown", markdown, { shouldDirty: true });
    }
    if (appearance)
      form.setValue("appearance", appearance, { shouldDirty: true });
  };

  /** 保存当前选项和外观，发布设置可直接提交为发布版本。 */
  async function save(values: Values, publishNow = false) {
    if (action.busy || (!publishNow && !form.formState.isDirty)) return;
    if (!values.markdown.trim()) {
      form.setError("markdown", { message: "请先填写示例正文" });
      return;
    }
    await action.run(async () => {
      const { appearance, ...metadata } = values;
      const template = {
        ...metadata,
        appearance,
        theme: appearance.theme,
        color: appearance.color,
        layout: appearance.layout ?? "classic",
        sidebarWidth: appearance.sidebarWidth,
        css: appearance.css,
      };
      const saved = await api<Pick<Values, "role" | "category">>("admin/templates", "POST", { template, publish: publishNow });
      // 回填服务端规范化的词条，并由当前版式继续推导风格。
      form.reset({ ...template, role: saved.role ?? template.role, category: saved.category ?? template.category });
      setSettings(false);
      if (isNew)
        router.replace(`/admin/templates/${encodeURIComponent(template.id)}`);
    }, publishNow ? "模板已发布" : "模板草稿已保存");
  }

  // 发布表单可能还没打开，提前注册必填项供顶部保存按钮校验。
  form.register("name", { required: true });
  form.register("id", { required: true, pattern: /^(?!new$)[a-z0-9-]{1,60}$/ });
  form.register("category", { required: true });
  form.register("role");
  const saveDraft = form.handleSubmit((current) => save(current), () => setSettings(true));
  const saveAndPublish = form.handleSubmit((current) => save(current, true));
  const dirty = form.formState.isDirty;
  const status = action.busy
    ? "处理中…"
    : dirty
      ? "有未保存的更改"
      : record.data?.active
        ? "已发布"
        : isNew
          ? "新模板"
          : "已保存草稿";
  const error = action.error || form.formState.errors.markdown?.message;
  const publish = form.handleSubmit(() => {
    setSettings(false);
    action.clearError();
    setConfirm({
      title: "发布模板",
      message: `确定发布“${values.name}”的已保存草稿吗？新建简历将使用此版本。`,
    });
  });

  return (
    <>
      {!loaded && (
        <QueryState
          pending={record.isPending}
          error={record.error}
          retry={record.refetch}
        />
      )}
      {loaded && (
        <>
          <template data-moge-style="editor" />
          {error && <AdminAlert>{error}</AdminAlert>}
          <TemplateEditor
            document={{
              resume: {
                id,
                title: values.name || "新模板",
                markdown: values.markdown,
                appearance: values.appearance,
                plugins,
                createdAt: "",
                updatedAt: "",
              },
              update,
              save: () => void saveDraft(),
              status,
              busy: action.busy,
              actions: (
                <div className="flex shrink-0 gap-1.5 sm:gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="发布设置"
                    onPress={() => setSettings(true)}
                  >
                    <SlidersHorizontal size={15} />
                    <span className="hidden sm:inline">发布设置</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label="保存草稿"
                    isDisabled={!dirty}
                    isPending={action.busy}
                    onPress={() => void saveDraft()}
                  >
                    <Save size={15} />
                    <span className="hidden sm:inline">保存草稿</span>
                  </Button>
                  <Button
                    size="sm"
                    aria-label="发布模板"
                    isDisabled={isNew || dirty || action.busy}
                    onPress={() => void publish()}
                  >
                    <Send size={15} />
                    <span>发布</span>
                  </Button>
                </div>
              ),
            }}
          />
        </>
      )}
      <AdminDialog
        open={settings}
        onClose={() => setSettings(false)}
        title="发布设置"
        wide
        dismissible={!action.busy}
      >
        <form className="adm-form" inert={action.busy} onSubmit={saveDraft}>
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          <div className="adm-form-grid">
            {field("name", "模板名称")}
            {field(
              "id",
              "唯一标识",
              "text",
              "仅小写英文、数字与连字符，创建后不可修改。",
            )}
            {/* 用共享字典约束岗位和分类，并保留历史模板已选的值。 */}
            {(["role", "category"] as const).map((kind) => (
              <TemplateDictionaryField
                key={kind}
                kind={kind}
                value={values[kind]}
                onChange={(value) => form.setValue(kind, value, { shouldDirty: true, shouldValidate: true })}
                options={dictionary.data ?? []}
                isLoading={dictionary.isPending}
                error={form.formState.errors[kind] ? "请选择一个分类" : undefined}
              />
            ))}
          </div>
          {dictionary.error && (
            <AdminAlert>
              岗位和分类加载失败。
              <Button size="sm" variant="ghost" onPress={() => void dictionary.refetch()}>重试</Button>
            </AdminAlert>
          )}
          <TemplateDictionaryLink />
          {field("description", "说明", "textarea")}
          {field("cover", "封面地址", "url")}
          {field("premium", "高级模板（永久 VIP）", "checkbox")}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onPress={() => setSettings(false)}>
              关闭
            </Button>
            <Button type="submit" variant="outline" isDisabled={!dirty || action.busy}>
              保存草稿
            </Button>
            <Button type="button" onPress={() => void saveAndPublish()} isPending={action.busy}>
              保存并发布
            </Button>
          </div>
        </form>
      </AdminDialog>
      <Confirmation
        value={confirm}
        busy={action.busy}
        error={action.error}
        onClose={() => setConfirm(null)}
        onConfirm={() =>
          void action
            .run(
              () =>
                api(`admin/templates/${encodeURIComponent(id)}`, "POST", {
                  active: true,
                }),
              "模板已发布",
            )
            .then((ok) => {
              if (ok) setConfirm(null);
            })
        }
      />
    </>
  );
}
