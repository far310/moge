"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import type { EditorCloudSession } from "@/types/business/editor/session";
import { Editor } from "@/components/business/editor/shared/editor";
import { Brand } from "@/components/common/layout/public-shell";
import { api } from "@/lib/http/platform-client";
import type { Resume, Snapshot } from "@/types/business/resume/model";
import { project } from "@/features/editor/collaboration/content";
import { useNotice } from "@/components/common/feedback/notice-provider";
import type { Join, DocumentSyncReply } from "@/types/business/editor/sync";
import { HttpDocumentProvider } from "@/features/editor/collaboration/http-document-provider";

type Props = {
  id: string;
  share?: string;
  initial: Resume;
  join: Join;
  accessError?: string;
  onRefresh: () => void;
  httpState?: string;
  variant?: "default" | "simple";
};
type VersionRow = {
  id: string;
  label: string;
  createdAt: string;
  resume: Resume;
};

export function CloudStudio(props: Props) {
  const [runtime, setRuntime] = useState<{
    doc: Y.Doc;
    provider: HocuspocusProvider | HttpDocumentProvider;
  } | null>(null);
  const tokenRef = useRef(props.join.token);

  useEffect(() => {
    // Ticket renewal must not replace the document or reset the editor's UI.
    // Reconnecting sockets read the latest ticket from this stable callback.
    const renewed = tokenRef.current !== props.join.token;
    tokenRef.current = props.join.token;
    if (
      renewed &&
      runtime &&
      !(runtime.provider instanceof HttpDocumentProvider) &&
      !runtime.provider.isAuthenticated &&
      runtime.provider.configuration.websocketProvider.status === "connected"
    ) {
      runtime.provider.detach();
      runtime.provider.attach();
    }
  }, [props.join.token, runtime]);

  useEffect(() => {
    const doc = new Y.Doc();
    const provider =
      props.httpState !== undefined
        ? new HttpDocumentProvider({
            doc,
            state: props.httpState,
            epoch: props.join.epoch,
            send: (request) =>
              api<DocumentSyncReply>(
                "resumes/" + props.id + "/sync",
                "POST",
                request,
              ),
            onRefresh: props.onRefresh,
          })
        : new HocuspocusProvider({
            url: props.join.url,
            name: props.join.room,
            document: doc,
            token: () => tokenRef.current,
          });
    setRuntime({ doc, provider });
    return () => {
      if (provider instanceof HttpDocumentProvider) {
        void provider.close().finally(() => doc.destroy());
      } else {
        provider.destroy();
        doc.destroy();
      }
    };
  }, [props.join.room, props.join.url, props.httpState !== undefined]);

  if (!runtime) return <div className="empty-state">正在载入云端原稿…</div>;
  return <CloudStudioSession {...props} {...runtime} />;
}

