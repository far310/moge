"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Card,
  Chip,
  Description,
  FieldError,
  Label,
  NumberField,
  Spinner,
  Tabs,
} from "@heroui/react";
import { cn } from "cn";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Coins,
  History,
  Info,
  ShieldCheck,
} from "lucide-react";
import { DataGrid, type GridColumn } from "@/components/ui/table/data-grid";
import { creditLabels } from "@/features/account/credits/labels";
import { api } from "@/lib/http/platform-client";
import type { CreditEntry } from "@/types/business/account/credits";
import type { Paginated } from "@/types/common/pagination";
import { AdminSelect, AdminTextArea } from "./controls";
import { CreditFlowArt } from "./credit-flow-art";
import { AdminAlert, AdminDialog, date, useAdminAction } from "./shared";

/** 积分流水 UI 复用业务分类，并显示明确的增减符号。 */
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
      <strong className={cn("tabular-nums", { "text-success": amount > 0 })}>
        {amount > 0 ? "+" : ""}
        {amount}
      </strong>
    ),
  },
  {
    id: "reason",
    title: "说明",
    render: (row) => <span className="wrap-anywhere">{row.reason || "—"}</span>,
  },
];

/** 提交期间保留原按钮宽度，在同一位置显示对应操作的进度。 */
function CreditSubmit({
  label,
  pendingLabel,
  pending,
  disabled,
}: {
  label: string;
  pendingLabel: string;
  pending: boolean;
  disabled: boolean;
}) {
  return (
    <Button
      type="submit"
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

/** 根据所选用户展示余额、流水和社区权限；关闭后由列表清理当前选择。 */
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
  const [amount, setAmount] = useState<number | undefined>();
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
  });
  const delta = amount ?? 0;
  const validAmount =
    amount !== undefined &&
    Number.isInteger(amount) &&
    amount !== 0 &&
    Math.abs(amount) <= 1_000_000;
  const acquisitionChanged =
    permissions.acquisitionPaused !== saved.acquisitionPaused;
  const submissionChanged =
    permissions.submissionPaused !== saved.submissionPaused;
  const permissionsChanged = acquisitionChanged || submissionChanged;
  const balance = list.data?.balance ?? Number(user.credits ?? 0);
  const projectedBalance = balance + delta;
  // 摘要只反映已保存的权限，编辑中的选项保留在表单内。
  const permissionsRestricted =
    saved.acquisitionPaused || saved.submissionPaused;
  const nickname = typeof user.nickname === "string" ? user.nickname : "";
  const identity = [nickname, String(user.wallet ?? "")]
    .filter(Boolean)
    .join(" · ");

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
      onClose={onClose}
      dismissible={!action.busy}
      title="流水与社区权限"
      description={identity}
      wide
      dialogClassName="adm-user-credits-dialog"
    >
      <div className="adm-user-credits">
        <Card className="adm-user-credits__summary">
          <CreditFlowArt />
          <Card.Content className="adm-user-credits__summary-content">
            <span className="adm-user-credits__summary-icon" aria-hidden="true">
              <Coins size={20} />
            </span>
            <div className="adm-user-credits__summary-copy">
              <span className="adm-user-credits__eyebrow">当前可用余额</span>
              <div className="adm-user-credits__balance">
                <strong className="tabular-nums">
                  {balance.toLocaleString("zh-CN")}
                </strong>{" "}
                <span>积分</span>
              </div>
            </div>
            <div role="status" className="adm-user-credits__status">
              <Chip
                size="sm"
                variant="soft"
                color={permissionsRestricted ? "warning" : "success"}
              >
                <ShieldCheck size={14} aria-hidden="true" />
                {permissionsRestricted ? "社区权限受限" : "社区权限正常"}
              </Chip>
            </div>
          </Card.Content>
        </Card>
        <Tabs
          className="adm-user-credits__tabs"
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
              pending={list.isPending}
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
              <NumberField
                fullWidth
                className="adm-user-credits__number-field"
                variant="secondary"
                value={amount}
                onChange={setAmount}
                minValue={-1_000_000}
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
                  <NumberField.Input />
                  <NumberField.IncrementButton />
                </NumberField.Group>
                <Description>
                  正数增加、负数扣减；单次变动范围为 ±1,000,000。
                </Description>
                <FieldError>
                  {projectedBalance < 0
                    ? "扣减积分不能超过当前余额。"
                    : "请输入不为零且不超过 1,000,000 的整数。"}
                </FieldError>
              </NumberField>
              <div
                className="adm-user-credits__balance-preview"
                aria-live="polite"
              >
                <div>
                  <span>当前余额</span>
                  <strong className="tabular-nums">
                    {balance.toLocaleString("zh-CN")}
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
                      : `${projectedBalance.toLocaleString("zh-CN")} 积分`}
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
                    {delta > 0 ? `增加 ${delta}` : `扣减 ${Math.abs(delta)}`}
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
                  label={delta < 0 ? "扣减并记入流水" : "调整并记入流水"}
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
              <div className="adm-user-credits__permission-grid">
                <Card
                  className="adm-user-credits__permission-card"
                  data-changed={acquisitionChanged}
                >
                  <Card.Header>
                    <div
                      className="adm-user-credits__permission-icon"
                      aria-hidden="true"
                    >
                      <Coins size={16} />
                    </div>
                    <div>
                      <Card.Title>模板获取</Card.Title>
                      <Card.Description>控制用户使用社区模板</Card.Description>
                    </div>
                  </Card.Header>
                  <Card.Content>
                    <AdminSelect
                      label="模板获取权限"
                      disabled={action.busy}
                      value={
                        permissions.acquisitionPaused ? "paused" : "enabled"
                      }
                      onChange={(value) =>
                        setPermissions((current) => ({
                          ...current,
                          acquisitionPaused: value === "paused",
                        }))
                      }
                      options={[
                        ["enabled", "允许获取模板"],
                        ["paused", "暂停获取模板"],
                      ]}
                    />
                  </Card.Content>
                </Card>
                <Card
                  className="adm-user-credits__permission-card"
                  data-changed={submissionChanged}
                >
                  <Card.Header>
                    <div
                      className="adm-user-credits__permission-icon"
                      aria-hidden="true"
                    >
                      <ShieldCheck size={16} />
                    </div>
                    <div>
                      <Card.Title>模板投稿</Card.Title>
                      <Card.Description>控制用户提交社区作品</Card.Description>
                    </div>
                  </Card.Header>
                  <Card.Content>
                    <AdminSelect
                      label="模板投稿权限"
                      disabled={action.busy}
                      value={
                        permissions.submissionPaused ? "paused" : "enabled"
                      }
                      onChange={(value) =>
                        setPermissions((current) => ({
                          ...current,
                          submissionPaused: value === "paused",
                        }))
                      }
                      options={[
                        ["enabled", "允许投稿"],
                        ["paused", "暂停投稿"],
                      ]}
                    />
                  </Card.Content>
                </Card>
              </div>
              <p className="adm-user-credits__note">
                <Info size={15} aria-hidden="true" />
                暂停后，用户仍可编辑和导出已有简历。
              </p>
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
              {action.error && <AdminAlert>{action.error}</AdminAlert>}
              <div className="adm-user-credits__form-footer">
                {permissionsChanged && (
                  <span className="adm-user-credits__unsaved">
                    有未保存的变更
                  </span>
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
