"use client";

import { useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Chip,
  Description,
  FieldError,
  Label,
  NumberField,
  Spinner,
  Switch,
  Tabs,
} from "@heroui/react";
import { cn } from "cn";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Coins,
  Download,
  History,
  Info,
  Minus,
  Plus,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { DataGrid, type GridColumn } from "@/components/ui/table/data-grid";
import { creditLabels } from "@/features/account/credits/labels";
import { api } from "@/lib/http/platform-client";
import type { CreditEntry } from "@/types/business/account/credits";
import type { Paginated } from "@/types/common/pagination";
import { AdminTextArea } from "./controls";
import { CreditFlowArt } from "./credit-flow-art";
import { AdminAlert, AdminDialog, date, useAdminAction } from "./shared";

/** 统一格式化积分读数，保留流水的增减方向。 */
const formatCredits = new Intl.NumberFormat("zh-CN").format;

/** 流水同时展示单笔变动和记账后的余额，便于核对历史记录。 */
const creditColumns: GridColumn<CreditEntry>[] = [
  {
    id: "createdAt",
    title: "时间",
    rowHeader: true,
    render: (row) => date(row.createdAt),
  },
  {
    id: "kind",
    title: "类型",
    render: (row) => creditLabels[row.kind] ?? row.kind,
  },
  {
    id: "amount",
    title: "积分变动",
    render: ({ amount }) => (
      <strong
        className={cn("tabular-nums", {
          "text-success": amount > 0,
          "text-danger": amount < 0,
        })}
      >
        {amount > 0 ? "+" : ""}
        {formatCredits(amount)}
      </strong>
    ),
  },
  {
    id: "balance",
    title: "变动后余额",
    render: ({ balance }) => (
      <span className="tabular-nums">{formatCredits(balance)}</span>
    ),
  },
  {
    id: "reason",
    title: "说明",
    render: (row) => <span className="wrap-anywhere">{row.reason || "—"}</span>,
  },
];

/** 两项权限共用图标、文案与暂停标记的映射。 */
const permissionOptions = [
  {
    key: "acquisitionPaused",
    title: "模板获取",
    description: "允许用户获取社区模板",
    label: "允许获取模板",
    Icon: Download,
  },
  {
    key: "submissionPaused",
    title: "模板投稿",
    description: "允许用户向社区提交作品",
    label: "允许模板投稿",
    Icon: Upload,
  },
] as const;

/** 提交期间保留原按钮宽度，在同一位置显示对应操作的进度。 */
function CreditSubmit({
  label,
  pendingLabel,
  pending,
  disabled,
  destructive = false,
}: {
  label: string;
  pendingLabel: string;
  pending: boolean;
  disabled: boolean;
  destructive?: boolean;
}) {
  return (
    <Button
      type="submit"
      variant={destructive ? "danger" : "primary"}
      className="adm-user-credits__submit"
      isPending={pending}
      isDisabled={disabled}
      aria-label={pending ? pendingLabel : label}
    >
      <span className={cn({ invisible: pending })}>{label}</span>
      {pending && (
        <span className="adm-user-credits__pending" aria-hidden="true">
          <Spinner size="sm" color="current" />
          {pendingLabel}
        </span>
      )}
    </Button>
  );
}

