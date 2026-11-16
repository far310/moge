"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button, Input, Label, Switch, TextField } from "@heroui/react";
import { Check, Copy, ExternalLink, Link2, Share2 } from "lucide-react";
import type { Resume } from "@/lib/model";
import { api, useSession, useStatus } from "@/lib/platform-client";
import { Dialog } from "./dialog";
import { useNotice } from "./providers";
import { WalletControl } from "./platform/wallet";
import styles from "./resume-share.module.css";

type Share = {
  token: string;
  shortCode?: string | null;
  mode: "preview" | "edit";
  enabled: boolean;
  pdf: boolean;
};
type Sharing = { id?: string; share?: Share };

export function ResumeShare({ resume }: { resume: Resume }) {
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
      {open && <ShareDialog resume={resume} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({
  resume,
  onClose,
}: {
  resume: Resume;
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
    queryKey: ["private-local-share", user?.id, resume.id],
    enabled: !!user && !!status.data?.database,
    retry: false,
    queryFn: async (): Promise<Sharing> => {
      const claims =
        await api<{ localId: string; documentId: string }[]>("claims");
      const id = claims.find(
        (claim) => claim.localId === resume.id,
      )?.documentId;
      if (!id) return {};
      const shares = await api<Share[]>("resumes/" + id + "/shares");
      return { id, share: shares.find((item) => item.mode === "preview") };
    },
  });
  const share = sharing.data?.share;
  const url = share
    ? window.location.origin + "/s/" + (share.shortCode ?? share.token)
    : "";
  const ready = !!user && !!status.data?.database;
  const failure =
    error ||
    sharing.error?.message ||
    session.error?.message ||
    status.error?.message;

  async function save(
    enabled: boolean,
    publish = false,
    allowPdf = share?.pdf ?? pdf,
  ) {
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      let id = sharing.data?.id;
      if (!id) {
        const created = await api<{ id: string }>("claims", "POST", {
          resume,
          choice: "copy",
        });
        id = created.id;
      }
      await api("resumes/" + id + "/shares", "POST", {
        mode: "preview",
        enabled,
        pdf: allowPdf,
        publish,
        ...(publish ? { snapshot: resume } : {}),
      });
      const result = await sharing.refetch();
      if (result.isError) throw result.error;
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
            <Switch
              isSelected={share?.pdf ?? pdf}
              isDisabled={busy}
              onChange={(value) => {
                if (share) void save(share.enabled, false, value);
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
                    onPress={() => void save(false)}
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
                    onPress={() => void save(true, true)}
                  >
                    更新公开版本
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  isPending={busy}
                  onPress={() => void save(true, true)}
                >
                  <Share2 size={14} />
                  {share ? "重新开启并发布" : "发布并生成链接"}
                </Button>
              )}
            </div>
            {sharing.data.id && (
              <Link className={styles.cloud} href={"/cloud/" + sharing.data.id}>
                前往云端管理共同编辑与访问统计
                <ExternalLink size={12} />
              </Link>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
