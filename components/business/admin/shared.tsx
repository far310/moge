"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Alert,
  Button,
  Card,
  Chip,
  InputGroup,
  Modal,
  Spinner,
  TextField,
} from "@heroui/react";
import { AdminSelect } from "./controls";
import { AlertCircle, Search, ListFilter } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useNotice } from "@/components/common/feedback/notice-provider";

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
        <span className="adm-page-kicker">MOGE / 管理控制台</span>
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
    <Card className="adm-panel">
      {(title || action) && (
        <Card.Header className="adm-panel-header">
          <div>
            {title && (
              <Card.Title render={(props) => <h2 {...props} />}>
                {title}
              </Card.Title>
            )}
            {description && <Card.Description>{description}</Card.Description>}
          </div>
          {action}
        </Card.Header>
      )}
      <Card.Content className="adm-panel-content">{children}</Card.Content>
    </Card>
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
        <Spinner size="md" />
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
    <Chip
      size="sm"
      variant="soft"
      color={
        ["active", "confirmed", "success", "paid"].includes(value)
          ? "success"
          : ["pending", "review"].includes(value)
            ? "warning"
            : value === "failed"
              ? "danger"
              : ["vip", "draft"].includes(value)
                ? "accent"
                : "default"
      }
      className={`adm-badge state-${value}`}
    >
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
        <TextField
          aria-label="搜索列表"
          className="adm-grid-search"
          value={text}
          onChange={setText}
        >
          <InputGroup>
            <InputGroup.Prefix>
              <Search size={16} />
            </InputGroup.Prefix>
            <InputGroup.Input placeholder={placeholder} />
          </InputGroup>
        </TextField>
        <Button type="submit" size="sm" variant="ghost">
          搜索
        </Button>
      </form>
      <AdminSelect
        label="筛选列表"
        prefix={<ListFilter size={14} />}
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
    <AdminDialog
      open={!!value}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={value?.title || "确认操作"}
    >
      <div className="adm-confirm">
        <p>{value?.message}</p>
        {error && <AdminAlert>{error}</AdminAlert>}
        <div>
          <Button variant="outline" isDisabled={busy} onPress={onClose}>
            取消
          </Button>
          <Button isPending={busy} onPress={onConfirm}>
            确认操作
          </Button>
        </div>
      </div>
    </AdminDialog>
  );
}

export function AdminAlert({
  children,
  status = "danger",
}: {
  children: ReactNode;
  status?: "danger" | "warning" | "success" | "default";
}) {
  return (
    <Alert status={status} role="alert" className="adm-alert">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Description>{children}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}
export function AdminDialog({
  open,
  onClose,
  title,
  children,
  description,
  wide = false,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  description?: string;
  wide?: boolean;
  dismissible?: boolean;
}) {
  return (
    <Modal.Backdrop
      isOpen={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
      isDismissable={dismissible}
      isKeyboardDismissDisabled={!dismissible}
      className="adm-theme"
    >
      <Modal.Container size={wide ? "lg" : "md"} scroll="inside">
        <Modal.Dialog className="adm-dialog">
          <Modal.Header>
            <Modal.Heading>{title}</Modal.Heading>
            {description && <p>{description}</p>}
            <Modal.CloseTrigger aria-label="关闭" isDisabled={!dismissible} />
          </Modal.Header>
          <Modal.Body>{children}</Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
