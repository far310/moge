"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, useSession, useStatus } from "@/lib/platform-client";
import { WalletControl } from "./wallet";
import { Brand } from "../shell";
import { BrandLoading } from "../brand/folded-paper-loader";
import type { Resume } from "@/lib/model";
const Canvas = dynamic(() => import("./collaborative-canvas"), {
  ssr: false,
  loading: () => <BrandLoading label="正在载入协作编辑器…" />,
});
export type Join = {
  token: string;
  room: string;
  epoch: number;
  readonly: boolean;
  owner: boolean;
  wallet: string;
  url: string;
};
export function CloudEditor({ id, share }: { id: string; share?: string }) {
  const [exclusive, setExclusive] = useState(false);
  const session = useSession(),
    status = useStatus(),
    u = session.data?.user;
  const suffix = share ? "?share=" + encodeURIComponent(share) : "";
  const document = useQuery({
    queryKey: ["private-document", u?.id, id, share],
    queryFn: () =>
      api<{ resume: Resume; owner: boolean }>("resumes/" + id + suffix),
    enabled: !!u,
    retry: false,
    staleTime: 0,
  });
  const join = useQuery({
    queryKey: ["private-join", u?.id, id, share],
    queryFn: () => api<Join>("resumes/" + id + "/join" + suffix, "POST"),
    enabled: !!u && !!document.data && !!status.data?.collaboration,
    refetchInterval: exclusive ? false : 5000,
    staleTime: 0,
    retry: false,
  });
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
  if ((!document.data && document.error) || (!join.data && join.error))
    return (
      <div className="public-shell">
        <Brand />
        <section className="platform-panel" role="alert">
          <h1>暂时无法打开这份简历</h1>
          <p>{document.error?.message || join.error?.message}</p>
          <Link href="/account">返回云端空间</Link>
        </section>
      </div>
    );
  if (!status.data?.collaboration && document.data)
    return (
      <div className="public-shell">
        <Brand />
        <section className="platform-panel">
          <h1>{document.data.resume.title}</h1>
          <p>实时协作服务尚未配置。请配置协作地址与服务端密钥后再编辑。</p>
          <Link href="/account">返回云端空间</Link>
        </section>
      </div>
    );
  if (!document.data || !join.data)
    return <div className="empty-state">正在安全连接云端原稿…</div>;
  return (
    <Canvas
      key={join.data.room + ":" + u.id}
      id={id}
      share={share}
      initial={document.data.resume}
      accessError={document.error?.message || join.error?.message}
      join={join.data}
      onExclusive={setExclusive}
      onRefresh={() => {
        void document.refetch();
        void join.refetch();
      }}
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
