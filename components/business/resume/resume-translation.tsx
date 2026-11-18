"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@heroui/react";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import {
  translationLanguages,
  type TranslationLanguage,
} from "@/features/resume/translation/translation";
import { Dialog } from "@/components/ui/overlay/dialog";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { StudioSelect } from "@/components/ui/selection/studio-select";

export function ResumeTranslation({
  markdown,
  onClose,
  onApply,
}: {
  markdown: string;
  onClose: () => void;
  onApply: (original: string, translated: string) => boolean | Promise<boolean>;
}) {
  const [language, setLanguage] = useState<TranslationLanguage>("英语");
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState("");
  const [result, setResult] = useState("");
  const session = useSession();
  const status = useStatus();
  const notice = useNotice();
  const route = status.data?.config.ai.translate;

  async function translate() {
    if (!route?.enabled || !session.data?.user || busy) return;
    setBusy(true);
    setResult("");
    setOriginal(markdown);
    try {
      const response = await api<{ text: string }>("ai", "POST", {
        task: "translate",
        text: markdown,
        targetLanguage: language,
        consent: true,
        revision: route.revision,
      });
      setResult(response.text);
    } catch (error) {
      notice((error as Error).message);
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
      description="保留 Markdown 排版，确认译文后再应用到简历。"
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
            setResult("");
          }}
        />
        <section className="ai-consent" aria-live="polite">
          <b>将发送给：{route?.name || "未配置"}</b>
          <p>
            发送整份简历正文，翻译为{language}；不发送证件照和正文中的图片。
            使用账号的每日 AI 额度，失败不扣次数。
          </p>
          {status.isPending || session.isPending ? (
            <p>正在检查翻译服务…</p>
          ) : status.isError || session.isError ? (
            <p role="status">暂时无法连接翻译服务，请稍后重试。</p>
          ) : !session.data?.user ? (
            <p>
              请先<Link href="/account">连接钱包并登录</Link>，再使用翻译。
            </p>
          ) : !route?.enabled ? (
            <p role="status">翻译服务尚未启用。</p>
          ) : markdown.length > route.inputLimit ? (
            <p role="status">
              正文超过翻译服务的 {route.inputLimit} 字符限制。
            </p>
          ) : null}
        </section>
        <Button
          className="primary-btn"
          isDisabled={
            busy ||
            !route?.enabled ||
            !session.data?.user ||
            !markdown.trim() ||
            markdown.length > (route?.inputLimit || 0)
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
                <pre>{result}</pre>
              </div>
            </div>
            <div className="dialog-actions">
              <span className="muted">
                应用前自动备份原稿，可从历史版本恢复。
              </span>
              <Button
                className="primary-btn"
                onPress={async () => {
                  if (await onApply(original, result)) onClose();
                }}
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
