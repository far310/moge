"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { DataGrid } from "@/components/ui/table/data-grid";
import { api } from "@/lib/http/platform-client";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import type { Resume } from "@/types/business/resume/model";
import { Copy, Share2, History, BarChart3, HardDrive } from "lucide-react";
type Share = {
  id: string;
  token: string;
  shortCode?: string | null;
  mode: "preview" | "edit";
  enabled: boolean;
  pdf: boolean;
};
type Version = { id: string; label: string; createdAt: string; resume: Resume };
export function DocumentTools({
  id,
  onRefresh,
}: {
  id: string;
  onRefresh: () => void;
}) {
  const [tab, setTab] = useState(""),
    [busy, setBusy] = useState(false),
    [chosen, setChosen] = useState<Version | null>(null);
  const notice = useNotice();
  const shares = useQuery({
    queryKey: ["private-shares", id],
    queryFn: () => api<Share[]>("resumes/" + id + "/shares"),
    enabled: tab === "share",
  });
  const history = useQuery({
    queryKey: ["private-history", id],
    queryFn: () => api<Version[]>("resumes/" + id + "/history"),
    enabled: tab === "history",
  });
  const stats = useQuery({
    queryKey: ["private-analytics", id],
    queryFn: () =>
      api<{
        totals: {
          day: string;
          views: number;
          visitors: number;
          downloads: number;
        }[];
        sources: { source: string; count: number }[];
      }>("resumes/" + id + "/analytics"),
    enabled: tab === "stats",
  });
  const files = useQuery({
    queryKey: ["private-assets", id],
    queryFn: () =>
      api<{ id: string; size: number; mime: string }[]>(
        "resumes/" + id + "/assets",
      ),
    enabled: tab === "files",
  });
  async function work(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function share(
    mode: "preview" | "edit",
    enabled: boolean,
    pdf?: boolean,
    publish = false,
  ) {
    await work(async () => {
      await api("resumes/" + id + "/shares", "POST", {
        mode,
        enabled,
        pdf,
        publish,
      });
      await shares.refetch();
      notice(publish ? "已更新公开快照" : "分享设置已保存");
      onRefresh();
    });
  }
  const titles: Record<string, string> = {
    share: "分享这份准备",
    history: "历史版本",
    stats: "分享统计",
    files: "附件空间",
  };
  const activeQuery =
    tab === "share"
      ? shares
      : tab === "history"
        ? history
        : tab === "stats"
          ? stats
          : tab === "files"
            ? files
            : undefined;
  return (
    <>
      <div className="wallet-controls">
        {[
          [Share2, "分享", "share"],
          [History, "历史", "history"],
          [BarChart3, "统计", "stats"],
          [HardDrive, "附件", "files"],
        ].map(([Icon, label, key]) => {
          const I = Icon as typeof Copy;
          return (
            <Button
              key={String(key)}
              variant="outline"
              size="sm"
              onPress={() => setTab(String(key))}
            >
              <I size={14} />
              {String(label)}
            </Button>
          );
        })}
      </div>
      <Dialog
        open={!!tab}
        onClose={() => {
          setTab("");
          setChosen(null);
        }}
        title={titles[tab] || ""}
        wide={tab === "history" || tab === "stats"}
      >
        {tab !== "stats" && activeQuery?.isPending && (
          <p role="status">正在加载…</p>
        )}
        {tab !== "stats" && activeQuery?.isError && (
          <div role="alert">
            <p>加载失败：{activeQuery.error.message}</p>
            <Button
              variant="outline"
              isDisabled={activeQuery.isFetching}
              onPress={() => {
                void activeQuery.refetch();
              }}
            >
              重新加载
            </Button>
          </div>
        )}
        {tab === "share" && shares.isSuccess && (
          <div className="form-stack">
            {(["preview", "edit"] as const).map((mode) => {
              const s = shares.data?.find((x) => x.mode === mode);
              return (
                <section className="share-box" key={mode}>
                  <h3>
                    {mode === "preview"
                      ? "公开预览 · 无需登录"
                      : "共同编辑 · 需要钱包登录"}
                  </h3>
                  <p>
                    {mode === "preview"
                      ? "展示手动发布的快照，修改原稿不会自动公开。"
                      : "持链接者可编辑原稿内容和排版，不能管理分享、删除简历或使用你的 AI 额度。"}
                  </p>
                  <div className="wallet-controls">
                    <Button
                      isDisabled={busy}
                      variant={s?.enabled ? "outline" : "primary"}
                      onPress={() => share(mode, !s?.enabled, s?.pdf)}
                    >
                      {s?.enabled
                        ? "关闭链接"
                        : s
                          ? "重新开启原链接"
                          : "创建链接"}
                    </Button>
                    {mode === "preview" && s && (
                      <Button
                        variant="outline"
                        isDisabled={busy}
                        onPress={() => share(mode, s.enabled, s.pdf, true)}
                      >
                        更新公开快照
                      </Button>
                    )}
                  </div>
                  {s && (
                    <>
                      <div className="share-url">
                        <input
                          aria-label={
                            mode === "preview" ? "预览链接" : "编辑链接"
                          }
                          readOnly
                          value={
                            typeof window !== "undefined"
                              ? window.location.origin +
                                (mode === "preview" ? "/s/" : "/c/") +
                                (mode === "preview"
                                  ? (s.shortCode ?? s.token)
                                  : s.token)
                              : ""
                          }
                        />
                        <Button
                          variant="ghost"
                          isIconOnly
                          aria-label="复制链接"
                          onPress={async () => {
                            await navigator.clipboard.writeText(
                              window.location.origin +
                                (mode === "preview" ? "/s/" : "/c/") +
                                (mode === "preview"
                                  ? (s.shortCode ?? s.token)
                                  : s.token),
                            );
                            notice("链接已复制");
                          }}
                        >
                          <Copy size={16} />
                        </Button>
                      </div>
                      {mode === "preview" && (
                        <label className="check-label">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={s.pdf}
                            onChange={(e) =>
                              share(mode, s.enabled, e.target.checked)
                            }
                          />
                          允许独立下载 PDF
                        </label>
                      )}
                      <p className="muted">
                        {s.enabled
                          ? "已开启"
                          : "已关闭，后续访问与保存将被拒绝"}{" "}
                        · 重新开启继续使用这个链接。
                      </p>
                    </>
                  )}
                </section>
              );
            })}
          </div>
        )}
        {tab === "history" && history.isSuccess && (
          <>
            <div className="wallet-controls">
              <Button
                variant="outline"
                isDisabled={busy}
                onPress={() =>
                  work(async () => {
                    await api("resumes/" + id + "/history", "POST");
                    await history.refetch();
                  })
                }
              >
                保存当前版本
              </Button>
              <span className="muted">最多保留 30 版，恢复前自动备份。</span>
            </div>
            <div className="history-cloud">
              <div>
                {history.data?.map((v) => (
                  <div className="history-cloud-row" key={v.id}>
                    <button className="text-btn" onClick={() => setChosen(v)}>
                      {v.label}
                      <small>
                        {new Date(v.createdAt).toLocaleString("zh-CN")}
                      </small>
                    </button>
                    <Button
                      size="sm"
                      variant="outline"
                      isDisabled={busy}
                      onPress={() =>
                        work(async () => {
                          await api("resumes/" + id + "/restore", "POST", {
                            versionId: v.id,
                          });
                          await history.refetch();
                          onRefresh();
                          notice("已恢复，恢复前的原稿已备份");
                        })
                      }
                    >
                      恢复
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      isDisabled={busy}
                      onPress={() =>
                        work(async () => {
                          await api("resumes/" + id + "/history", "DELETE", {
                            versionId: v.id,
                          });
                          if (chosen?.id === v.id) setChosen(null);
                          await history.refetch();
                        })
                      }
                    >
                      清理
                    </Button>
                  </div>
                ))}
              </div>
              {chosen && (
                <div className="history-cloud-preview">
                  <ResumePaper
                    markdown={chosen.resume.markdown}
                    appearance={chosen.resume.appearance}
                  />
                </div>
              )}
            </div>
          </>
        )}
        {tab === "stats" && (
          <>
            <p className="muted">
              访客数为每日匿名去重估计；不展示访客身份。来源与明细保留 90 天。
            </p>
            {stats.isSuccess && (
              <div className="metric-grid">
                {["views", "visitors", "downloads"].map((key, i) => (
                  <div className="metric-card" key={key}>
                    <small>
                      {["访问", "访客估计（按日累计）", "PDF 请求"][i]}
                    </small>
                    <strong>
                      {stats.data?.totals.reduce(
                        (n, r) => n + r[key as "views"],
                        0,
                      ) || 0}
                    </strong>
                  </div>
                ))}
              </div>
            )}
            <DataGrid
              label="分享访问统计"
              rows={stats.data?.totals ?? []}
              getRowId={(row) => row.day}
              pending={stats.isPending}
              error={stats.error}
              refreshing={stats.isFetching}
              onRefresh={() => stats.refetch()}
              clientPagination
              allowsColumnResize
              emptyTitle="还没有分享访问记录"
              emptyDescription="发布分享链接后，可在这里查看每日访问和 PDF 请求。"
              columns={[
                {
                  id: "day",
                  title: "日期",
                  accessorKey: "day",
                  rowHeader: true,
                  sortable: true,
                  minWidth: 140,
                },
                {
                  id: "views",
                  title: "访问",
                  accessorKey: "views",
                  sortable: true,
                  align: "end",
                  minWidth: 90,
                },
                {
                  id: "visitors",
                  title: "访客估计",
                  accessorKey: "visitors",
                  sortable: true,
                  align: "end",
                  minWidth: 100,
                },
                {
                  id: "downloads",
                  title: "PDF",
                  accessorKey: "downloads",
                  sortable: true,
                  align: "end",
                  minWidth: 90,
                },
              ]}
            />
            {stats.isSuccess && <p>来源汇总</p>}
            {stats.data?.sources.map((s) => (
              <p key={s.source}>
                {s.source} · {s.count}
              </p>
            ))}
          </>
        )}
        {tab === "files" && files.isSuccess && (
          <>
            <p>删除前会检查原稿、发布快照和历史中的引用。</p>
            {files.data?.map((a) => (
              <div className="history-cloud-row" key={a.id}>
                <span>
                  {a.mime} · {(a.size / 1024).toFixed(1)} KB
                  <br />
                  <small>{a.id}</small>
                </span>
                <Button
                  variant="outline"
                  isDisabled={busy}
                  onPress={() =>
                    work(async () => {
                      await api("assets/" + a.id, "DELETE");
                      await files.refetch();
                    })
                  }
                >
                  清理未引用附件
                </Button>
              </div>
            ))}
            {!files.data?.length && <p className="muted">没有附件。</p>}
          </>
        )}
      </Dialog>
    </>
  );
}
