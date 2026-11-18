"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/http/platform-client";
import { useSession } from "@/features/account/session/queries";
import { useStatus } from "@/features/platform/availability/queries";
import { WalletControl } from "@/components/business/account/wallet/wallet";
import { Brand } from "@/components/common/layout/public-shell";
import type { Resume } from "@/types/business/resume/model";
import { CloudStudio } from "./cloud-studio";
import type { Join } from "@/types/business/editor/sync";

/** 根据文档状态选择单人 HTTP 同步或实时协作，并保持会话标识稳定。 */
export function CloudEditor({
  id,
  share,
  variant = "default",
}: {
  id: string;
  share?: string;
  variant?: "default" | "simple";
}) {
  const session = useSession(),
    status = useStatus(),
    u = session.data?.user;
  const suffix = share ? "?share=" + encodeURIComponent(share) : "";
  const document = useQuery({
    queryKey: ["private-document", u?.id, id, share],
    queryFn: () =>
      api<{
        resume: Resume;
        owner: boolean;
        collaborative?: boolean;
        state?: string;
        epoch?: number;
      }>("resumes/" + id + suffix),
    enabled: !!u,
    retry: false,
    staleTime: 0,
  });
  const realtime = !!share || document.data?.collaborative !== false;
  const join = useQuery({
    queryKey: ["private-join", u?.id, id, share],
    queryFn: () => api<Join>("resumes/" + id + "/join" + suffix, "POST"),
    enabled: !!u && !!document.data && realtime && !!status.data?.collaboration,
    refetchInterval: 5000,
    staleTime: 0,
    retry: false,
  });
  if (session.isPending)
    return <div className="empty-state">正在检查账号身份…</div>;
  if (!u)
    return (
      <div className="public-shell">
        <Brand />
        <section className="platform-panel">
          <h1>登录后，一起完善这份简历。</h1>
          <p>预览可以免登录；编辑原稿需要钱包签名。</p>
          <WalletControl />
          <Link href="/account" className="text-btn">
            账号与云端空间
          </Link>
        </section>
      </div>
    );
  if (
    (!document.data && document.error) ||
    (realtime && !join.data && join.error)
  )
    return (
      <div className="public-shell">
        <Brand />
        <section className="platform-panel" role="alert">
          <h1>暂时无法打开这份简历</h1>
          <p>{document.error?.message || join.error?.message}</p>
          <Link href="/resumes">返回我的简历</Link>
        </section>
      </div>
    );
  if (document.data && u && !realtime && document.data.state) {
    const soloJoin: Join = {
      token: "",
      room: id + ":" + document.data.epoch,
      epoch: document.data.epoch ?? 0,
      readonly: false,
      owner: document.data.owner,
      wallet: u.wallet,
      url: "",
    };
    return (
      <CloudStudio
        key={JSON.stringify([u.id, id, soloJoin.epoch, "http"])}
        id={id}
        initial={document.data.resume}
        join={soloJoin}
        httpState={document.data.state}
        accessError={document.error?.message}
        onRefresh={() => {
          void document.refetch();
        }}
        variant={variant}
      />
    );
  }
  if (realtime && !status.data?.collaboration && document.data)
    return (
      <div className="public-shell">
        <Brand />
        <section className="platform-panel">
          <h1>{document.data.resume.title}</h1>
          <p>实时协作服务尚未配置。请配置协作地址与服务端密钥后再编辑。</p>
          <Link href="/resumes">返回我的简历</Link>
        </section>
      </div>
    );
  if (!document.data || !join.data)
    return <div className="empty-state">正在安全连接云端原稿…</div>;
  return (
    <CloudStudio
      key={JSON.stringify([u.id, share, join.data.room, join.data.url])}
      id={id}
      share={share}
      initial={document.data.resume}
      accessError={document.error?.message || join.error?.message}
      join={join.data}
      onRefresh={() => {
        void document.refetch();
        void join.refetch();
      }}
      variant={variant}
    />
  );
}
export function CollaborativeLink({ token }: { token: string }) {
  const session = useSession(),
    u = session.data?.user;
  const link = useQuery({
    queryKey: ["private-collaborate", token, u?.id],
    queryFn: () => api<{ id: string }>("collaborate/" + token),
    enabled: !!u,
    retry: false,
  });
  if (!u)
    return (
      <div className="public-shell">
        <Brand />
        <section className="platform-panel">
          <h1>让好的表达，在协作中成形。</h1>
          <p>请连接钱包并签名登录，随后即可编辑共享原稿。</p>
          <WalletControl />
        </section>
      </div>
    );
  if (link.error)
    return (
      <div className="empty-state" role="alert">
        {link.error.message}
      </div>
    );
  if (!link.data) return <div className="empty-state">正在检查编辑授权…</div>;
  return <CloudEditor id={link.data.id} share={token} />;
}