/** 展示账户摘要和积分、权限工作区；变更确认后才更新已保存的状态。 */
export function UserCredits({
  user,
  onClose,
}: {
  user: Record<string, unknown> & { id: string };
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"ledger" | "adjustment" | "permissions">(
    "ledger",
  );
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(15);
  const [direction, setDirection] = useState<"add" | "deduct">("add");
  const [amount, setAmount] = useState<number | undefined>();
  const amountInput = useRef<HTMLInputElement>(null);
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [permissionReason, setPermissionReason] = useState("");
  const [saved, setSaved] = useState({
    acquisitionPaused: Boolean(user.acquisitionPaused),
    submissionPaused: Boolean(user.submissionPaused),
  });
  const [permissions, setPermissions] = useState(saved);
  const adjustmentRequest = useRef<{
    amount: number;
    reason: string;
    id: string;
  } | null>(null);
  const action = useAdminAction();
  const endpoint = "admin/users/" + user.id;
  const list = useQuery({
    queryKey: ["private-admin-user-credits", user.id, page, size],
    queryFn: () =>
      api<Paginated<CreditEntry> & { balance: number }>(
        `${endpoint}/credits?page=${page}&size=${size}`,
      ),
    retry: false,
    // 保留翻页时的余额；流水表格在新一页返回前显示加载状态。
    placeholderData: keepPreviousData,
  });
  const deducting = direction === "deduct";
  const delta = (deducting ? -1 : 1) * (amount ?? 0);
  const validAmount =
    amount !== undefined &&
    Number.isInteger(amount) &&
    amount > 0 &&
    amount <= 1_000_000;
  const changedPermissions = permissionOptions.filter(
    ({ key }) => permissions[key] !== saved[key],
  );
  const permissionsChanged = changedPermissions.length > 0;
  const adjustmentEdited =
    amount !== undefined || Boolean(adjustmentReason.trim());
  const balance = list.data?.balance ?? Number(user.credits ?? 0);
  const projectedBalance = balance + delta;
  const nickname = typeof user.nickname === "string" ? user.nickname : "";
  const identity = [nickname, String(user.wallet ?? "")]
    .filter(Boolean)
    .join(" · ");

  /** 页签间保留草稿，关闭弹窗时才确认是否放弃。 */
  function close() {
    if (action.busy) return;
    // NumberField 在失焦时提交数值，按 Escape 关闭时还要检查正在输入的文本。
    if (
      (adjustmentEdited || amountInput.current?.value || permissionsChanged) &&
      !window.confirm("还有未保存的积分或权限变更，确定关闭吗？")
    )
      return;
    onClose();
  }

  /** 相同内容重试沿用请求标识，成功记账后切回最新流水。 */
  async function saveAdjustment() {
    const reason = adjustmentReason.trim();
    if (
      !validAmount ||
      projectedBalance < 0 ||
      reason.length < 3 ||
      action.busy
    ) {
      return;
    }
    const previous = adjustmentRequest.current;
    const id =
      previous?.amount === delta && previous.reason === reason
        ? previous.id
        : crypto.randomUUID();
    adjustmentRequest.current = { amount: delta, reason, id };
    const ok = await action.run(
      () =>
        api(endpoint + "/credits", "POST", {
          amount: delta,
          reason,
          requestId: id,
        }),
      "积分调整已记账",
    );
    if (ok) {
      adjustmentRequest.current = null;
      setAmount(undefined);
      setDirection("add");
      setAdjustmentReason("");
      setPage(1);
      setTab("ledger");
    }
  }

  /** 社区设置仅在选项改变时提交，保存后更新表单基线。 */
  async function savePermissions() {
    const reason = permissionReason.trim();
    if (!permissionsChanged || reason.length < 3 || action.busy) return;
    const ok = await action.run(
      () =>
        api(endpoint + "/restrictions", "PATCH", { ...permissions, reason }),
      "社区权限已更新",
    );
    if (ok) {
      setSaved(permissions);
      setPermissionReason("");
    }
  }

  return (
    <AdminDialog
      open
      onClose={close}
      dismissible={!action.busy}
      title="流水与社区权限"
      description={identity}
      wide
      dialogClassName="adm-user-credits-dialog"
    >
      <div className="adm-user-credits">
        <aside className="adm-user-credits__summary" aria-label="账户摘要">
          <Card className="adm-user-credits__balance-card">
            <CreditFlowArt />
            <Card.Content className="adm-user-credits__summary-content">
              <div className="flex items-center gap-2 text-xs text-muted">
                <Coins size={15} aria-hidden="true" />
                当前可用余额
              </div>
              <p className="adm-user-credits__balance" role="status">
                <strong>{formatCredits(balance)}</strong> <span>积分</span>
              </p>
            </Card.Content>
          </Card>
          {/* 摘要只显示已生效状态；右侧开关反映当前编辑值。 */}
          <ul
            className="adm-user-credits__status"
            aria-label="已生效的社区权限"
            aria-live="polite"
          >
            {permissionOptions.map(({ key, title }) => (
              <li key={key} className="flex items-center justify-between gap-2">
                <span>{title}</span>
                <Chip
                  size="sm"
                  variant="soft"
                  color={saved[key] ? "warning" : "success"}
                >
                  {saved[key] ? "已暂停" : "已允许"}
                </Chip>
              </li>
            ))}
          </ul>
        </aside>
        <Tabs
          className="adm-user-credits__tabs"
          variant="secondary"
          selectedKey={tab}
          isDisabled={action.busy}
          onSelectionChange={(key) => {
            if (
              key === "ledger" ||
              key === "adjustment" ||
              key === "permissions"
            ) {
              action.clearError();
              setTab(key);
            }
          }}
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label="积分与社区管理">
              <Tabs.Tab id="ledger">
                <History size={15} aria-hidden="true" />
                积分流水
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="adjustment">
                <Coins size={15} aria-hidden="true" />
                调整积分
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="permissions">
                <ShieldCheck size={15} aria-hidden="true" />
                社区权限
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
          <Tabs.Panel id="ledger">
            <DataGrid
              label="用户积分流水"
              responsiveRecords
              compactPagination
              rows={list.data?.rows ?? []}
              total={list.data?.total}
              page={page}
              pageSize={list.data?.size ?? size}
              pending={list.isPending || list.isPlaceholderData}
              error={list.error}
              onRefresh={list.refetch}
              refreshing={list.isFetching}
              showColumnVisibility={false}
              allowsColumnResize={false}
              emptyTitle="暂无积分流水"
              emptyDescription="积分发放、扣减等记录会显示在这里。"
              toolbar={
                <span className="self-center text-sm font-medium text-foreground">
                  变动记录
                </span>
              }
              scrollContainerClassName="max-h-[min(46vh,28rem)] overflow-auto"
              onQueryChange={(value) => {
                if (value.size) setSize(Number(value.size));
                setPage(Number(value.page) || 1);
              }}
              columns={creditColumns}
            />
          </Tabs.Panel>
          <Tabs.Panel id="adjustment">
            <form
              className="adm-user-credits__form"
              onSubmit={(event) => {
                event.preventDefault();
                void saveAdjustment();
              }}
            >
              {/* 先选择方向，NumberField 始终输入正整数，提交时再转换为有符号变动。 */}
              <div
                role="group"
                aria-label="积分调整方向"
                className="adm-user-credits__direction"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={deducting ? "ghost" : "outline"}
                  aria-pressed={!deducting}
                  isDisabled={action.busy}
                  onPress={() => setDirection("add")}
                >
                  <Plus size={15} aria-hidden="true" /> 增加积分
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={deducting ? "outline" : "ghost"}
                  aria-pressed={deducting}
                  isDisabled={action.busy}
                  onPress={() => setDirection("deduct")}
                >
                  <Minus size={15} aria-hidden="true" /> 扣减积分
                </Button>
              </div>
              <NumberField
                fullWidth
                variant="secondary"
                value={amount ?? NaN}
                onChange={(value) =>
                  setAmount(Number.isFinite(value) ? value : undefined)
                }
                minValue={1}
                maxValue={1_000_000}
                step={1}
                isRequired
                isReadOnly={action.busy}
                isInvalid={
                  amount !== undefined && (!validAmount || projectedBalance < 0)
                }
                validationBehavior="aria"
              >
                <Label>变动积分</Label>
                <NumberField.Group>
                  <NumberField.DecrementButton />
                  <NumberField.Input ref={amountInput} />
                  <NumberField.IncrementButton />
                </NumberField.Group>
                <Description>
                  单次可{deducting ? "扣减" : "增加"} 1 至 1,000,000 积分。
                </Description>
                <FieldError>
                  {projectedBalance < 0
                    ? "扣减积分不能超过当前余额。"
                    : "请输入 1 至 1,000,000 之间的整数。"}
                </FieldError>
              </NumberField>
              <div
                className="adm-user-credits__balance-preview"
                aria-live="polite"
              >
                <div>
                  <span>当前余额</span>
                  <strong className="tabular-nums">
                    {formatCredits(balance)}
                  </strong>
                </div>
                <ArrowRight size={17} aria-hidden="true" />
                <div>
                  <span>调整后余额</span>
                  <strong
                    className={cn("tabular-nums", {
                      "text-success": delta > 0,
                      "text-danger": delta < 0,
                    })}
                  >
                    {projectedBalance < 0
                      ? "余额不足"
                      : `${formatCredits(projectedBalance)} 积分`}
                  </strong>
                </div>
                {amount !== undefined && validAmount && (
                  <Chip
                    size="sm"
                    variant="soft"
                    color={delta > 0 ? "success" : "warning"}
                  >
                    {delta > 0 ? (
                      <ArrowUpRight size={14} />
                    ) : (
                      <ArrowDownRight size={14} />
                    )}
                    {deducting ? "扣减" : "增加"} {formatCredits(amount)}
                  </Chip>
                )}
              </div>
              <AdminTextArea
                label="积分调整原因"
                note="至少 3 个字，原因将记入流水。"
                value={adjustmentReason}
                onChange={(event) => setAdjustmentReason(event.target.value)}
                maxLength={2000}
                readOnly={action.busy}
                required
                rows={3}
              />
              {action.error && <AdminAlert>{action.error}</AdminAlert>}
              <div className="adm-user-credits__form-footer">
                <CreditSubmit
                  label={deducting ? "扣减并记入流水" : "增加并记入流水"}
                  destructive={deducting}
                  pendingLabel="正在记账"
                  pending={action.busy}
                  disabled={
                    !validAmount ||
                    projectedBalance < 0 ||
                    adjustmentReason.trim().length < 3
                  }
                />
              </div>
            </form>
          </Tabs.Panel>
          <Tabs.Panel id="permissions">
            <form
              className="adm-user-credits__form"
              onSubmit={(event) => {
                event.preventDefault();
                void savePermissions();
              }}
            >
              <ul
                className="adm-user-credits__permission-list"
                aria-label="社区权限设置"
              >
                {permissionOptions.map(
                  ({ key, title, description, label, Icon }) => (
                    <li
                      key={key}
                      data-changed={permissions[key] !== saved[key]}
                    >
                      <span className="adm-metric-icon" data-tone="blue">
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <strong className="text-sm">{title}</strong>
                        <p className="text-xs leading-relaxed text-muted">
                          {description}
                        </p>
                      </div>
                      {/* 开关打开即允许，提交时仍使用服务端的暂停标记。 */}
                      <Switch
                        aria-label={label}
                        isDisabled={action.busy}
                        isSelected={!permissions[key]}
                        onChange={(allowed) =>
                          setPermissions((current) => ({
                            ...current,
                            [key]: !allowed,
                          }))
                        }
                      >
                        <Switch.Content>
                          <Switch.Control>
                            <Switch.Thumb />
                          </Switch.Control>
                        </Switch.Content>
                      </Switch>
                    </li>
                  ),
                )}
              </ul>
              <p className="adm-user-credits__note">
                <Info size={15} aria-hidden="true" />
                暂停后，用户仍可编辑和导出已有简历。
              </p>
              {permissionsChanged && (
                <AdminTextArea
                  label="权限变更原因"
                  note="至少 3 个字，原因将记入审计。"
                  value={permissionReason}
                  onChange={(event) => setPermissionReason(event.target.value)}
                  maxLength={2000}
                  readOnly={action.busy}
                  required
                  rows={3}
                />
              )}
              {action.error && <AdminAlert>{action.error}</AdminAlert>}
              <div className="adm-user-credits__form-footer">
                {permissionsChanged && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="adm-user-credits__unsaved" role="status">
                      {changedPermissions
                        .map(
                          ({ key, title }) =>
                            `${title}${permissions[key] ? "将暂停" : "将恢复"}`,
                        )
                        .join("、")}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      isDisabled={action.busy}
                      onPress={() => {
                        setPermissions(saved);
                        setPermissionReason("");
                        action.clearError();
                      }}
                    >
                      撤销更改
                    </Button>
                  </div>
                )}
                <CreditSubmit
                  label="保存社区权限"
                  pendingLabel="正在保存"
                  pending={action.busy}
                  disabled={
                    !permissionsChanged || permissionReason.trim().length < 3
                  }
                />
              </div>
            </form>
          </Tabs.Panel>
        </Tabs>
      </div>
    </AdminDialog>
  );
}
