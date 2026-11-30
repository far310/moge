"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@heroui/react";
import { useSession } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import {
  translationLanguages,
  type TranslationLanguage,
} from "@/features/resume/translation/translation";
import {
  prepareDocumentTranslation,
  translateDocument,
  type DocumentTranslation,
} from "@/features/resume/translation/translate-document";
import { Dialog } from "@/components/ui/overlay/dialog";
import { StudioSelect } from "@/components/ui/selection/studio-select";

/** 预览已按原稿结构组合的整篇译文，用户确认后才交给原有保存流程。 */
export function ResumeTranslation({
  markdown,
  onClose,
  onApply,
}: {
  markdown: string;
  onClose: () => void;
  onApply: (
    original: string,
    translated: DocumentTranslation,
  ) => boolean | Promise<boolean>;
}) {
  const [language, setLanguage] = useState<TranslationLanguage>("英语");
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState("");
  const [result, setResult] = useState<DocumentTranslation | null>(null);
  // 错误留在当前弹窗里，用户可以看到原因再重试。
  const [error, setError] = useState("");
  const session = useSession();
  const status = useStatus();
  const route = status.data?.config.ai.translate;
  const prepared = useMemo(() => {
    try {
      return prepareDocumentTranslation(markdown);
    } catch {
      return null;
    }
  }, [markdown]);
  const overLimit =
    !!route && !!prepared && prepared.inputLength > route.inputLimit;

  /** 按生成时的原稿准备候选译文，原稿在审核期间的变化由写回入口检查。 */
  async function translate() {
    if (
      !route?.enabled ||
      !session.data?.user ||
      !prepared?.blocks.length ||
      overLimit ||
      busy
    )
      return;
    setBusy(true);
    setError("");
    setResult(null);
    setOriginal(markdown);
    try {
      setResult(await translateDocument(prepared, language, route));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "翻译失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  /** 等备份和写回完成再关闭，避免一次预览重复保存。 */
  async function applyTranslation() {
    if (!result || busy) return;
    setBusy(true);
    setError("");
    try {
      if (await onApply(original, result)) onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "应用译文失败，请重试。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      dismissible={!busy}
      title="翻译简历"
      description="逐块翻译正文，保留原有排版和样式，确认后应用。"
      wide
    >
      <div className="form-stack">
        <StudioSelect
          label="目标语言"
          showLabel
          value={language}
          disabled={busy}
          options={translationLanguages.map((language) => ({
            id: language,
            label: language,
          }))}
          onChange={(language) => {
            setLanguage(language as TranslationLanguage);
            setResult(null);
            setError("");
          }}
        />
        <section className="ai-consent" aria-live="polite">
          <b>将发送给：{route?.name || "未配置"}</b>
          <p>
            仅发送正文中可翻译的文字，翻译为{language}
            。图片、排版和样式保留在原稿中。
            {session.data?.user?.admin
              ? "管理员调用计入平台预算。"
              : "使用账号的每日 AI 额度，失败不扣次数。"}
          </p>
          {status.isPending || session.isPending ? (
            <p>正在检查翻译服务…</p>
          ) : status.isError || session.isError ? (
            <p className="text-danger" role="status">
              暂时无法连接翻译服务，请稍后重试。
            </p>
          ) : !session.data?.user ? (
            <p>
              请先<Link href="/account">连接钱包并登录</Link>，再使用翻译。
            </p>
          ) : !route?.enabled ? (
            <p className="text-danger" role="status">
              翻译服务尚未启用。
            </p>
          ) : !prepared ? (
            <p className="text-danger" role="status">
              暂时无法读取这份原稿的结构。
            </p>
          ) : !prepared.blocks.length ? (
            <p role="status">简历没有可翻译的正文。</p>
          ) : overLimit ? (
            <p className="text-danger" role="status">
              正文超过翻译服务的 {route.inputLimit} 字符限制。
            </p>
          ) : null}
        </section>
        {error && (
          <p className="text-sm font-medium text-danger" role="alert">
            {error}
          </p>
        )}
        <Button
          className="primary-btn"
          isDisabled={
            busy ||
            !route?.enabled ||
            !session.data?.user ||
            !prepared?.blocks.length ||
            overLimit
          }
          isPending={busy}
          onPress={translate}
        >
          确认发送并翻译
        </Button>
        {result && (
          <>
            <div className="compare-grid">
              <div>
                <b>原文</b>
                <pre>{original}</pre>
              </div>
              <div>
                <b>{language}译文</b>
                <pre>{result.markdown}</pre>
              </div>
            </div>
            <div className="dialog-actions">
              <span className="muted">
                应用前自动备份原稿，可从历史版本恢复。
              </span>
              <Button
                className="primary-btn"
                isPending={busy}
                isDisabled={busy}
                onPress={applyTranslation}
              >
                应用译文
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
