"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { Button, buttonVariants } from "@heroui/react";
import {
  AdminCheckbox,
  AdminField,
  AdminSelect,
  AdminTextArea,
} from "./controls";
import { ArrowLeft, Eye, Save, Send, PanelRightClose } from "lucide-react";
import { api, ApiError } from "@/lib/http/platform-client";
import { defaultAppearance } from "@/features/resume/model/model";
import { sampleMarkdown } from "@/features/templates/config/templates";
import { ResumePaper } from "../resume/resume-paper";
import {
  AdminAlert,
  Heading,
  Panel,
  QueryState,
  Badge,
  useUnsaved,
  useAdminAction,
  Confirmation,
} from "./shared";
type Values = {
  id: string;
  name: string;
  role: string;
  category: string;
  style: string;
  theme: string;
  color: string;
  description: string;
  markdown: string;
  premium: boolean;
  cover: string;
  subtitle: string;
  css: string;
  position: number;
};
type Content = {
  id: string;
  draft: Partial<Values>;
  published: unknown;
  active: boolean;
  position: number;
};
const defaults: Values = {
  id: "",
  name: "",
  role: "",
  category: "开发工程",
  style: "classic",
  theme: "moge",
  color: "#4f6ee5",
  description: "",
  markdown: "# 你的姓名\n\n## 个人简介\n",
  premium: false,
  cover: "",
  subtitle: "",
  css: "",
  position: 0,
};
export function ContentEditor({
  kind,
  id,
}: {
  kind: "templates" | "themes";
  id: string;
}) {
  const router = useRouter(),
    isNew = id === "new",
    template = kind === "templates",
    noun = template ? "模板" : "主题";
  const record = useQuery({
    queryKey: ["private-admin-content", kind, id],
    queryFn: () => api<Content>(`admin/${kind}/${encodeURIComponent(id)}`),
    enabled: !isNew,
    retry: false,
    staleTime: 0,
  });
  const themes = useQuery({
    queryKey: ["private-admin-themes"],
    queryFn: () => api<Content[]>("admin/themes"),
    retry: false,
  });
  const form = useForm<Values>({
      defaultValues: { ...defaults, style: template ? "经典" : "classic" },
    }),
    values = form.watch(),
    action = useAdminAction();
  const [loaded, setLoaded] = useState(false),
    [preview, setPreview] = useState(true),
    [confirm, setConfirm] = useState<{ title: string; message: string } | null>(
      null,
    );
  useEffect(() => {
    if (!loaded && (isNew || record.data)) {
      form.reset(
        isNew
          ? { ...defaults, style: template ? "经典" : "classic" }
          : {
              ...defaults,
              ...record.data!.draft,
              position: record.data!.position,
            },
      );
      setLoaded(true);
    }
  }, [isNew, record.data, loaded, form, template]);
  useUnsaved(form.formState.isDirty);
  const selected = themes.data?.find((t) => t.id === values.theme)?.draft;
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
          rows={key === "markdown" ? 22 : 8}
          className={
            key === "markdown" || key === "css" ? "adm-code-input" : ""
          }
          {...form.register(key, { required: key === "markdown" })}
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
        step={type === "number" ? "1" : undefined}
        min={type === "number" ? 0 : undefined}
        readOnly={key === "id" && !isNew}
        value={String(values[key] ?? "")}
        {...form.register(key, {
          required: ["id", "name", "category"].includes(key),
          setValueAs: type === "number" ? (v: string) => Number(v) : undefined,
          ...(key === "id" ? { pattern: /^(?!new$)[a-z0-9-]{1,60}$/ } : {}),
          ...(key === "color" ? { pattern: /^#[a-f\d]{6}$/i } : {}),
        })}
      />
    );
  }

  async function save(v: Values) {
    await action.run(async () => {
      const position = v.position;
      const content = template
        ? {
            id: v.id,
            name: v.name,
            role: v.role,
            category: v.category,
            style: v.style,
            theme: v.theme,
            color: v.color,
            description: v.description,
            markdown: v.markdown,
            premium: v.premium,
            cover: v.cover,
          }
        : {
            id: v.id,
            name: v.name,
            subtitle: v.subtitle,
            color: v.color,
            style: v.style,
            css: v.css,
          };
      await api("admin/" + kind, "POST", {
        [template ? "template" : "theme"]: content,
        position,
      });
      form.reset(v);
      if (isNew) router.replace(`/admin/${kind}/${v.id}`);
    }, `${noun}草稿已保存`);
  }
  return (
    <>
      <Link href={"/admin/" + kind} className="adm-back">
        <ArrowLeft size={15} />
        返回{noun}列表
      </Link>
      <Heading
        title={(isNew ? "新增" : "编辑") + noun}
        description="先保存草稿并预览，确认后发布。已创建的用户简历不受影响。"
        action={
          <Button variant="outline" onPress={() => setPreview((v) => !v)}>
            {preview ? <PanelRightClose size={16} /> : <Eye size={16} />}{" "}
            {preview ? "收起预览" : "显示预览"}
          </Button>
        }
      />
      {!isNew && (
        <QueryState
          pending={record.isPending}
          error={record.error}
          retry={record.refetch}
        />
      )}
      <QueryState pending={false} error={themes.error} retry={themes.refetch} />
      {loaded && (
        <form onSubmit={form.handleSubmit(save)}>
          <div
            className={`adm-content-editor ${preview ? "with-preview" : ""}`}
          >
            <div>
              <Panel
                title="基本信息"
                action={
                  <Badge
                    value={record.data?.active ? "active" : "draft"}
                    label={record.data?.active ? "已发布" : "未发布"}
                  />
                }
              >
                <div className="adm-form">
                  <div className="adm-form-grid">
                    {field("name", noun + "名称")}
                    {field(
                      "id",
                      "唯一标识",
                      "text",
                      "仅小写英文、数字与连字符，创建后不可修改。",
                    )}
                    {template && field("role", "适用岗位")}
                    {template && field("category", "分类")}
                    {field("color", "强调色", "text", "例如 #4f6ee5")}
                    {field("position", "排序", "number", "数字越小越靠前。")}
                  </div>
                  {template ? (
                    <>
                      {field("description", "说明", "textarea")}
                      {field("cover", "封面地址", "url")}
                      {field("premium", "高级模板（永久 VIP）", "checkbox")}
                      <div className="adm-form-grid">
                        {field("style", "风格名称")}
                        <AdminSelect
                          showLabel
                          label="关联主题"
                          value={values.theme}
                          options={(themes.data || []).map((t) => [
                            t.id,
                            String(t.draft.name) +
                              (t.active ? "" : "（未发布）"),
                          ])}
                          onChange={(v) =>
                            form.setValue("theme", v, { shouldDirty: true })
                          }
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      {field("subtitle", "简介")}
                      <AdminSelect
                        showLabel
                        label="基础版式"
                        value={values.style}
                        options={[
                          ["classic", "经典"],
                          ["minimal", "极简"],
                          ["line", "线条"],
                          ["serif", "衬线"],
                          ["bold", "重点"],
                          ["columns", "双栏"],
                        ]}
                        onChange={(v) =>
                          form.setValue("style", v, { shouldDirty: true })
                        }
                      />
                    </>
                  )}
                </div>
              </Panel>
              <Panel
                title={template ? "简历内容" : "主题样式"}
                description={
                  template
                    ? "Markdown 用于新简历的初始内容。"
                    : "CSS 仅作用于简历预览区域，沿用既有安全限制。"
                }
              >
                <div className="adm-form">
                  {template
                    ? field("markdown", "Markdown 内容", "textarea")
                    : field("css", "自定义 CSS", "textarea")}
                </div>
              </Panel>
            </div>
            {preview && (
              <aside className="adm-preview">
                <header>
                  <Eye size={16} />
                  <b>当前内容预览</b>
                  <span>
                    {form.formState.isDirty ? "含未保存更改" : "已保存内容"}
                  </span>
                </header>
                <div className="adm-preview-paper">
                  <ResumePaper
                    markdown={template ? values.markdown : sampleMarkdown}
                    appearance={{
                      ...defaultAppearance,
                      theme: template ? values.theme : "moge",
                      layout: (template
                        ? selected?.style
                        : values.style) as typeof defaultAppearance.layout,
                      css: template ? selected?.css || "" : values.css,
                      color: values.color,
                    }}
                  />
                </div>
              </aside>
            )}
          </div>
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          <div className="adm-save-bar">
            <div>
              <strong>
                {form.formState.isDirty
                  ? "存在未保存的更改"
                  : "草稿与预览保持一致"}
              </strong>
              <span>发布前请先保存，避免发布旧内容。</span>
            </div>
            <div>
              <Button
                variant="outline"
                type="submit"
                isPending={action.busy}
                isDisabled={!form.formState.isDirty}
              >
                <Save size={16} />
                保存草稿
              </Button>
              <Button
                isDisabled={isNew || form.formState.isDirty || action.busy}
                onPress={() =>
                  setConfirm({
                    title: "发布" + noun,
                    message: `确定发布“${values.name}”的已保存草稿吗？新建简历将使用此版本。`,
                  })
                }
              >
                <Send size={16} />
                发布已保存草稿
              </Button>
            </div>
          </div>
        </form>
      )}
      <Confirmation
        value={confirm}
        busy={action.busy}
        error={action.error}
        onClose={() => setConfirm(null)}
        onConfirm={() =>
          void action
            .run(
              () => api(`admin/${kind}/${id}`, "POST", { active: true }),
              noun + "已发布",
            )
            .then((ok) => {
              if (ok) setConfirm(null);
            })
        }
      />
    </>
  );
}
