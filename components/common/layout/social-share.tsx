"use client";

import { useEffect, useId, useState } from "react";
import { Button, Input, Link, TextField } from "@heroui/react";
import { Copy, QrCode, Share2 } from "lucide-react";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { Dialog } from "@/components/ui/overlay/dialog";

/** 公开页面的分享入口。path 含标准路径，省略时分享浏览器当前路径。 */
export function SocialShare({ path, title }: { path?: string; title: string }) {
  const [url, setUrl] = useState("");
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onPress={() => {
          setUrl(
            new URL(path ?? window.location.pathname, window.location.origin)
              .href,
          );
        }}
      >
        <Share2 size={15} aria-hidden="true" />
        分享此页
      </Button>
      {url && (
        <Dialog open onClose={() => setUrl("")} title="分享此页">
          <SocialShareActions url={url} title={title} />
        </Dialog>
      )}
    </>
  );
}

/** 为已经发布的地址提供社交平台、微信扫码和系统分享入口。 */
export function SocialShareActions({
  url,
  title,
}: {
  url: string;
  title: string;
}) {
  const notice = useNotice();
  const qrId = useId();
  const [showQr, setShowQr] = useState(false);
  // null 表示正在生成，空字符串表示生成失败。
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [canShare, setCanShare] = useState(false);
  const tweet =
    "https://twitter.com/intent/tweet?" +
    new URLSearchParams({ text: title, url });
  const linkedIn =
    "https://www.linkedin.com/sharing/share-offsite/?" +
    new URLSearchParams({ url });

  useEffect(() => setCanShare(typeof navigator.share === "function"), []);

  /** 第一次打开微信选项时在浏览器生成二维码，分享地址无需发送给二维码服务。 */
  async function toggleQr() {
    setShowQr(!showQr);
    if (showQr || qr) return;
    setQr(null);
    try {
      const { default: createQr } = await import("qrcode-generator");
      const code = createQr(0, "M");
      code.addData(url);
      code.make();
      setQr(code.createDataURL(5, 20));
    } catch {
      setQr("");
    }
  }

  /** 在支持的浏览器唤起系统面板，由用户选择已安装的应用。 */
  async function nativeShare() {
    setError("");
    try {
      await navigator.share({ title, url });
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError")
        return;
      setError("系统分享暂不可用，请复制链接后分享。");
    }
  }

  /** 复制标准链接，复制权限不足时保留可手动选中的地址。 */
  async function copyLink() {
    setError("");
    try {
      await navigator.clipboard.writeText(url);
      notice("链接已复制");
    } catch {
      setError("自动复制失败，请选中链接手动复制。");
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        role="group"
        aria-label="分享方式"
        className="flex flex-wrap items-center gap-2"
      >
        <Link
          href={tweet}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-9 px-2"
        >
          X / Twitter <Link.Icon />
        </Link>
        <Link
          href={linkedIn}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-9 px-2"
        >
          LinkedIn <Link.Icon />
        </Link>
        <Button
          size="sm"
          variant="outline"
          onPress={toggleQr}
          aria-expanded={showQr}
          aria-controls={qrId}
        >
          <QrCode size={15} aria-hidden="true" /> 微信扫码
        </Button>
        {canShare && (
          <Button size="sm" variant="outline" onPress={nativeShare}>
            系统分享
          </Button>
        )}
        <Button size="sm" variant="outline" onPress={copyLink}>
          <Copy size={15} aria-hidden="true" /> 复制分享地址
        </Button>
      </div>
      <div id={qrId} hidden={!showQr}>
        {qr && (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-default p-3 text-sm">
            <img
              className="h-auto w-48 max-w-full [image-rendering:pixelated]"
              src={qr}
              alt="分享链接二维码"
            />
            <p>用微信扫一扫打开，再从右上角菜单转发。</p>
          </div>
        )}
        {showQr && qr === null && <p role="status">正在生成二维码…</p>}
        {showQr && qr === "" && (
          <p role="alert">二维码生成失败，可以复制链接发到微信。</p>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      {/* 微信和剪贴板权限受限时，仍可手动选中地址。 */}
      {(showQr || error) && (
        <TextField isReadOnly>
          <Input
            aria-label="分享地址"
            value={url}
            onFocus={(event) => event.target.select()}
          />
        </TextField>
      )}
    </div>
  );
}
