"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Button, Chip, Input, TextField } from "@heroui/react";
import { AdminSelect } from "./controls";
import { AlertCircle, Loader2, Search } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useNotice } from "../providers";
import { Dialog } from "../dialog";

export const DirtyContext = createContext({
  dirty: false,
  setDirty: (_: boolean) => {},
});
export function useUnsaved(dirty: boolean) {
  const { setDirty } = useContext(DirtyContext);
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
}
export function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="adm-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
export function Panel({
  title,
  description,
  children,
  action,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="adm-panel">
      {(title || action) && (
        <header>
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
export function QueryState({
  pending,
  error,
  retry,
}: {
  pending: boolean;
  error?: Error | null;
  retry: () => unknown;
}) {
  if (pending)
    return (
      <div className="adm-state" role="status">
        <Loader2 size={20} className="adm-spin" />
        正在加载数据…
      </div>
    );
  if (error)
    return (
      <div className="adm-state adm-error" role="alert">
        <AlertCircle size={22} />
        <strong>{error.message}</strong>
        <Button variant="outline" onPress={() => void retry()}>
          重新加载
        </Button>
      </div>
    );
  return null;
}
const states: Record<string, string> = {
  pending: "待支付",
  confirmed: "已确认",
  paid: "已支付",
  review: "待人工处理",
  cancelled: "已取消",
  verifying: "核验中",
  active: "已发布",
  draft: "草稿",
  inactive: "未上架",
  success: "已通过",
  failed: "失败",
};
export function Badge({ value, label }: { value: string; label?: string }) {
  return (
    <Chip size="sm" variant="soft" className={`adm-badge state-${value}`}>
      {label || states[value] || value}
    </Chip>
  );
}
export const short = (s: string) =>
  s.length > 20 ? s.slice(0, 8) + "…" + s.slice(-6) : s;
export const date = (s: string) =>
  new Date(s).toLocaleString("zh-CN", { hour12: false });
export function ListTools({
  q,
  filter,
  filters,
  update,
  placeholder,
}: {
  q: string;
  filter: string;
  filters: [string, string][];
  update: (v: Record<string, string>) => void;
  placeholder: string;
}) {
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  return (
    <div className="adm-tools">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: text, page: "1" });
        }}
      >
        <Search size={16} />
        <TextField aria-label="搜索列表" className="adm-grid-search">
          <Input
            aria-label="搜索列表"
            placeholder={placeholder}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </TextField>
        <Button type="submit" size="sm" variant="ghost">
          搜索
        </Button>
      </form>
      <AdminSelect
        label="筛选列表"
        value={filter}
        onChange={(value) => update({ filter: value, page: "1" })}
        options={filters}
      />
      {(q || filter !== "all") && (
        <Button
          variant="ghost"
          size="sm"
          onPress={() => update({ q: "", filter: "all", page: "1" })}
        >
          清除筛选
        </Button>
      )}
    </div>
  );
}
export function useAdminAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const notice = useNotice(),
    client = useQueryClient();
  async function run(fn: () => Promise<unknown>, message = "操作已完成") {
    setBusy(true);
    setError("");
    try {
      await fn();
      await client.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("private-admin"),
      });
      await client.invalidateQueries({ queryKey: ["templates"] });
      await client.invalidateQueries({ queryKey: ["platform-status"] });
      notice(message);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
export function Confirmation({
  value,
  onClose,
  onConfirm,
  busy,
  error,
}: {
  value: { title: string; message: string } | null;
  onClose: () => void;
  onConfirm: () => void;
  busy: boolean;
  error?: string;
}) {
  return (
    <Dialog
      open={!!value}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={value?.title || "确认操作"}
    >
      <div className="adm-confirm">
        <p>{value?.message}</p>
        {error && (
          <p role="alert" className="adm-inline-error">
            {error}
          </p>
        )}
        <div>
          <Button variant="outline" isDisabled={busy} onPress={onClose}>
            取消
          </Button>
          <Button isPending={busy} onPress={onConfirm}>
            确认操作
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
