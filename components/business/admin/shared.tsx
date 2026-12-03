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
  Chip,
  FieldError,
  Modal,
  SearchField,
  Spinner,
} from "@heroui/react";
import { AdminSelect } from "./controls";
import { usePathname } from "next/navigation";
import { adminGroups } from "@/features/admin/config/navigation";
import { AlertCircle, Search } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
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

/** 长表单的页内导航；保持原有输入与表单状态，不切换路由。 */
export function SectionLinks({
  items,
}: {
  items: readonly (readonly [string, string])[];
}) {
  return (
    <nav
      aria-label="页面分区"
      className="-mx-1 flex min-w-0 flex-wrap items-center gap-1 border-b border-(--adm-line) px-1 pb-2"
    >
      {items.map(([id, label]) => (
        <a
          key={id}
          href={`#${id}`}
          className="rounded-md px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-(--adm-tint) hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
/** 管理页面的标题、说明与主操作；面包屑由后台外壳统一提供。 */
export function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  // 混用 Pages API 时，Next 导航类型允许路由上下文缺省。
  const section = (usePathname() ?? "").split("/")[2] || "";
  const Icon = adminGroups
    .flatMap(({ items }) => items)
    .find(([key]) => key === section)?.[2];
  return (
    <header className="adm-heading flex flex-wrap items-end justify-between gap-x-5 gap-y-3 border-b border-(--adm-line) pb-4 md:pb-5">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="mt-0.5 hidden size-10 shrink-0 place-items-center rounded-lg border border-(--adm-line) bg-(--adm-tint) text-accent sm:grid">
            <Icon size={20} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="text-[22px] leading-tight font-bold md:text-[26px]">
            {title}
          </h1>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            {description}
          </p>
        </div>
      </div>
      {action}
    </header>
  );
}
/** 呈现设置分组；标题、说明和动作统一对齐。 */
export function Panel({
  title,
  description,
  children,
  action,
  id,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <section
      id={id}
      className="adm-panel min-w-0 scroll-mt-32 border-b border-(--adm-line) pb-4 last:border-b-0"
    >
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 pb-4">
          <div>
            {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
            {description && (
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {description}
              </p>
            )}
          </div>
          {action}
        </header>
      )}
      <div className="min-w-0">{children}</div>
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
  returned: "退回修改",
};
/** 显示业务状态，调用方可以覆盖同一个状态在不同业务中的文案。 */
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
/** 后台统一用上海时间，避免同一订单或审计记录随操作者时区变化。 */
export const date = (s: string) =>
  new Date(s).toLocaleString("zh-CN", {
    hour12: false,
    timeZone: "Asia/Shanghai",
  });
/** 提交搜索才发起查询；清空时也重置调用方传入的其他筛选条件。 */
export function ListTools({
  q,
  filter,
  filters,
  update,
  placeholder,
  filterLabel = "筛选列表",
  defaultFilter = "all",
  filterKey = "filter",
  additionalFilters,
  validateSearch,
}: {
  q: string;
  filter: string;
  filters: [string, string][];
  update: (v: Record<string, string>) => void;
  placeholder?: string;
  filterLabel?: string;
  defaultFilter?: string;
  filterKey?: string;
  additionalFilters?: Record<string, string>;
  validateSearch?: (value: string) => string | undefined;
}) {
  const [text, setText] = useState(q);
  const [error, setError] = useState<string>();
  useEffect(() => setText(q), [q]);
  /** 按回车和点击提交共享校验；无效搜索不会触发服务请求。 */
  function submit(value: string) {
    const keyword = value.trim();
    const message = validateSearch?.(keyword);
    setError(message);
    if (!message) {
      setText(keyword);
      update({ q: keyword, page: "1" });
    }
  }
  return (
    <div className="flex w-full flex-wrap items-start gap-2">
      {placeholder && (
        <SearchField
          aria-label="搜索列表"
          className="min-w-0 flex-[1_1_12rem] sm:max-w-[295px]"
          value={text}
          isInvalid={!!error}
          onSubmit={submit}
          onClear={() => {
            if (q) submit("");
          }}
          onChange={(value) => {
            setText(value);
            setError(undefined);
          }}
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input
              className="text-sm! text-ellipsis"
              placeholder={placeholder}
            />
            <SearchField.ClearButton aria-label="清除搜索" />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              isIconOnly
              aria-label="搜索"
              onPress={() => submit(text)}
            >
              <Search size={16} />
            </Button>
          </SearchField.Group>
          {error && <FieldError>{error}</FieldError>}
        </SearchField>
      )}
      {filters.length > 0 && (
        <AdminSelect
          label={filterLabel}
          value={filter}
          onChange={(value) => update({ [filterKey]: value, page: "1" })}
          options={filters}
        />
      )}
      {(q || filter !== defaultFilter || additionalFilters) && (
        <Button
          variant="ghost"
          size="sm"
          onPress={() => {
            setText("");
            setError(undefined);
            update({
              ...additionalFilters,
              q: "",
              [filterKey]: defaultFilter,
              page: "1",
            });
          }}
        >
          清除筛选
        </Button>
      )}
    </div>
  );
}
/** 跟踪提交状态并刷新共享数据；打开另一项操作前可清除上一次错误。 */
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
  return { busy, error, run, clearError: () => setError("") };
}
/** 让确认按钮表明将执行的操作；提交期间保留弹窗直到返回结果。 */
export function Confirmation({
  value,
  onClose,
  onConfirm,
  busy,
  error,
}: {
  value: { title: string; message: string; destructive?: boolean } | null;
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
      dismissible={!busy}
    >
      <div className="adm-confirm">
        <p>{value?.message}</p>
        {error && <AdminAlert>{error}</AdminAlert>}
        <div>
          <Button variant="outline" isDisabled={busy} onPress={onClose}>
            取消
          </Button>
          <Button
            variant={value?.destructive ? "danger" : "primary"}
            isPending={busy}
            onPress={onConfirm}
          >
            {value?.title || "确认操作"}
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
/** 管理操作共用对话框；dismissible 锁定关闭入口，dialogClassName 用于局部布局。 */
export function AdminDialog({
  open,
  onClose,
  title,
  children,
  footer,
  description,
  wide = false,
  dismissible = true,
  dialogClassName,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  description?: string;
  wide?: boolean;
  dismissible?: boolean;
  dialogClassName?: string;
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
        <Modal.Dialog className={cn("adm-dialog", dialogClassName)}>
          <Modal.Header>
            <Modal.Heading>{title}</Modal.Heading>
            {description && <p>{description}</p>}
            <Modal.CloseTrigger aria-label="关闭" isDisabled={!dismissible} />
          </Modal.Header>
          <Modal.Body>{children}</Modal.Body>
          {footer && <Modal.Footer>{footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