function CloudStudioSession({
  id,
  share,
  initial,
  join,
  accessError,
  onRefresh,
  variant,
  doc,
  provider,
}: Props & {
  doc: Y.Doc;
  provider: HocuspocusProvider | HttpDocumentProvider;
}) {
  const queryClient = useQueryClient();
  const notice = useNotice();
  const [resume, setResume] = useState(initial);
  const [synced, setSynced] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [pending, setPending] = useState(true);
  const [connection, setConnection] = useState("connecting");
  const [error, setError] = useState(accessError || "");
  const [sourceDraft, setSourceDraft] = useState(initial.markdown);
  const [busy, setBusy] = useState(false);
  const suffix = share ? "?share=" + encodeURIComponent(share) : "";
  const draftKey = "moge.cloud-draft." + join.wallet.toLowerCase() + "." + id;
  const versions = useQuery({
    queryKey: ["private-history", join.wallet, id, share],
    queryFn: async () => {
      const rows = await api<VersionRow[]>(
        "resumes/" + id + "/history" + suffix,
      );
      return rows.map((row): Snapshot => ({
        id: row.id,
        label: row.label,
        savedAt: row.createdAt,
        resume: row.resume,
      }));
    },
    enabled: !join.readonly || join.owner,
    retry: false,
  });

  useEffect(() => {
    const render = (_: unknown, origin: unknown) => {
      try {
        const next = project(doc, initial);
        setResume(next);
        if (origin !== provider) {
          try {
            localStorage.setItem(draftKey + ".detached", JSON.stringify(next));
          } catch {
            // The recovery cache is optional; collaboration remains primary.
          }
        }
      } catch (cause) {
        setError((cause as Error).message);
      }
    };
    const onStatus = ({ status }: { status: string }) => setConnection(status);
    const onSynced = ({ state }: { state: boolean }) => {
      setSynced(state);
      if (state) {
        setError("");
        setHydrated(true);
        try {
          setResume(project(doc, initial));
        } catch {}
      }
    };
    const onUnsynced = ({ number }: { number: number }) => {
      setPending(number > 0);
      if (number === 0) {
        try {
          localStorage.removeItem(draftKey + ".detached");
        } catch {
          // Ignore unavailable browser storage after cloud sync succeeds.
        }
      }
    };
    const rejected = ({ reason }: { reason: string }) => {
      setError(reason || "协作鉴权失败，请重新检查登录与分享权限");
      setSynced(false);
    };
    const closed = () => {
      setSynced(false);
      setConnection("disconnected");
    };
    doc.on("update", render);
    provider.on("status", onStatus);
    provider.on("synced", onSynced);
    provider.on("unsyncedChanges", onUnsynced);
    provider.on("authenticationFailed", rejected);
    provider.on("close", closed);
    setConnection(
      provider instanceof HttpDocumentProvider
        ? provider.status
        : provider.configuration.websocketProvider.status,
    );
    if (provider.synced) {
      setSynced(true);
      setHydrated(true);
      setPending(provider.hasUnsyncedChanges);
      try {
        setResume(project(doc, initial));
      } catch {}
    }
    return () => {
      doc.off("update", render);
      provider.off("status", onStatus);
      provider.off("synced", onSynced);
      provider.off("unsyncedChanges", onUnsynced);
      provider.off("authenticationFailed", rejected);
      provider.off("close", closed);
    };
  }, [doc, provider, draftKey, initial]);

  useEffect(() => {
    if (hydrated || error) return;
    const timer = window.setTimeout(() => {
      setError("暂时无法连接共同编辑服务，请稍后重新连接。");
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [hydrated, error]);

  const collaboration = useMemo(
    () => ({
      doc,
      provider: provider instanceof HttpDocumentProvider ? undefined : provider,
      user: {
        name: join.wallet.slice(0, 6) + "…" + join.wallet.slice(-4),
        color: "#4f5ee8",
      },
    }),
    [doc, provider, join.wallet],
  );
  const saveState: EditorCloudSession["saveState"] = error
    ? "error"
    : !synced || pending
      ? "saving"
      : "saved";
  const statusLabel = error
    ? "同步失败"
    : connection !== "connected"
      ? "连接中断 · 改动已暂存"
      : pending
        ? "正在同步…"
        : provider instanceof HttpDocumentProvider
          ? "已保存到云端"
          : "已实时同步";
  const readOnly =
    !join.owner && (join.readonly || !synced || !!error || !!accessError);

  function reconnect() {
    onRefresh();
    if (provider instanceof HttpDocumentProvider) {
      void provider.flush().catch(() => {});
      return;
    }
    provider.detach();
    provider.attach();
    void provider.configuration.websocketProvider.connect();
  }

  function update(patch: Parameters<EditorCloudSession["update"]>[0]) {
    if (readOnly) return;
    doc.transact(() => {
      if (patch.title !== undefined)
        doc.getMap("meta").set("title", patch.title || "未命名简历");
      if (patch.plugins !== undefined)
        doc.getMap("meta").set("plugins", patch.plugins);
      if (patch.appearance)
        for (const [key, value] of Object.entries(patch.appearance))
          doc.getMap("appearance").set(key, value);
    });
  }

  async function saveVersion(label = "手动保存") {
    try {
      if (provider instanceof HttpDocumentProvider) await provider.flush();
      await api("resumes/" + id + "/history" + suffix, "POST", { label });
      await queryClient.invalidateQueries({
        queryKey: ["private-history", join.wallet, id, share],
      });
      return true;
    } catch (cause) {
      notice((cause as Error).message || "云端版本保存失败");
      return false;
    }
  }

  async function restoreVersion(snapshot: Snapshot) {
    setBusy(true);
    try {
      if (provider instanceof HttpDocumentProvider) await provider.flush();
      await api("resumes/" + id + "/restore" + suffix, "POST", {
        versionId: snapshot.id,
      });
      onRefresh();
      return true;
    } catch (cause) {
      notice((cause as Error).message || "恢复版本失败");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const cloud: EditorCloudSession = {
    resume,
    history: versions.data || [],
    saveState,
    statusLabel: busy ? "正在处理…" : statusLabel,
    owner: join.owner,
    readOnly,
    sourceDraft,
    collaboration,
    setSourceDraft,
    update,
    flush: async () => {
      if (provider instanceof HttpDocumentProvider) await provider.flush();
    },
    refresh: onRefresh,
    saveVersion,
    restoreVersion,
  };

  if (!hydrated) {
    return (
      <div className="cloud-studio-root cloud-studio-connecting">
        <div
          className="cloud-studio-connecting-panel"
          role={error ? "alert" : "status"}
        >
          <Brand />
          <strong>{error ? "暂时无法载入编辑器" : "正在载入云端原稿"}</strong>
          <span>
            {error ||
              (connection === "connected"
                ? "已连接协作服务，正在同步文档内容…"
                : "正在连接实时协作服务…")}
          </span>
          {error && (
            <button type="button" className="text-btn" onClick={reconnect}>
              重新连接
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="cloud-studio-root">
      {error && (
        <div className="cloud-studio-alert" role="status">
          <span>{error}</span>
          <button type="button" className="text-btn" onClick={reconnect}>
            重新连接
          </button>
        </div>
      )}
      <Editor id={id} cloud={cloud} variant={variant} />
      {busy && (
        <span className="sr-only" aria-live="polite">
          正在处理云端操作
        </span>
      )}
    </div>
  );
}
