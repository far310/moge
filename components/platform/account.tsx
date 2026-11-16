"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Checkbox,
  TextField,
  Label,
  Input,
  TextArea,
} from "@heroui/react";
import {
  Cloud,
  Plus,
  ArrowUpRight,
  Check,
  HardDrive,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { WorkspaceShell } from "../shell";
import { WalletControl } from "./wallet";
import {
  api,
  useSession,
  useStatus,
  type PublicConfig,
} from "@/lib/platform-client";
import { useLibrary } from "@/lib/store";
import { createResume, type Resume } from "@/lib/model";
import { useNotice } from "../providers";
import { Dialog } from "../dialog";
type CloudRow = {
  id: string;
  resume: Resume;
  revision: number;
  updatedAt: string;
};
type Conflict = { local: Resume; cloud: Resume };
export function Account() {
  const session = useSession(),
    status = useStatus(),
    u = session.data?.user,
    notice = useNotice(),
    client = useQueryClient();
  const { library } = useLibrary();
  const [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [conflicts, setConflicts] = useState<Conflict[]>([]),
    [creating, setCreating] = useState(false),
    [deleting, setDeleting] = useState<CloudRow | null>(null),
    [title, setTitle] = useState(""),
    [markdown, setMarkdown] = useState("# 你的姓名\n\n## 个人简介\n");
  const docs = useQuery({
    queryKey: ["private-cloud", u?.id],
    queryFn: () => api<CloudRow[]>("resumes"),
    enabled: !!u,
    retry: false,
  });
  const claimRecords = useQuery({
    queryKey: ["private-claims", u?.id],
    queryFn: () => api<{ localId: string; documentId: string }[]>("claims"),
    enabled: !!u,
    retry: false,
  });
  const account = useQuery({
    queryKey: ["private-account", u?.id],
    queryFn: () =>
      api<{
        usage: { count: number; bytes: string };
        quotas: PublicConfig["quotas"];
      }>("account"),
    enabled: !!u,
    retry: false,
  });
  async function reload() {
    await Promise.all([
      docs.refetch(),
      account.refetch(),
      claimRecords.refetch(),
    ]);
  }
  async function claim() {
    setBusy(true);
    const next: Conflict[] = [];
    try {
      for (const id of selected) {
        const resume = library.resumes.find((r) => r.id === id);
        if (!resume) continue;
        const check = await api<{ status: string; cloud?: Resume }>(
          "claims",
          "POST",
          { resume, choice: "inspect" },
        );
        if (check.status === "conflict" && check.cloud)
          next.push({ local: resume, cloud: check.cloud });
        else if (check.status === "ready")
          await api("claims", "POST", { resume, choice: "copy" });
      }
      setConflicts(next);
      if (!next.length) {
        setSelected([]);
        notice("所选简历已处理，本地副本继续保留");
      }
      await reload();
    } catch (e) {
      notice(e instanceof Error ? e.message : "认领失败");
    } finally {
      setBusy(false);
    }
  }
  async function resolve(choice: "copy" | "replace" | "skip") {
    const c = conflicts[0];
    if (!c) return;
    setBusy(true);
    try {
      await api("claims", "POST", { resume: c.local, choice });
      setConflicts((rest) => rest.slice(1));
      await reload();
    } catch (e) {
      notice(e instanceof Error ? e.message : "处理失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <WorkspaceShell>
      <div className="page-content platform-page">
        <div className="page-heading">
          <div>
            <div className="eyebrow">YOUR NEXT CHAPTER, EVERYWHERE</div>
            <h1>让认真准备，随时相伴。</h1>
            <p>保留本地的自在，也让每一个版本安全同步。</p>
          </div>
          <Cloud size={32} />
        </div>
        <section className="platform-panel account-hero">
          <div className="account-symbol">
            <Cloud size={26} />
          </div>
          <div>
            <h2>
              {u
                ? u.wallet.slice(0, 6) + "…" + u.wallet.slice(-4)
                : "连接你的云端空间"}
            </h2>
            <p>
              {u
                ? u.vip
                  ? "永久 VIP · 所有高级模板已解锁"
                  : "免费账号 · 可升级永久 VIP"
                : "钱包签名登录后，认领所选简历、与伙伴共同打磨。"}
            </p>
            <WalletControl />
          </div>
          {u && (
            <Link className="text-btn" href="/vip">
              会员权益 <ArrowUpRight size={16} />
            </Link>
          )}
        </section>
        <div
          className={`mg-cloud-service-note ${status.isError || (status.data && !status.data.database) ? "is-unavailable" : ""}`}
          role="status"
        >
          <ShieldCheck size={15} />
          {status.isPending
            ? "正在确认云端服务状态…"
            : status.isError || !status.data?.database
              ? "云端暂不可用，你仍可在本地继续编辑与导出。"
              : "由你选择同步与分享的内容，本地副本继续保留。"}
        </div>
        {!u ? (
          <section className="platform-panel">
            <ShieldCheck size={24} />
            <h2>你的本地简历仍在这里</h2>
            <p>
              登录不会自动上传内容。每次由你勾选要认领的简历；冲突时可以对比再决定。
            </p>
            <Link href="/resumes" className="text-btn">
              继续本地编辑 <ArrowUpRight size={15} />
            </Link>
          </section>
        ) : (
          <>
            <div className="platform-section-title">
              <div>
                <h2>
                  云端简历{" "}
                  <small>
                    {docs.data?.length || 0} /{" "}
                    {u.vip
                      ? account.data?.quotas.vipCount
                      : account.data?.quotas.freeCount}
                  </small>
                </h2>
                <p>
                  当前原稿约{" "}
                  {((Number(account.data?.usage.bytes) || 0) / 1024).toFixed(1)}{" "}
                  KB · 额度{" "}
                  {u.vip
                    ? account.data?.quotas.vipMB
                    : account.data?.quotas.freeMB}{" "}
                  MB，历史和附件也计入容量
                </p>
              </div>
              <Button
                className="primary-btn"
                onPress={() => {
                  setTitle("");
                  setMarkdown("# 你的姓名\n\n## 个人简介\n");
                  setCreating(true);
                }}
              >
                <Plus size={16} />
                新建云端简历
              </Button>
            </div>
            {docs.error ? (
              <div className="platform-panel" role="alert">
                <p>{docs.error.message}</p>
                <Button variant="outline" onPress={() => docs.refetch()}>
                  重新加载
                </Button>
              </div>
            ) : docs.isPending ? (
              <p>正在读取云端简历…</p>
            ) : (
              <div className="cloud-grid">
                {docs.data?.map((d) => (
                  <article className="cloud-card" key={d.id}>
                    <div className="cloud-card-icon">
                      <Cloud size={22} />
                      <span>云端原稿</span>
                    </div>
                    <h3>{d.resume.title}</h3>
                    <p>
                      第 {d.revision} 版 ·{" "}
                      {new Date(d.updatedAt).toLocaleDateString("zh-CN")}
                    </p>
                    <div className="cloud-card-actions">
                      <Link className="text-btn" href={"/cloud/" + d.id}>
                        打开编辑 <ArrowUpRight size={16} />
                      </Link>
                      <Button
                        variant="ghost"
                        isIconOnly
                        aria-label={"删除 " + d.resume.title}
                        onPress={() => setDeleting(d)}
                      >
                        <Trash2 size={15} />
                      </Button>
                    </div>
                  </article>
                ))}
                {!docs.data?.length && (
                  <div className="platform-panel">
                    <h3>还没有云端简历</h3>
                    <p>从空白开始，或认领下方本地版本。</p>
                  </div>
                )}
              </div>
            )}
            <section className="platform-panel">
              <div className="platform-section-title">
                <div>
                  <h2>
                    <HardDrive size={19} /> 选择本地简历认领
                  </h2>
                  <p>当前账号：{u.wallet}。勾选后才上传；本地副本保留。</p>
                </div>
                <Button
                  variant="outline"
                  isDisabled={!selected.length || busy}
                  isPending={busy}
                  onPress={claim}
                >
                  认领所选 {selected.length ? selected.length : ""}
                </Button>
              </div>
              <div className="claim-list">
                {library.resumes.map((r) => (
                  <Checkbox
                    key={r.id}
                    className="studio-claim"
                    aria-label={"认领 " + r.title}
                    isDisabled={busy}
                    isSelected={selected.includes(r.id)}
                    onChange={(checked) =>
                      setSelected((s) =>
                        checked ? [...s, r.id] : s.filter((x) => x !== r.id),
                      )
                    }
                  >
                    <Checkbox.Content>
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                      <span>
                        <Label>{r.title}</Label>
                        <small>
                          {claimRecords.data?.some((c) => c.localId === r.id)
                            ? "已认领到当前账号 · "
                            : "未认领到当前账号 · "}
                          {new Date(r.updatedAt).toLocaleString("zh-CN")}
                        </small>
                      </span>
                    </Checkbox.Content>
                  </Checkbox>
                ))}
                {!library.resumes.length && <p>当前浏览器没有本地简历。</p>}
              </div>
            </section>
          </>
        )}
        <Dialog
          open={!!deleting}
          dismissible={!busy}
          onClose={() => setDeleting(null)}
          title="删除云端简历？"
          description="云端原稿、历史与分享会被移除，本地副本保留。此操作无法撤销。"
        >
          <p className="delete-name">{deleting?.resume.title}</p>
          <div className="dialog-actions">
            <Button
              variant="outline"
              isDisabled={busy}
              onPress={() => setDeleting(null)}
            >
              取消
            </Button>
            <Button
              variant="danger"
              isPending={busy}
              onPress={async () => {
                if (!deleting || busy) return;
                setBusy(true);
                try {
                  await api("resumes/" + deleting.id, "DELETE");
                  setDeleting(null);
                  await reload();
                  notice("云端简历已删除");
                } catch (e) {
                  notice((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              确认删除
            </Button>
          </div>
        </Dialog>
        <Dialog
          open={creating}
          dismissible={!busy}
          onClose={() => setCreating(false)}
          title="新的云端简历"
          description="名称可留空，将从 Markdown 的一级标题获取。"
        >
          <form
            className="form-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const result = await api<{ id: string }>("resumes", "POST", {
                  resume: createResume(title, markdown),
                });
                window.location.assign("/cloud/" + result.id);
              } catch (err) {
                notice((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <TextField value={title} onChange={setTitle} isDisabled={busy}>
              <Label>简历名称（可选）</Label>
              <Input
                autoFocus
                maxLength={80}
                placeholder="留空，自动获取标题"
              />
            </TextField>
            <TextField
              value={markdown}
              onChange={setMarkdown}
              isDisabled={busy}
            >
              <Label>Markdown 内容</Label>
              <TextArea rows={10} maxLength={150000} />
            </TextField>
            <Button type="submit" className="primary-btn" isPending={busy}>
              创建并编辑
            </Button>
          </form>
        </Dialog>
        <Dialog
          open={!!conflicts.length}
          dismissible={!busy}
          onClose={() => setConflicts([])}
          title="这份简历已有不同的云端版本"
          description="请选择如何处理，覆盖前保留云端历史，本地副本不受影响。"
        >
          {conflicts[0] && (
            <>
              <div className="compare-grid">
                <div>
                  <b>本地 · {conflicts[0].local.title}</b>
                  <pre>{conflicts[0].local.markdown}</pre>
                </div>
                <div>
                  <b>云端 · {conflicts[0].cloud.title}</b>
                  <pre>{conflicts[0].cloud.markdown}</pre>
                </div>
              </div>
              <div className="dialog-actions">
                <Button
                  variant="ghost"
                  isDisabled={busy}
                  onPress={() => resolve("skip")}
                >
                  跳过
                </Button>
                <Button
                  variant="outline"
                  isDisabled={busy}
                  onPress={() => resolve("replace")}
                >
                  用本地覆盖云端
                </Button>
                <Button
                  className="primary-btn"
                  isDisabled={busy}
                  onPress={() => resolve("copy")}
                >
                  保留两份
                </Button>
              </div>
            </>
          )}
        </Dialog>
      </div>
    </WorkspaceShell>
  );
}
