"use client";
import { useState } from "react";
import { Button } from "@heroui/react";
import { Sparkles } from "lucide-react";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { Dialog } from "@/components/ui/overlay/dialog";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { useNotice } from "@/components/common/feedback/notice-provider";
import type { Resume } from "@/types/business/resume/model";
import {
  translationLanguages,
  type TranslationLanguage,
} from "@/features/resume/translation/translation";
import {
  prepareDocumentTranslation,
  translateDocument,
  type DocumentTranslation,
} from "@/features/resume/translation/translate-document";

/** 协作 AI 助手，整篇翻译沿用编辑器的逐块生成与原稿检查。 */
export function AIDialog({
  id,
  share,
  selection,
  disabled,
  onRefresh,
  onApplyTranslation,
}: {
  id: string;
  share?: string;
  selection: string;
  disabled: boolean;
  onRefresh: () => void;
  onApplyTranslation: (translation: DocumentTranslation) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false),
    [task, setTask] = useState<"diagnose" | "polish" | "translate">("diagnose"),
    [scope, setScope] = useState<"all" | "selection">("all"),
    [language, setLanguage] = useState<TranslationLanguage>("英语"),
    [busy, setBusy] = useState(false),
    [original, setOriginal] = useState(""),
    [expected, setExpected] = useState(""),
    [result, setResult] = useState<string | DocumentTranslation>(""),
    [error, setError] = useState("");
  const status = useStatus(),
    session = useSession(),
    notice = useNotice(),
    route = status.data?.config.ai[task];
  const suffix = share ? "?share=" + encodeURIComponent(share) : "";
  const documentTranslation = task === "translate" && scope === "all";

  /** 保存生成时的云端原稿，整篇译文只由现有节点的文字片段组成。 */
  async function submit() {
    if (!route?.enabled || busy) return;
    setBusy(true);
    setError("");
    setResult("");
    try {
      const live = await api<{ resume: Resume }>("resumes/" + id + suffix);
      const text = scope === "all" ? live.resume.markdown : selection;
      if (!text.trim()) throw Error("请先选择要处理的内容");
      setOriginal(text);
      setExpected(live.resume.markdown);
      if (documentTranslation) {
        const translated = await translateDocument(
          prepareDocumentTranslation(text),
          language,
          route,
        );
        setResult(translated);
        return;
      }
      const r = await api<{ text: string }>("ai", "POST", {
        task,
        text,
        consent: true,
        revision: route?.revision,
      });
      setResult(r.text);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "AI 调用失败，请重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  /** 整篇译文写入实时编辑器，其他 AI 操作沿用既有替换接口。 */
  async function replace() {
    setBusy(true);
    setError("");
    try {
      if (typeof result === "string") {
        await api("resumes/" + id + "/ai-apply" + suffix, "POST", {
          expected,
          original,
          replacement: result,
          scope,
        });
        onRefresh();
      } else if (!(await onApplyTranslation(result))) {
        return;
      }
      notice("已替换，修改前版本已备份");
      setOpen(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "应用建议失败，请重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        isDisabled={disabled}
        onPress={() => {
          setOpen(true);
          setResult("");
          setError("");
        }}
      >
        <Sparkles size={15} />
        AI 助手
      </Button>
      <Dialog
        open={open}
        dismissible={!busy}
        onClose={() => !busy && setOpen(false)}
        title="让表达更进一步"
        description="由你决定提交范围与是否采用建议。"
        wide
      >
        <div className="form-stack">
          <div className="platform-fields">
            <StudioSelect
              label="AI 任务"
              showLabel
              value={task}
              disabled={busy}
              onChange={(value) => {
                setTask(value as typeof task);
                setResult("");
                setError("");
              }}
              options={[
                { id: "diagnose", label: "简历诊断" },
                { id: "polish", label: "内容润色" },
                { id: "translate", label: "语言翻译" },
              ]}
            />
            {documentTranslation && (
              <StudioSelect
                label="目标语言"
                showLabel
                value={language}
                disabled={busy}
                options={translationLanguages.map((value) => ({
                  id: value,
                  label: value,
                }))}
                onChange={(value) => {
                  setLanguage(value as TranslationLanguage);
                  setResult("");
                  setError("");
                }}
              />
            )}
            <StudioSelect
              label="发送范围"
              showLabel
              value={scope}
              disabled={busy}
              onChange={(value) => {
                setScope(value as typeof scope);
                setResult("");
                setError("");
              }}
              options={[
                { id: "all", label: "整份正文" },
                {
                  id: "selection",
                  label: "选中内容所在段落",
                  disabled: !selection,
                },
              ]}
            />
          </div>
          <section className="ai-consent">
            <b>将发送给：{route?.name || "未配置"}</b>
            <p>
              范围：
              {documentTranslation
                ? `整份简历中可翻译的文字，翻译为${language}`
                : task === "translate"
                  ? "选中内容所在完整段落（目标语言由任务配置）"
                  : scope === "all"
                    ? "整份 Markdown 正文"
                    : "选中内容所在完整段落（保留格式）"}
              。不发送证件照和 Markdown 图片。
              {session.data?.user?.admin
                ? "管理员调用计入平台预算。"
                : "使用账号的每日 AI 额度，失败不扣次数。"}
            </p>
            {!route?.enabled && (
              <p className="text-danger" role="status">
                这个 AI 任务尚未启用。
              </p>
            )}
          </section>
          {error && (
            <p className="text-sm font-medium text-danger" role="alert">
              {error}
            </p>
          )}
          <Button
            className="primary-btn"
            isDisabled={!route?.enabled || busy}
            isPending={busy}
            onPress={submit}
          >
            确认发送并
            {task === "diagnose" ? "诊断" : task === "polish" ? "润色" : "翻译"}
          </Button>
          {result && (
            <>
              <div className="compare-grid">
                <div>
                  <b>原文</b>
                  <pre>{original}</pre>
                </div>
                <div>
                  <b>{task === "diagnose" ? "诊断建议" : "建议替换为"}</b>
                  <pre>
                    {typeof result === "string" ? result : result.markdown}
                  </pre>
                </div>
              </div>
              {task !== "diagnose" && (
                <div className="dialog-actions">
                  <span className="muted">
                    应用前保存历史；原稿若已变化，会要求重新对比。
                  </span>
                  <Button
                    className="primary-btn"
                    isPending={busy}
                    onPress={replace}
                  >
                    确认替换成这段内容
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </Dialog>
    </>
  );
}
