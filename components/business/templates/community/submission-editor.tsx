"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  Input,
  Label,
  TextArea,
  TextField,
} from "@heroui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import {
  TemplateEditor,
  type TemplateEditorDocument,
} from "@/components/business/editor/shared/editor";
import { TemplateActions } from "@/components/business/editor/shared/template-actions";
import { useTemplateCover } from "@/components/business/editor/shared/template-cover";
import {
  TemplateDictionaryField,
  useTemplatePublishOptions,
} from "@/components/business/editor/shared/template-dictionary-field";
import { WalletControl } from "@/components/business/account/wallet/wallet";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import { Dialog } from "@/components/ui/overlay/dialog";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { useSession } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { templatePlugins } from "@/features/templates/config/template-workbench";
import {
  communityDraftSchema,
  newCommunityDraft,
  submissionStatus,
} from "@/features/templates/community/community";
import { api } from "@/lib/http/platform-client";
import type {
  AuthorTemplate,
  CommunityDraft,
} from "@/types/business/templates/community";

/** 读取已经保存的本人稿件，新建时直接打开与后台相同的工作台。 */
export function SubmissionEditor({
  id,
  openReview,
  openGeneration,
}: {
  id?: string;
  openReview?: boolean;
  openGeneration?: boolean;
}) {
  const session = useSession();
  const user = session.data?.user;
  const record = useQuery({
    queryKey: ["private-author-submission", user?.id, id],
    queryFn: () => api<AuthorTemplate>("community/submissions/" + id),
    enabled: !!user && !!id,
    retry: false,
    staleTime: 0,
  });
  if (user && (!id || record.data)) {
    return (
      <AuthorWorkbench
        key={id ?? "new"}
        userId={user.id}
        restriction={
          user.submissionPaused
            ? user.restrictionReason || "投稿权限已暂停。"
            : undefined
        }
        row={record.data}
        openReview={openReview}
        openGeneration={!id && openGeneration}
      />
    );
  }
  return (
    <div className="page-content">
      <Link href="/my-templates" className="workspace-inline-link">
        返回我的模板
      </Link>
      <section className="workspace-panel workspace-state">
        <h1>{id ? "模板稿件" : "发布原创模板"}</h1>
        {session.isPending || (user && record.isPending) ? (
          <p role="status">正在读取稿件…</p>
        ) : !user ? (
          <>
            <p>签名登录后即可进入模板设计工作台。</p>
            <WalletControl />
          </>
        ) : (
          <>
            <p role="alert">{record.error?.message || "无法读取稿件"}</p>
            <Button onPress={() => void record.refetch()}>重新加载</Button>
          </>
        )}
      </section>
    </div>
  );
}

