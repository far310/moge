"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useForm,
  type Resolver,
  type Path,
  type UseFormReturn,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Accordion, Button, Tabs, buttonVariants } from "@heroui/react";
import { AdminCheckbox, AdminField, AdminTextArea } from "./controls";
import { DataGrid } from "@/components/ui/table/data-grid";
import {
  Save,
  ArrowRight,
  GitPullRequest,
  CheckCircle2,
  FlaskConical,
  RotateCcw,
  Circle,
  Info,
} from "lucide-react";
import { api } from "@/lib/http/platform-client";
import { configSchema } from "@/features/admin/settings/schema";
import type { PlatformConfig } from "@/types/business/admin/settings";
import {
  AdminAlert,
  AdminDialog,
  Heading,
  Panel,
  SectionLinks,
  QueryState,
  useAdminAction,
  useUnsaved,
  Badge,
  date,
  Confirmation,
} from "./shared";
export type ConfigVersion = {
  id: string;
  value: PlatformConfig;
  tested: boolean;
  published: boolean;
  createdAt: string;
};
export type Workspace = {
  headId: string | null;
  publishedId: string | null;
  current: PlatformConfig;
  draft: ConfigVersion | null;
  versions: ConfigVersion[];
  secretChanges: Record<string, boolean>;
};
function useWorkspace() {
  return useQuery({
    queryKey: ["private-admin-workspace"],
    queryFn: () => api<Workspace>("admin/workspace"),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}
function Field({
  form,
  name,
  label,
  type = "text",
  note,
}: {
  form: UseFormReturn<PlatformConfig>;
  name: Path<PlatformConfig>;
  label: string;
  type?: string;
  note?: string;
}) {
  const keys = name.split(".");
  let error: unknown = form.formState.errors;
  for (const k of keys)
    error = (error as Record<string, unknown> | undefined)?.[k];
  const err = (error as { message?: string } | undefined)?.message;
  if (type === "checkbox")
    return (
      <AdminCheckbox
        label={label}
        note={note}
        isSelected={!!form.watch(name)}
        onChange={(v) =>
          form.setValue(name, v, { shouldDirty: true, shouldValidate: true })
        }
      />
    );
  const props = form.register(name, { valueAsNumber: type === "number" });
  return type === "textarea" ? (
    <AdminTextArea
      label={label}
      rows={6}
      {...props}
      value={String(form.watch(name) ?? "")}
      error={err}
      note={note}
    />
  ) : (
    <AdminField
      label={label}
      type={type}
      step={type === "number" ? "any" : undefined}
      {...props}
      value={String(form.watch(name) ?? "")}
      error={err}
      note={note}
      autoComplete={type === "password" ? "new-password" : undefined}
    />
  );
}
/** 管理 AI 或支付配置，保存草稿与线上发布分开。 */
export function ConfigEditor({ section }: { section: "ai" | "billing" }) {
  const workspace = useWorkspace(),
    action = useAdminAction(),
    client = useQueryClient(),
    [baseline, setBaseline] = useState<{
      head: string | null;
      value: PlatformConfig;
    } | null>(null),
    [task, setTask] = useState<"diagnose" | "polish" | "translate">("diagnose");
  const form = useForm<PlatformConfig>({
    resolver: zodResolver(configSchema) as Resolver<PlatformConfig>,
  });
  useEffect(() => {
    if (workspace.data && !baseline) {
      const value = workspace.data.draft?.value || workspace.data.current;
      setBaseline({ head: workspace.data.headId, value });
      form.reset(value);
    }
  }, [workspace.data, baseline, form]);
  useUnsaved(form.formState.isDirty);
  const f = (
    name: Path<PlatformConfig>,
    label: string,
    type = "text",
    note?: string,
  ) => (
    <Field
      key={name}
      form={form}
      name={name}
      label={label}
      type={type}
      note={note}
    />
  );
  async function save(value: PlatformConfig) {
    await action.run(async () => {
      await api("admin/workspace", "PATCH", {
        section,
        config: value,
        expectedHead: baseline!.head,
      });
      const next = await api<Workspace>("admin/workspace");
      const nextValue = next.draft?.value || next.current;
      setBaseline({ head: next.headId, value: nextValue });
      form.reset(nextValue);
      client.setQueryData(["private-admin-workspace"], next);
    }, "已保存到平台草稿，线上配置尚未改变");
  }
  function reload() {
    if (
      form.formState.isDirty &&
      !window.confirm("重新载入会放弃本页未保存的输入，确定继续吗？")
    )
      return;
    // 网络失败时保留当前输入，只有成功取得配置后才替换表单。
    void workspace.refetch().then(({ data, isSuccess }) => {
      if (!isSuccess || !data) return;
      const value = data.draft?.value || data.current;
      setBaseline({ head: data.headId, value });
      form.reset(value);
    });
  }
  return (
    <>
      <Heading
        title={section === "ai" ? "AI 设置" : "支付与权益"}
        description={
          section === "ai"
            ? "配置服务商、模型与任务提示词，以及用户额度和平台预算。"
            : "配置稳定币收款与用户权益，保存草稿后到配置发布页统一生效。"
        }
        action={
          <Link
            href="/admin/releases"
            className={buttonVariants({ variant: "outline" })}
          >
            配置发布 <ArrowRight size={15} />
          </Link>
        }
      />
      <QueryState
        pending={workspace.isPending}
        error={workspace.error}
        retry={workspace.refetch}
      />
      {baseline && (
        <form className="adm-settings" onSubmit={form.handleSubmit(save)}>
          <SectionLinks
            items={
              section === "ai"
                ? [
                    ["ai-tasks", "任务配置"],
                    ["ai-quota", "用户次数"],
                    ["ai-budget", "平台预算"],
                  ]
                : [
                    ["billing-payment", "稳定币收款"],
                    ["billing-quota", "空间与额度"],
                    ["billing-credits", "社区积分"],
                    ["billing-sharing", "分享设置"],
                  ]
            }
          />
          <div className="adm-draft-strip">
            <span>
              <Circle size={8} fill="currentColor" />
              {form.formState.isDirty
                ? "有未保存更改"
                : workspace.data?.draft
                  ? "正在编辑平台草稿"
                  : "以上线配置为基线"}
            </span>
            <code>
              {baseline.head ? baseline.head.slice(0, 8) : "初始配置"}
            </code>
            <Button
              variant="ghost"
              size="sm"
              onPress={reload}
              isPending={workspace.isFetching}
              isDisabled={action.busy}
            >
              重新载入
            </Button>
          </div>
          {workspace.data?.headId !== baseline.head && (
            <AdminAlert>
              平台草稿已在其他页面更新。当前输入已保留，请重新载入并对比后保存。
            </AdminAlert>
          )}
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          {section === "ai" ? (
            <>
              <Panel
                id="ai-tasks"
                title="任务配置"
                description="三个任务分别设置服务商和提示词，共享每日用户次数。"
              >
                <Tabs
                  selectedKey={task}
                  onSelectionChange={(key) => setTask(key as typeof task)}
                  variant="secondary"
                  className="adm-ai-tabs"
                >
                  <Tabs.ListContainer>
                    <Tabs.List aria-label="AI 任务">
                      {(["diagnose", "polish", "translate"] as const).map(
                        (t, i) => (
                          <Tabs.Tab id={t} key={t}>
                            {["简历诊断", "内容润色", "语言翻译"][i]}
                            <Tabs.Indicator />
                          </Tabs.Tab>
                        ),
                      )}
                    </Tabs.List>
                  </Tabs.ListContainer>
                  <Tabs.Panel id={task}>
                    <div className="adm-form" key={task}>
                      {f(`ai.${task}.enabled`, "启用此任务", "checkbox")}
                      <div className="adm-form-grid">
                        {f(`ai.${task}.name`, "服务商显示名称")}
                        {f(`ai.${task}.model`, "模型名称")}
                        {f(
                          `ai.${task}.endpoint`,
                          "OpenAI 兼容基础地址",
                          "url",
                          "例如 https://provider.example/v1",
                        )}
                        {f(
                          `ai.${task}.apiKey`,
                          "API 密钥",
                          "password",
                          "遮罩表示保留；输入新值替换，清空表示删除。",
                        )}
                      </div>
                      {f(
                        `ai.${task}.prompt`,
                        "任务提示词",
                        "textarea",
                        "保存为草稿不会影响当前用户调用。",
                      )}
                      <Accordion className="adm-advanced">
                        <Accordion.Item>
                          <Accordion.Heading>
                            <Accordion.Trigger>
                              输入输出限制与估算费率
                              <Accordion.Indicator />
                            </Accordion.Trigger>
                          </Accordion.Heading>
                          <Accordion.Panel>
                            <Accordion.Body>
                              <div className="adm-form-grid">
                                {f(
                                  `ai.${task}.inputLimit`,
                                  "输入字符上限",
                                  "number",
                                )}
                                {f(
                                  `ai.${task}.outputLimit`,
                                  "输出 Token 上限",
                                  "number",
                                )}
                                {f(
                                  `ai.${task}.inputRate`,
                                  "输入每百万 Token 费率",
                                  "number",
                                )}
                                {f(
                                  `ai.${task}.outputRate`,
                                  "输出每百万 Token 费率",
                                  "number",
                                )}
                              </div>
                            </Accordion.Body>
                          </Accordion.Panel>
                        </Accordion.Item>
                      </Accordion>
                    </div>
                  </Tabs.Panel>
                </Tabs>
              </Panel>
              <Panel
                id="ai-quota"
                title="每日用户次数"
                description="上海时间每日零点重置，诊断、润色和翻译共用；调用失败释放用户次数。"
              >
                <div className="adm-form adm-form-grid">
                  {f("quotas.freeAI", "免费用户每日次数", "number")}
                  {f("quotas.vipAI", "永久 VIP 每日次数", "number")}
                </div>
              </Panel>
              <Panel
                id="ai-budget"
                title="平台每日预算"
                description="达到任一上限暂停新任务。供应商已产生的成本仍计入预算；金额为按配置费率估算。"
              >
                <div className="adm-form adm-form-grid">
                  {f("budget.calls", "调用次数上限（含失败）", "number")}
                  {f("budget.tokens", "Token 总量上限", "number")}
                  {f("budget.cost", "估算费用上限", "number")}
                </div>
              </Panel>
            </>
          ) : (
            <>
              <Panel
                id="billing-payment"
                title="稳定币收款"
                description="支持 Ethereum、Base、Arbitrum、Optimism 和 Polygon 的已配置稳定币。"
              >
                <div className="adm-form">
                  {f("payment.enabled", "启用收款", "checkbox")}
                  <div className="adm-form-grid">
                    {f("payment.chainId", "网络 Chain ID", "number")}
                    {f("payment.name", "网络显示名称")}
                    {f("payment.rpc", "RPC 地址", "url")}
                    {f("payment.token", "稳定币合约地址")}
                    {f(
                      "payment.symbol",
                      "币种符号",
                      "text",
                      "支持 USDC / USDT / DAI / USDS",
                    )}
                    {f("payment.decimals", "代币精度", "number")}
                    {f(
                      "payment.amount",
                      "永久 VIP 支付金额",
                      "text",
                      "按所配置代币数量支付，Gas 另付。",
                    )}
                    {f("payment.recipient", "收款钱包地址")}
                    {f("payment.confirmations", "到账确认数", "number")}
                  </div>
                  <div className="adm-callout">
                    <Info size={16} />
                    <span>
                      旧订单长期有效并锁定旧配置。修改收款地址不会改写旧订单；停止旧收款须明确取消相关待支付订单。
                    </span>
                  </div>
                </div>
              </Panel>
              <Panel
                id="billing-quota"
                title="云端空间与简历额度"
                description="永久 VIP 解锁全部高级模板；调整额度不自动删除用户现有内容。"
              >
                <div className="adm-form adm-form-grid">
                  {f("quotas.freeCount", "免费用户简历份数", "number")}
                  {f("quotas.vipCount", "VIP 简历份数", "number")}
                  {f("quotas.freeMB", "免费用户空间（MB）", "number")}
                  {f("quotas.vipMB", "VIP 空间（MB）", "number")}
                </div>
              </Panel>
              <Panel
                id="billing-credits"
                title="社区模板积分"
                description="初次签名登录赠送一次；模板一次解锁，VIP 由平台按标价补贴作者，首版不设补贴日额度。"
              >
                <div className="adm-form adm-form-grid">
                  {f("credits.initialGrant", "首次登录赠送积分", "number")}
                  {f(
                    "credits.maxTemplatePrice",
                    "模板最高标价（积分）",
                    "number",
                  )}
                </div>
              </Panel>
              <Panel
                id="billing-sharing"
                title="分享默认设置"
                description="仅影响新建分享链接；每份简历仍由所有者独立控制下载权限。"
              >
                <div className="adm-form">
                  {f(
                    "sharing.pdf",
                    "新建预览链接默认允许 PDF 下载",
                    "checkbox",
                  )}
                </div>
              </Panel>
            </>
          )}
          {Object.keys(form.formState.errors).length > 0 && (
            <AdminAlert>
              部分字段填写不完整或格式无效，请检查标红字段。
            </AdminAlert>
          )}
          <div className="adm-save-bar" data-sticky={form.formState.isDirty}>
            <div>
              <strong>
                {form.formState.isDirty
                  ? "更改尚未保存"
                  : "保存草稿不会立即生效"}
              </strong>
              <span>统一平台草稿 · 测试后集中发布</span>
            </div>
            <Button
              type="submit"
              isPending={action.busy}
              isDisabled={
                !form.formState.isDirty ||
                workspace.data?.headId !== baseline.head
              }
            >
              <Save size={16} />
              保存到平台草稿
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
const names: Record<string, string> = {
  payment: "支付",
  quotas: "用户额度",
  ai: "AI",
  budget: "平台预算",
  sharing: "分享",
  credits: "模板积分",
  initialGrant: "首次登录赠分",
  maxTemplatePrice: "模板价格上限",
  enabled: "启用",
  chainId: "网络 ID",
  name: "显示名称",
  rpc: "RPC 地址",
  token: "稳定币合约",
  symbol: "币种",
  decimals: "代币精度",
  amount: "支付金额",
  recipient: "收款钱包",
  confirmations: "确认数",
  freeCount: "免费简历份数",
  vipCount: "VIP 简历份数",
  freeMB: "免费空间 MB",
  vipMB: "VIP 空间 MB",
  freeAI: "免费 AI 次数",
  vipAI: "VIP AI 次数",
  diagnose: "诊断",
  polish: "润色",
  translate: "翻译",
  endpoint: "服务地址",
  model: "模型",
  apiKey: "密钥",
  prompt: "提示词",
  inputLimit: "输入上限",
  outputLimit: "输出上限",
  inputRate: "输入费率",
  outputRate: "输出费率",
  calls: "调用上限",
  tokens: "Token 上限",
  cost: "估算费用上限",
  pdf: "PDF 默认下载",
};
function flatten(value: unknown, prefix = ""): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => {
      const key = prefix ? prefix + "." + k : k;
      return v && typeof v === "object"
        ? Object.entries(flatten(v, key))
        : [[key, v]];
    }),
  );
}
const show = (v: unknown) =>
  typeof v === "boolean"
    ? v
      ? "开启"
      : "关闭"
    : v === ""
      ? "未配置"
      : String(v);
/** 按线上版本、待发布草稿和历史版本组织发布工作。 */
export function Releases() {
  const workspace = useWorkspace(),
    action = useAdminAction(),
    [confirm, setConfirm] = useState<{
      title: string;
      message: string;
      fn: () => Promise<unknown>;
    } | null>(null),
    [testResult, setTestResult] = useState<{
      id: string;
      ok: boolean;
      message: string;
    } | null>(null),
    [selectedVersion, setSelectedVersion] = useState<ConfigVersion | null>(
      null,
    );
  const d = workspace.data,
    draft = d?.draft;
  const current = flatten(d?.current || {}),
    changed = Object.entries(flatten(draft?.value || {})).filter(
      ([key, value]) =>
        key.endsWith(".apiKey")
          ? !!d?.secretChanges[key.split(".")[1]]
          : current[key] !== value,
    );
  async function test() {
    if (!draft) return;
    setTestResult(null);
    const ok = await action.run(
      () => api(`admin/config/${draft.id}/test`, "POST"),
      "配置测试已通过",
    );
    setTestResult({
      id: draft.id,
      ok,
      message: ok
        ? "支付及已启用 AI 服务测试通过，可以发布此版本。"
        : "测试未通过，请检查错误说明并修正草稿。",
    });
  }
  return (
    <>
      <Heading
        title="配置发布"
        description="集中检查平台草稿的全部改动，完成测试后统一发布。"
      />
      <QueryState
        pending={workspace.isPending}
        error={workspace.error}
        retry={workspace.refetch}
      />
      {d && (
        <>
          <section className="adm-release-summary" aria-label="配置版本状态">
            <div>
              <span>当前线上版本</span>
              <strong>
                {d.publishedId ? d.publishedId.slice(0, 8) : "默认配置"}
              </strong>
              <small>对所有用户生效</small>
            </div>
            <ArrowRight size={20} />
            <div>
              <span>平台工作草稿</span>
              <strong>{draft ? draft.id.slice(0, 8) : "暂无待发布草稿"}</strong>
              <small>
                {draft ? date(draft.createdAt) : "从 AI 或支付设置开始修改"}
              </small>
            </div>
            <Badge
              value={draft?.tested ? "success" : "draft"}
              label={
                draft ? (draft.tested ? "测试已通过" : "待测试") : "与线上一致"
              }
            />
          </section>
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          <Panel
            title="本次发布变更"
            description="对比当前线上配置与平台工作草稿，发布将使全部改动一起生效。"
          >
            {draft ? (
              <>
                <DataGrid
                  label="本次发布变更"
                  rows={changed.map(([key, value]) => ({
                    id: key,
                    key,
                    value,
                  }))}
                  columns={[
                    {
                      id: "key",
                      title: "配置项",
                      rowHeader: true,
                      minWidth: 109,
                      render: ({ key, value }) => (
                        <>
                          {key
                            .split(".")
                            .map((k) => names[k] || k)
                            .join(" / ")}
                        </>
                      ),
                    },
                    {
                      id: "current",
                      title: "当前线上",
                      minWidth: 86,
                      render: ({ key, value }) => (
                        <>
                          {key.endsWith(".apiKey")
                            ? current[key]
                              ? "已配置"
                              : "未配置"
                            : show(current[key])}
                        </>
                      ),
                    },
                    {
                      id: "draft",
                      title: "待发布草稿",
                      minWidth: 86,
                      render: ({ key, value }) => (
                        <>
                          {key.endsWith(".apiKey")
                            ? value
                              ? "密钥已变更"
                              : "移除密钥"
                            : show(value)}
                        </>
                      ),
                    },
                  ]}
                  emptyTitle="配置内容与线上一致"
                  emptyDescription="草稿版本已建立，可以继续编辑或核对历史。"
                />
                <div className="adm-release-actions">
                  <div>
                    <FlaskConical size={18} />
                    <p>
                      测试会连接配置的 RPC 和已启用的 AI
                      服务，并发送最小测试请求，可能产生服务商费用。
                      <br />
                      不会发送用户简历，也不会发起付款。
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    isPending={action.busy}
                    onPress={test}
                  >
                    <FlaskConical size={15} />
                    测试当前草稿
                  </Button>
                  <Button
                    isDisabled={!draft.tested || action.busy}
                    onPress={() =>
                      setConfirm({
                        title: "发布平台配置",
                        message: `确认将版本 ${draft.id.slice(0, 8)} 的全部改动设为线上配置吗？旧支付订单不受改写。`,
                        fn: () =>
                          api(`admin/config/${draft.id}/publish`, "POST", {
                            expectedHead: d.headId,
                          }),
                      })
                    }
                  >
                    <GitPullRequest size={16} />
                    确认发布
                  </Button>
                </div>
                {testResult?.id === draft.id && (
                  <AdminAlert status={testResult.ok ? "success" : "danger"}>
                    {testResult.message}
                  </AdminAlert>
                )}
              </>
            ) : (
              <div className="adm-empty">
                <CheckCircle2 size={30} />
                <strong>当前没有待发布变更</strong>
                <p>在 AI 或支付与权益页面保存草稿后，再到这里测试发布。</p>
                <div>
                  <Link className="adm-text-link" href="/admin/ai">
                    配置 AI <ArrowRight size={14} />
                  </Link>
                  <Link className="adm-text-link" href="/admin/billing">
                    支付与权益 <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            )}
          </Panel>
          <Panel
            title="版本历史"
            description="保留最近 30 个配置版本供查看和回滚；回滚会生成新草稿，需重新测试发布。"
          >
            <DataGrid
              label="配置版本历史"
              responsiveRecords
              rows={d.versions}
              columns={[
                {
                  id: "id",
                  title: "版本",
                  rowHeader: true,
                  render: (v) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`查看配置 ${v.id.slice(0, 8)}`}
                      onPress={() => setSelectedVersion(v)}
                    >
                      <code>{v.id.slice(0, 8)}</code>
                    </Button>
                  ),
                },
                {
                  id: "createdAt",
                  title: "保存时间",
                  render: (v) => <>{date(v.createdAt)}</>,
                },
                {
                  id: "status",
                  title: "状态",
                  render: (v) => (
                    <>
                      <Badge
                        value={
                          v.id === d.publishedId
                            ? "active"
                            : v.tested
                              ? "success"
                              : "draft"
                        }
                        label={
                          v.id === d.publishedId
                            ? "当前线上"
                            : v.id === d.headId
                              ? v.tested
                                ? "待发布 · 已测试"
                                : "待测试草稿"
                              : "历史版本"
                        }
                      />
                    </>
                  ),
                },
                {
                  id: "actions",
                  title: "操作",
                  render: (v) => (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        isDisabled={action.busy || v.id === draft?.id}
                        onPress={() => {
                          action.clearError();
                          setConfirm({
                            title: "回滚为新草稿",
                            message:
                              "此操作会用选定历史版本创建新的完整工作草稿，替代当前工作草稿；线上配置保持不变。",
                            fn: () =>
                              api(`admin/config/${v.id}/rollback`, "POST", {
                                expectedHead: d.headId,
                              }),
                          });
                        }}
                      >
                        <RotateCcw size={14} />
                        回滚为草稿
                      </Button>
                    </>
                  ),
                },
              ]}
            />
          </Panel>
        </>
      )}
      {/* 密钥继续使用服务端遮罩；长配置不在版本表格内展开。 */}
      <AdminDialog
        open={!!selectedVersion}
        onClose={() => setSelectedVersion(null)}
        title="配置版本详情"
        description={
          selectedVersion
            ? `${selectedVersion.id} · ${date(selectedVersion.createdAt)} · 密钥已遮罩`
            : undefined
        }
        wide
      >
        {selectedVersion && (
          <pre>{JSON.stringify(selectedVersion.value, null, 2)}</pre>
        )}
      </AdminDialog>
      <Confirmation
        value={confirm}
        busy={action.busy}
        error={action.error}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm)
            void action
              .run(confirm.fn, "配置操作已完成并记录审计")
              .then((ok) => {
                if (ok) setConfirm(null);
              });
        }}
      />
    </>
  );
}
