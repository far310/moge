"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Input, Label, Switch, TextField } from "@heroui/react";
import {
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Share2,
} from "lucide-react";
import type { Resume } from "@/types/business/resume/model";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { Dialog } from "@/components/ui/overlay/dialog";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { SocialShareActions } from "@/components/common/layout/social-share";
import { WalletControl } from "../account/wallet/wallet";
import styles from "./resume-share.module.css";

type Share = {
  id?: string;
  token: string;
  shortCode?: string | null;
  mode: "preview" | "edit";
  enabled: boolean;
  pdf: boolean;
};
type Analytics = {
  totals: {
    day: string;
    views: number;
    visitors: number;
    downloads: number;
  }[];
  sources: { source: string; count: number }[];
};
type Sharing = { id?: string; preview?: Share; edit?: Share };

export function ResumeShare({
  resume,
  cloudDocumentId,
  beforeShare,
  onEditSharingChange,
}: {
  resume: Resume;
  cloudDocumentId?: string;
  beforeShare?: () => Promise<void>;
  onEditSharingChange?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        aria-label="分享简历"
        variant="outline"
        onPress={() => setOpen(true)}
      >
        <Share2 size={15} />
        <span>分享</span>
      </Button>
      {open && (
        <ShareDialog
          resume={resume}
          cloudDocumentId={cloudDocumentId}
          beforeShare={beforeShare}
          onEditSharingChange={onEditSharingChange}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** 管理简历发布和协作设置，社交分享入口仅接收已启用的预览地址。 */
function ShareDialog({
  resume,
  cloudDocumentId,
  beforeShare,
  onEditSharingChange,
  onClose,
}: {
  resume: Resume;
  cloudDocumentId?: string;
  beforeShare?: () => Promise<void>;
  onEditSharingChange?: () => void;
  onClose: () => void;
}) {
  const session = useSession(),
    status = useStatus(),
    notice = useNotice();
  const user = session.data?.user;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pdf, setPdf] = useState(false);
  const [copied, setCopied] = useState(false);
  const sharing = useQuery({
    queryKey: ["private-local-share", user?.id, cloudDocumentId || resume.id],
    enabled: !!user && !!status.data?.database,
    retry: false,
    queryFn: async (): Promise<Sharing> => {
      let id = cloudDocumentId;
      if (!id) {
        const claims =
          await api<{ localId: string; documentId: string }[]>("claims");
        id = claims.find((claim) => claim.localId === resume.id)?.documentId;
      }
      if (!id) return {};
      const shares = await api<Share[]>("resumes/" + id + "/shares");
      return {
        id,
        preview: shares.find((item) => item.mode === "preview"),
        edit: shares.find((item) => item.mode === "edit"),
      };
    },
  });
  const share = sharing.data?.preview;
  const editShare = sharing.data?.edit;
  const url = share
    ? window.location.origin + "/s/" + (share.shortCode ?? share.token)
    : "";
  const editUrl = editShare
    ? window.location.origin + "/c/" + editShare.token
    : "";
  const ready = !!user && !!status.data?.database;
  const analytics = useQuery({
    queryKey: ["private-share-analytics", sharing.data?.id],
    enabled: ready && !!sharing.data?.id,
    retry: false,
    queryFn: () =>
      api<Analytics>("resumes/" + sharing.data!.id + "/analytics"),
  });
  const failure =
    error ||
    sharing.error?.message ||
    session.error?.message ||
    status.error?.message;

  async function ensureDocumentId() {
    let id = cloudDocumentId || sharing.data?.id;
    if (!id) {
      const created = await api<{ id: string }>("claims", "POST", {
        resume,
        choice: "copy",
      });
      id = created.id;
    }
    return id;
  }

  async function savePreview(
    enabled: boolean,
    publish = false,
    allowPdf = share?.pdf ?? pdf,
  ) {
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      await beforeShare?.();
      const id = await ensureDocumentId();
      await api("resumes/" + id + "/shares", "POST", {
        mode: "preview",
        enabled,
        pdf: allowPdf,
        publish,
        ...(publish ? { snapshot: resume } : {}),
      });
      const result = await sharing.refetch();
      if (result.isError) throw result.error;
      if (sharing.data?.id) await analytics.refetch();
      notice(
        !enabled
          ? "分享已关闭，链接不再可访问"
          : publish
            ? "已发布当前版本"
            : "分享设置已保存",
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "分享失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(enabled: boolean) {
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    try {
      await beforeShare?.();
      const id = await ensureDocumentId();
      await api("resumes/" + id + "/shares", "POST", {
        mode: "edit",
        enabled,
        publish: false,
      });
      const result = await sharing.refetch();
      if (result.isError) throw result.error;
      notice(enabled ? "协作编辑已开启" : "协作编辑已关闭");
      onEditSharingChange?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "设置失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  const totals = analytics.data?.totals.reduce(
    (summary, row) => ({
      views: summary.views + row.views,
      visitors: summary.visitors + row.visitors,
      downloads: summary.downloads + row.downloads,
    }),
    { views: 0, visitors: 0, downloads: 0 },
  );

  return (
    <Dialog
      open
      onClose={onClose}
      dismissible={!busy}
      title="分享简历"
      description="发布当前版本，持链接的人无需登录即可查看。"
      className={styles.dialog}
    >
      <div className={styles.content}>
        <div className={styles.summary}>
          <Link2 size={19} />
          <div>
            <b>{resume.title}</b>
            <p>正文、照片和排版一起分享</p>
          </div>
          <span>{share?.enabled ? "已开启" : "未公开"}</span>
        </div>
        {(status.isPending || session.isPending) && (
          <p role="status">正在检查分享服务…</p>
        )}
        {status.data && !status.data.database && (
          <p role="status">
            云端分享暂不可用，请配置云端服务后重试。本地内容已保存。
          </p>
        )}
        {!user && status.data?.database && (
          <div className={styles.login}>
            <p>登录后发布这份简历。仅在你点击发布时上传当前内容。</p>
            <WalletControl />
          </div>
        )}
        {ready && sharing.isPending && <p role="status">正在读取分享设置…</p>}
        {failure && (
          <div role="alert" className={styles.error}>
            <p>{failure}</p>
            <Button
              size="sm"
              variant="ghost"
              isDisabled={busy}
              onPress={() => {
                setError("");
                void sharing.refetch();
                void session.refetch();
                void status.refetch();
              }}
            >
              重新加载
            </Button>
          </div>
        )}
        {ready && sharing.isSuccess && (
          <>
            {share && (
              <TextField isReadOnly className={styles.field}>
                <Label>预览链接</Label>
                <div className={styles.link}>
                  <Input
                    aria-label="预览链接"
                    value={url}
                    onFocus={(event) => event.target.select()}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={!share.enabled || busy}
                    aria-label="复制链接"
                    onPress={async () => {
                      try {
                        await navigator.clipboard.writeText(url);
                        setCopied(true);
                        notice("链接已复制");
                      } catch {
                        setError("复制失败，请选中上方链接手动复制");
                      }
                    }}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? "已复制" : "复制"}
                  </Button>
                </div>
              </TextField>
            )}
            {share?.enabled && (
              <SocialShareActions key={url} url={url} title="墨格 MOGE · 简历预览" />
            )}
            <Switch
              isSelected={share?.pdf ?? pdf}
              isDisabled={busy}
              onChange={(value) => {
                if (share) void savePreview(share.enabled, false, value);
                else setPdf(value);
              }}
              aria-label="允许下载 PDF"
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
                <Label>允许下载 PDF</Label>
              </Switch.Content>
            </Switch>
            <Switch
              isSelected={editShare?.enabled ?? false}
              isDisabled={busy}
              onChange={(value) => void saveEdit(value)}
              aria-label="允许协作者编辑"
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
                <Label>允许协作者编辑</Label>
              </Switch.Content>
            </Switch>
            {editShare && (
              <TextField isReadOnly className={styles.field}>
                <Label>协作编辑链接</Label>
                <div className={styles.link}>
                  <Input
                    aria-label="协作编辑链接"
                    value={editUrl}
                    onFocus={(event) => event.target.select()}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={!editShare.enabled || busy}
                    aria-label="复制协作链接"
                    onPress={async () => {
                      try {
                        await navigator.clipboard.writeText(editUrl);
                        notice("协作链接已复制");
                      } catch {
                        setError("复制失败，请选中上方链接手动复制");
                      }
                    }}
                  >
                    <Copy size={14} />
                    复制
                  </Button>
                </div>
                <p className={styles.fieldNote}>
                  协作者需要连接钱包并签名登录，才能修改原稿。
                </p>
              </TextField>
            )}
            <p className={styles.note}>
              {share && !share.enabled
                ? "链接已关闭。重新开启会沿用原链接。"
                : "只展示已发布的版本。后续修改需点击“更新公开版本”，可随时关闭分享。"}
            </p>
            <div className={styles.actions}>
              {share?.enabled ? (
                <>
                  <Button
                    size="sm"
                    variant="danger-soft"
                    isDisabled={busy}
                    onPress={() => void savePreview(false)}
                  >
                    关闭分享
                  </Button>
                  <a
                    className={styles.open}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    打开预览
                    <ExternalLink size={13} />
                  </a>
                  <Button
                    size="sm"
                    isPending={busy}
                    onPress={() => void savePreview(true, true)}
                  >
                    更新公开版本
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  isPending={busy}
                  onPress={() => void savePreview(true, true)}
                >
                  <Share2 size={14} />
                  {share ? "重新开启并发布" : "发布并生成链接"}
                </Button>
              )}
            </div>
            <section className={styles.analytics} aria-label="分享统计">
              <div className={styles.analyticsHeading}>
                <div>
                  <b>
                    <BarChart3 size={14} /> 分享统计
                  </b>
                  <p>仅统计公开预览的访问与 PDF 下载，不展示访客身份。</p>
                </div>
              </div>
              {analytics.isPending && <p className={styles.muted}>正在读取统计…</p>}
              {analytics.error && (
                <p className={styles.muted}>统计暂时不可用。</p>
              )}
              {analytics.data && (
                <>
                  <div className={styles.metrics}>
                    <span><b>{totals?.views ?? 0}</b>访问</span>
                    <span><b>{totals?.visitors ?? 0}</b>访客估计</span>
                    <span><b>{totals?.downloads ?? 0}</b>PDF 下载</span>
                  </div>
                  {!analytics.data.totals.length && (
                    <p className={styles.muted}>还没有分享访问记录。</p>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </div>
    </Dialog>
  );
}
