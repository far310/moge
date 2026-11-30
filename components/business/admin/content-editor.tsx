"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { AdminCheckbox, AdminField, AdminTextArea } from "./controls";
import { api } from "@/lib/http/platform-client";
import { defaultAppearance } from "@/features/resume/model/model";
import { templatePlugins, templateSampleMarkdown } from "@/features/templates/config/template-workbench";
import type { Appearance } from "@/types/business/resume/model";
import { ResumePaper } from "../resume/resume-paper";
import { EditorPaperPages } from "../editor/shared/editor-paper-pages";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { getPaperPages } from "@/features/resume/rendering/paper-layout";
import type { PaperPage } from "@/features/resume/rendering/pagination";
import {
  TemplateEditor,
  type TemplateEditorDocument,
} from "../editor/shared/editor";
import { TemplateActions } from "../editor/shared/template-actions";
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
  layout: NonNullable<typeof defaultAppearance.layout>;
  css: string;
  sidebarWidth?: number;
  appearance: Appearance;
  customAppearance: TemplateEditorDocument["customAppearance"];
};
/** 模板详情提供草稿以及独立的默认排版。 */
type Content = {
  draft: Partial<Values> & { style?: string; cover?: string };
  active: boolean;
  defaultAppearance?: Appearance;
};
const defaults: Values = {
  id: "",
  name: "",
  role: "",
  category: "",
  theme: "moge",
  color: "#4f6ee5",
  description: "",
  markdown: templateSampleMarkdown,
  premium: false,
  layout: "classic",
  css: "",
  appearance: defaultAppearance,
  customAppearance: null,
};

/** 按模板标识读取草稿，使用共享编辑工作区完成新增、保存与发布。 */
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
  // 只在保存时渲染不带编辑控件的纸面，宽度与工作台缩放及手机视口无关。
  const captureId = useId();
  const captureHost = useRef<HTMLDivElement>(null);
  const [capture, setCapture] = useState<Pick<Values, "markdown" | "appearance"> & { pages?: PaperPage[] }>();
  const capturePaper = capture && getPaperSize(capture.appearance.paperSize);
  // 滚动跟随等工具状态属于当前工作台会话，不写进模板表单。
  const [plugins, setPlugins] = useState(templatePlugins);
  // 无发布版本的模板以进入工作台时的草稿外观为还原基准。
  const [resetAppearance, setResetAppearance] = useState(defaultAppearance);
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
    // 封面由这次保存重新生成，旧封面地址无需回填到表单。
    const { style, cover: _cover, ...metadata } = data?.draft ?? {};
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
    setResetAppearance(data?.defaultAppearance ?? (isNew
      ? defaultAppearance
      : { ...appearance, ...draft.customAppearance }));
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

  /** 将正文和纸张外观写入草稿，预设切换时同时更新暂存的自定义外观。 */
  const update: TemplateEditorDocument["update"] = ({
    markdown,
    appearance,
    plugins,
    customAppearance,
  }) => {
    if (action.busy) return;
    if (plugins !== undefined) setPlugins(plugins);
    if (markdown !== undefined) {
      form.clearErrors("markdown");
      form.setValue("markdown", markdown, { shouldDirty: true });
    }
    if (appearance)
      form.setValue("appearance", appearance, { shouldDirty: true });
    if (customAppearance !== undefined)
      form.setValue("customAppearance", customAppearance, { shouldDirty: true });
  };

  /** 复用分页预览生成首张纸的 JPEG，返回供保存请求使用的 Base64 图片。 */
  async function generateCover({ markdown, appearance }: Values) {
    const paper = getPaperSize(appearance.paperSize);
    flushSync(() => setCapture({ markdown, appearance }));
    try {
      const source = document.getElementById(captureId);
      if (!source) throw Error("纸面未就绪");
      await Promise.all([
        document.fonts.ready,
        ...Array.from(source.querySelectorAll("img"), (image) => image.decode().catch(() => undefined)),
      ]);
      const [firstPage] = getPaperPages(source);
      if (!firstPage) throw Error("纸面未就绪");
      flushSync(() => setCapture({ markdown, appearance, pages: [firstPage] }));
      const sheet = captureHost.current?.querySelector<HTMLElement>(".editor-paper-sheet");
      if (!sheet) throw Error("纸面未就绪");
      const { toJpeg } = await import("html-to-image");
      const width = 640;
      const image = await toJpeg(sheet, {
        pixelRatio: 1,
        canvasWidth: width,
        canvasHeight: Math.round(width * paper.heightMm / paper.widthMm),
        quality: 0.82,
        style: { boxShadow: "none" },
      });
      const prefix = "data:image/jpeg;base64,";
      if (!image.startsWith(prefix)) throw Error("图片编码失败");
      return image.slice(prefix.length);
    } catch {
      throw Error("模板封面生成失败，请重试");
    } finally {
      setCapture(undefined);
    }
  }

  /** 保存选项、外观及同一次渲染的封面，也可直接提交为发布版本。 */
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
      const coverImage = await generateCover(values);
      const saved = await api<Pick<Values, "role" | "category">>("admin/templates", "POST", {
        template, coverImage, publish: publishNow,
      });
      // 回填服务端规范化的词条，并由当前版式继续推导风格。
      form.reset({ ...template, role: saved.role ?? template.role, category: saved.category ?? template.category });
      setSettings(false);
      if (isNew) {
        router.replace(`/admin/templates/${encodeURIComponent(template.id)}`);
      }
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
              defaultAppearance: resetAppearance,
              customAppearance: values.customAppearance,
              update,
              save: () => void saveDraft(),
              status,
              busy: action.busy,
              actions: (
                <TemplateActions
                  onSettings={() => setSettings(true)}
                  onSave={() => void saveDraft()}
                  onPublish={() => void publish()}
                  saveDisabled={!dirty}
                  saving={action.busy}
                  publishDisabled={isNew || dirty || action.busy}
                />
              ),
            }}
          />
        </>
      )}
      {/* 离屏纸面保留真实版式及自定义样式，供分页组件复制当前模板。 */}
      {capture && capturePaper && (
        <div ref={captureHost} className="pointer-events-none fixed top-0 right-full" style={{ width: capturePaper.width }} inert aria-hidden="true">
          <ResumePaper id={captureId} markdown={capture.markdown} appearance={capture.appearance} compact />
          {capture.pages && (
            <EditorPaperPages paper={capturePaper} pages={capture.pages} sourceId={captureId} printing={false} designHandles={false} />
          )}
        </div>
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
          <p className="text-sm text-muted">保存时会自动用模板第一页生成封面。</p>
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