/** 将社区稿件接到 V2 工作台，保存使用独立修订，发布操作进入社区审核。 */
function AuthorWorkbench({
  userId,
  restriction,
  row,
  openReview,
  openGeneration,
}: {
  userId: string;
  restriction?: string;
  row?: AuthorTemplate;
  openReview?: boolean;
  openGeneration?: boolean;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const notice = useNotice();
  const platform = useStatus();
  const maxPrice = platform.data?.config.credits.maxTemplatePrice;
  const form = useForm<
    z.input<typeof communityDraftSchema>,
    unknown,
    CommunityDraft
  >({
    defaultValues: row?.draft ?? newCommunityDraft,
    resolver: zodResolver(communityDraftSchema),
  });
  const data = form.watch();
  const { isDirty, errors } = form.formState;
  const [revision, setRevision] = useState(row?.draftRevision);
  // 无发布快照时，切换预设后仍可还原到打开工作台时的草稿外观。
  const [resetAppearance] = useState(
    () =>
      row?.defaultAppearance ?? {
        ...(row?.draft.appearance ?? newCommunityDraft.appearance),
        ...row?.draft.customAppearance,
      },
  );
  const [plugins, setPlugins] = useState(templatePlugins);
  const [action, setAction] = useState<"save" | "submit" | "withdraw">();
  const [createdId, setCreatedId] = useState<string>();
  const [dialog, setDialog] = useState<"settings" | "review" | undefined>(
    openReview && row ? "review" : undefined,
  );
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const { generateCover, captureView } = useTemplateCover();
  const dictionary = useTemplatePublishOptions(dialog === "settings");
  const requestActive = useRef(false);
  const createRequestId = useRef(crypto.randomUUID());
  const pending = row?.status === "pending";
  const published = !!row && row.publishedRevision === row.draftRevision;
  const readOnly = pending || !!restriction || !!createdId;
  const draftChanged = row && row.draftRevision !== revision;
  const status = action
    ? "处理中…"
    : restriction
      ? "投稿权限已暂停"
      : isDirty
        ? "有未保存的更改"
        : row
          ? submissionStatus(row)
          : "新模板";
  const listKey = ["private-author-templates", userId];
  const recordKey = ["private-author-submission", userId, row?.id];

  useEffect(() => {
    // 草稿干净时接收其他页面保存的新修订，有本地输入时保留旧修订号用于冲突校验。
    if (!isDirty && row && row.draftRevision !== revision) {
      form.reset(row.draft);
      setRevision(row.draftRevision);
      setConfirmed(false);
    }
  }, [form, isDirty, revision, row]);

  useEffect(() => {
    if (!isDirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const beforeNavigation = (event: MouseEvent) => {
      const link =
        event.target instanceof Element && event.target.closest("a[href]");
      if (link && !window.confirm("稿件有未保存的修改，确定离开？")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", beforeNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", beforeNavigation, true);
    };
  }, [isDirty]);

  /** 编辑器和生成模板入口共同更新稿件名称、正文及纸面。 */
  const update: TemplateEditorDocument["update"] = ({
    title,
    markdown,
    appearance,
    plugins,
    customAppearance,
  }) => {
    if (plugins) setPlugins(plugins);
    if (readOnly || requestActive.current) return;
    if (title !== undefined) form.setValue("name", title, { shouldDirty: true });
    if (markdown !== undefined)
      form.setValue("markdown", markdown, { shouldDirty: true });
    if (appearance)
      form.setValue(
        "appearance",
        {
          ...appearance,
          templateBaseStyle: appearance.templateBaseStyle ?? "custom",
        },
        { shouldDirty: true },
      );
    if (customAppearance !== undefined)
      form.setValue("customAppearance", customAppearance, {
        shouldDirty: true,
      });
  };

  /** 保存首次创建的完整稿件，或更新与打开时一致的现有修订。 */
  const save = (reviewAfterSave = false) =>
    form.handleSubmit(
      async (input) => {
        // 将工作台上实际看到的版式作为本次保存与截图的同一输入。
        const values = {
          ...input,
          appearance: {
            ...input.appearance,
            templateBaseStyle:
              input.appearance.templateBaseStyle ?? ("custom" as const),
          },
        };
        if (readOnly || requestActive.current) return;
        if (row && !isDirty) {
          if (reviewAfterSave) openDialog("review");
          return;
        }
        if (!values.markdown.trim()) {
          notice("请先填写示例正文");
          return;
        }
        if (maxPrice !== undefined && values.price > maxPrice) {
          setDialog("settings");
          setError(`价格不能超过 ${maxPrice} 积分。`);
          return;
        }
        requestActive.current = true;
        setAction("save");
        setError("");
        try {
          // 封面取本次保存值，纸型和预览缩放互不影响。
          const coverImage = await generateCover(values);
          if (!row) {
            const created = await api<{ id: string }>(
              "community/submissions",
              "POST",
              {
                draft: values,
                coverImage,
                requestId: createRequestId.current,
              },
            );
            form.reset(values);
            setCreatedId(created.id);
            router.replace(
              "/my-templates/" +
                created.id +
                (reviewAfterSave ? "?review=1" : ""),
            );
          } else {
            const saved = await api<AuthorTemplate>(
              "community/submissions/" + row.id,
              "PATCH",
              {
                draft: values,
                revision,
                coverImage,
              },
            );
            form.reset(saved.draft);
            setRevision(saved.draftRevision);
            client.setQueryData(recordKey, {
              ...saved,
              publishedRevision: row.publishedRevision,
              defaultAppearance: row.defaultAppearance,
            });
            setConfirmed(false);
            setDialog(reviewAfterSave ? "review" : undefined);
          }
          void client.invalidateQueries({ queryKey: listKey });
          notice("模板草稿已保存");
        } catch (cause) {
          const message = (cause as Error).message;
          setError(message);
          notice(message);
        } finally {
          requestActive.current = false;
          setAction(undefined);
        }
      },
      (invalid) => {
        if (
          invalid.markdown ||
          invalid.appearance ||
          invalid.customAppearance
        ) {
          notice("请检查示例正文和纸张设置");
        } else {
          setDialog("settings");
          setError("请检查模板名称、分类和积分价格。");
        }
      },
    );

  /** 预览确认绑定当前修订，提交和撤回后同步列表与工作台状态。 */
  async function changeReview(next: "submit" | "withdraw") {
    if (requestActive.current || !row || restriction) return;
    if (
      next === "submit"
        ? pending || published || isDirty || draftChanged || !confirmed
        : !pending
    )
      return;
    requestActive.current = true;
    setAction(next);
    setError("");
    try {
      // 从旧稿或云端简历直接提审时，为此前没有封面的修订补生成封面。
      const coverImage =
        next === "submit" && !row.hasCover
          ? await generateCover(row.draft)
          : undefined;
      await api(
        "community/submissions/" + row.id + "/" + next,
        "POST",
        next === "submit"
          ? { revision, confirmed: true, coverImage }
          : undefined,
      );
      client.setQueryData(recordKey, {
        ...row,
        status: next === "submit" ? "pending" : "draft",
        reviewReason: next === "submit" ? "" : row.reviewReason,
        hasCover: row.hasCover || !!coverImage,
      });
      void client.invalidateQueries({ queryKey: recordKey });
      void client.invalidateQueries({ queryKey: listKey });
      setConfirmed(false);
      setDialog(undefined);
      notice(next === "submit" ? "已提交管理员审核" : "已撤回，可以继续修改");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      requestActive.current = false;
      setAction(undefined);
    }
  }

  /** 打开弹窗时从当前稿件重新开始确认。 */
  function openDialog(next: "settings" | "review") {
    setError("");
    setConfirmed(false);
    setDialog(next);
  }

  return (
    <>
      <TemplateEditor
        document={{
          resume: {
            id: row?.id ?? "new",
            title: data.name || "新模板",
            markdown: data.markdown,
            appearance: data.appearance as CommunityDraft["appearance"],
            plugins,
            createdAt: "",
            updatedAt: row?.updatedAt ?? "",
          },
          defaultAppearance: resetAppearance,
          customAppearance: (data.customAppearance ??
            null) as TemplateEditorDocument["customAppearance"],
          update,
          save: () => void save()(),
          status,
          busy: !!action,
          readOnly,
          backHref: "/my-templates",
          backLabel: "返回我的模板",
          openGeneration,
          actions: (
            <TemplateActions
              onSettings={() => openDialog("settings")}
              onSave={() => void save()()}
              onPublish={() => openDialog("review")}
              saveDisabled={readOnly || !!action || (!!row && !isDirty)}
              saving={action === "save"}
              publishDisabled={!row || isDirty || !!action || !!draftChanged}
              publishLabel={pending || published ? "查看审核状态" : "提交审核"}
              publishText={pending || published ? "状态" : "提审"}
            />
          ),
        }}
      />
      {captureView}
      <Dialog
        title="发布设置"
        open={dialog === "settings"}
        onClose={() => setDialog(undefined)}
        dismissible={!action}
        wide
      >
        <form className="grid gap-4" onSubmit={save()}>
          {restriction && <p role="alert">{restriction}</p>}
          {row?.reviewReason && <p>审核反馈：{row.reviewReason}</p>}
          <div className="template-publish-grid">
            <TextField
              value={data.name}
              onChange={(value) =>
                form.setValue("name", value, { shouldDirty: true })
              }
              isDisabled={readOnly || !!action}
              isInvalid={!!errors.name}
            >
              <Label>模板名称</Label>
              <Input maxLength={80} />
            </TextField>
            {(["role", "category"] as const).map((kind) => (
              <TemplateDictionaryField
                key={kind}
                kind={kind}
                value={data[kind] ?? ""}
                onChange={(value) =>
                  form.setValue(kind, value, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                options={dictionary.data ?? []}
                isLoading={dictionary.isPending}
                isDisabled={readOnly || !!action}
                error={
                  errors[kind]
                    ? kind === "category"
                      ? "请选择一个分类"
                      : "请检查适用岗位"
                    : undefined
                }
              />
            ))}
          </div>
          {dictionary.error && (
            <p role="alert">
              岗位和分类加载失败。{" "}
              <Button
                size="sm"
                variant="ghost"
                onPress={() => void dictionary.refetch()}
              >
                重试
              </Button>
            </p>
          )}
          <TextField
            value={data.description ?? ""}
            onChange={(value) =>
              form.setValue("description", value, { shouldDirty: true })
            }
            isDisabled={readOnly || !!action}
          >
            <Label>说明</Label>
            <TextArea rows={3} maxLength={1000} />
          </TextField>
          <p className="text-sm text-muted">
            保存时会自动用模板第一页生成封面。
          </p>
          <TextField
            value={String(data.price ?? 0)}
            onChange={(value) =>
              form.setValue("price", Number(value), { shouldDirty: true })
            }
            isDisabled={readOnly || !!action}
            isInvalid={!!errors.price}
          >
            <Label>价格（0 为免费）</Label>
            <Input type="number" min={0} max={maxPrice} step={1} />
          </TextField>
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {!row && !createdId && (
              <Link
                className="workspace-inline-link me-auto"
                href="/my-templates/new?from=resume"
              >
                从云端简历导入
              </Link>
            )}
            {createdId && (
              <Link
                className="workspace-inline-link me-auto"
                href={"/my-templates/" + createdId}
              >
                继续编辑已保存稿件
              </Link>
            )}
            <Button variant="ghost" onPress={() => setDialog(undefined)}>
              关闭
            </Button>
            <Button
              type="submit"
              variant="outline"
              isPending={action === "save"}
              isDisabled={readOnly || !!action || (!!row && !isDirty)}
            >
              保存草稿
            </Button>
            <Button
              type="button"
              onPress={() => void save(true)()}
              isDisabled={readOnly || !!action || (published && !isDirty)}
              isPending={action === "save"}
            >
              保存并提审
            </Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        title={pending || published ? "审核状态" : "公开材料预览"}
        open={dialog === "review"}
        onClose={() => setDialog(undefined)}
        dismissible={!action}
        wide
        className="author-preview-dialog"
      >
        {row && (
          <div className="grid gap-3">
            {pending ? (
              <p role="status">当前提交版本已锁定，修改前请先撤回。</p>
            ) : published ? (
              <p role="status">
                {row.active
                  ? "已发布版本可在模板中心浏览。"
                  : "已发布版本当前已下架。"}
              </p>
            ) : (
              <p>请检查公开的示例文字、图片和链接，确认已清理私人信息。</p>
            )}
            {row.reviewReason && <p>审核反馈：{row.reviewReason}</p>}
            <div className="community-author-preview">
              <ResumePaper
                markdown={row.draft.markdown}
                appearance={row.draft.appearance}
              />
            </div>
            {!readOnly && !published && (
              <Checkbox
                isSelected={confirmed}
                onChange={setConfirmed}
                isDisabled={!!action}
              >
                <Checkbox.Content>
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <Label>我已预览，完成隐私清理并确认原创与公开授权</Label>
                </Checkbox.Content>
              </Checkbox>
            )}
            {restriction && <p role="alert">{restriction}</p>}
            {error && <p role="alert">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {pending ? (
                <Button
                  variant="outline"
                  isPending={action === "withdraw"}
                  isDisabled={!!restriction || !!action}
                  onPress={() => void changeReview("withdraw")}
                >
                  撤回修改
                </Button>
              ) : published ? (
                row.active && (
                  <Link className="workspace-inline-link" href="/templates">
                    前往模板中心
                  </Link>
                )
              ) : (
                <Button
                  isDisabled={
                    !confirmed || readOnly || !!action || !!draftChanged
                  }
                  isPending={action === "submit"}
                  onPress={() => void changeReview("submit")}
                >
                  确认提交审核
                </Button>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
