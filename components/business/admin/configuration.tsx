"use client";
import { useContext, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useController,
  useForm,
  type Resolver,
  type Path,
  type UseFormReturn,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Accordion,
  Button,
  Card,
  FieldError,
  Label,
  NumberField,
  Switch,
  Tabs,
} from "@heroui/react";
import { AdminField, AdminSelect, AdminTextArea } from "./controls";
import {
  Save,
  ArrowUpRight,
  Bot,
  Coins,
  CreditCard,
  FileDown,
  HardDrive,
  SlidersHorizontal,
  Gauge,
  Languages,
  Network,
  RefreshCw,
  ScanText,
  Sparkles,
  Users,
  type LucideIcon,
  Info,
} from "lucide-react";
import { api } from "@/lib/http/platform-client";
import { configSchema } from "@/features/admin/settings/schema";
import { recommendedAiPrompts } from "@/features/admin/settings/ai-prompts";
import {
  getPaymentTokenPreset,
  paymentSymbols,
} from "@/features/admin/settings/payment-presets";
import { paymentChains } from "@/config/payment-chains";
import type { Payment, PlatformConfig } from "@/types/business/admin/settings";
import {
  AdminAlert,
  DirtyContext,
  QueryState,
  useAdminAction,
  useUnsaved,
} from "./shared";
/** 管理表单读取当前生效值与并发保存标识。 */
type SystemConfig = { revision: string | null; current: PlatformConfig };

/** 跨设置页缓存生效配置，重新载入由管理员主动触发。 */
function useSystemConfig() {
  return useQuery({
    queryKey: ["private-admin-config"],
    queryFn: () => api<SystemConfig>("admin/config"),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** 用 NumberField 的提交值更新表单，整数和小数仍由配置 schema 校验。 */
function ConfigNumberField({
  form,
  name,
  label,
  integer,
}: {
  form: UseFormReturn<PlatformConfig>;
  name: Path<PlatformConfig>;
  label: string;
  integer: boolean;
}) {
  const { field, fieldState } = useController({ control: form.control, name });

  return (
    <NumberField
      fullWidth
      className="adm-config-number-field"
      value={typeof field.value === "number" ? field.value : NaN}
      onChange={field.onChange}
      onBlur={field.onBlur}
      isInvalid={fieldState.invalid}
      isWheelDisabled
      validationBehavior="aria"
      step={integer ? 1 : undefined}
      commitBehavior={integer ? "validate" : "snap"}
      /* 保留小额费率的有效位数，避免格式化时按默认三位小数取整。 */
      formatOptions={{ useGrouping: false, maximumSignificantDigits: 17 }}
    >
      <Label>{label}</Label>
      <NumberField.Group>
        <NumberField.DecrementButton />
        <NumberField.Input ref={field.ref} />
        <NumberField.IncrementButton />
      </NumberField.Group>
      {fieldState.error && <FieldError>{fieldState.error.message}</FieldError>}
    </NumberField>
  );
}

/** 按字段类型渲染配置控件，并同步草稿值、修改状态和校验结果。 */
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
  if (type === "integer-field" || type === "decimal-field")
    return (
      <ConfigNumberField
        form={form}
        name={name}
        label={label}
        integer={type === "integer-field"}
      />
    );

  const keys = name.split(".");
  let error: unknown = form.formState.errors;
  for (const k of keys)
    error = (error as Record<string, unknown> | undefined)?.[k];
  const err = (error as { message?: string } | undefined)?.message;
  if (type === "switch")
    return (
      <Switch
        aria-label={label}
        isSelected={!!form.watch(name)}
        onChange={(value) =>
          form.setValue(name, value, {
            shouldDirty: true,
            shouldValidate: true,
          })
        }
      >
        <Switch.Content className="min-h-10 w-full justify-between">
          <Label>{label}</Label>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Content>
      </Switch>
    );

  const props = form.register(name);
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
      type={type === "amount" ? "text" : type}
      /* 收款金额以十进制字符串存储，保留链上精度和浏览器数字键盘。 */
      inputMode={type === "amount" ? "decimal" : undefined}
      {...props}
      value={String(form.watch(name) ?? "")}
      error={err}
      note={note}
      autoComplete={type === "password" ? "new-password" : undefined}
    />
  );
}
/** AI 任务的标识与显示顺序与平台配置结构对应。 */
const aiTasks = [
  { id: "diagnose", label: "简历诊断", Icon: ScanText },
  { id: "polish", label: "内容润色", Icon: Sparkles },
  { id: "translate", label: "语言翻译", Icon: Languages },
] as const;

/** 用平台概览的双色卡片展示一组设置，色块标识分组用途。 */
function ConfigCard({
  id,
  title,
  description,
  Icon,
  tone,
  children,
}: {
  id: string;
  title: string;
  description: string;
  Icon: LucideIcon;
  tone: "violet" | "blue" | "amber";
  children: ReactNode;
}) {
  return (
    <Card
      id={id}
      aria-labelledby={`${id}-heading`}
      className="adm-overview-card scroll-mt-20"
      render={(props) => <section {...props} />}
    >
      <Card.Header className="adm-overview-header">
        <div className="flex min-w-0 items-center gap-3">
          <span className="adm-metric-icon" data-tone={tone}>
            <Icon size={16} aria-hidden="true" />
          </span>
          <div>
            <Card.Title
              id={`${id}-heading`}
              render={(props) => <h2 {...props} />}
            >
              {title}
            </Card.Title>
            <Card.Description>{description}</Card.Description>
          </div>
        </div>
      </Card.Header>
      <Card.Content className="min-w-0 gap-4! p-3! sm:p-4!">
        {children}
      </Card.Content>
    </Card>
  );
}

/** 渲染配置字段，供任务和收款卡片共用同一表单。 */
type RenderConfigField = (
  name: Path<PlatformConfig>,
  label: string,
  type?: string,
  note?: string,
) => ReactNode;

/** 编辑任务和共享额度；切换任务或套用推荐提示词时，草稿由父表单保留。 */
function AiSettingsPanels({ field, applyRecommendedPrompt }: {
  field: RenderConfigField;
  applyRecommendedPrompt: (task: keyof typeof recommendedAiPrompts) => void;
}) {
  const [task, setTask] = useState<(typeof aiTasks)[number]["id"]>("diagnose");

  return (
    <div className="adm-config-grid grid min-w-0 items-start gap-3">
      <ConfigCard
        id="ai-tasks"
        title="任务配置"
        description="分别设置各任务的服务商、模型与提示词"
        Icon={Bot}
        tone="violet"
      >
        <Tabs
          selectedKey={task}
          onSelectionChange={(key) => {
            const selected = aiTasks.find(({ id }) => id === key);
            if (selected) setTask(selected.id);
          }}
          className="adm-ai-tabs"
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label="AI 任务">
              {aiTasks.map(({ id, label, Icon }) => (
                <Tabs.Tab id={id} key={id}>
                  <Icon
                    size={15}
                    className="hidden shrink-0 sm:block"
                    aria-hidden="true"
                  />
                  {label}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
          <Tabs.Panel id={task}>
            <div className="adm-form" key={task}>
              <div className="border-b border-(--adm-line) pb-3">
                {field(`ai.${task}.enabled`, "启用此任务", "switch")}
              </div>
              <div className="adm-config-fields">
                {field(`ai.${task}.name`, "服务商显示名称")}
                {field(`ai.${task}.model`, "模型名称")}
                {field(
                  `ai.${task}.endpoint`,
                  "OpenAI 兼容基础地址",
                  "url",
                  "例如 https://provider.example/v1",
                )}
                {field(
                  `ai.${task}.apiKey`,
                  "API 密钥",
                  "password",
                  "遮罩表示保留；输入新值替换，清空表示删除。",
                )}
              </div>
              <div className="min-w-0">
                {field(`ai.${task}.prompt`, "任务提示词", "textarea", "用于定义任务的专业标准。选区范围、翻译语言和写回格式由编辑器传入。")}
                <Button variant="ghost" size="sm" type="button" onPress={() => applyRecommendedPrompt(task)}>
                  使用推荐提示词
                </Button>
              </div>
              <Accordion className="adm-config-advanced">
                <Accordion.Item>
                  <Accordion.Heading>
                    <Accordion.Trigger>
                      <span className="inline-flex items-center gap-2">
                        <Gauge size={15} aria-hidden="true" />
                        输入输出限制与估算费率
                      </span>
                      <Accordion.Indicator />
                    </Accordion.Trigger>
                  </Accordion.Heading>
                  <Accordion.Panel>
                    <Accordion.Body>
                      <div className="adm-config-fields">
                        {field(
                          `ai.${task}.inputLimit`,
                          "输入字符上限",
                          "integer-field",
                        )}
                        {field(
                          `ai.${task}.outputLimit`,
                          "输出 Token 上限",
                          "integer-field",
                        )}
                        {/* 模板沿用润色服务，独立额度支持完整履历、SVG 和多页设计。 */}
                        {task === "polish" && field(
                          "ai.polish.templateOutputLimit",
                          "模板生成 Token 上限",
                          "integer-field",
                          "完整简历、纸面样式及 SVG 共用此额度，默认 8000。",
                        )}
                        {field(
                          `ai.${task}.inputRate`,
                          "输入每百万 Token 费率",
                          "decimal-field",
                        )}
                        {field(
                          `ai.${task}.outputRate`,
                          "输出每百万 Token 费率",
                          "decimal-field",
                        )}
                      </div>
                    </Accordion.Body>
                  </Accordion.Panel>
                </Accordion.Item>
              </Accordion>
            </div>
          </Tabs.Panel>
        </Tabs>
      </ConfigCard>

      {/* 两类上限共用卡片样式，窄屏按表单操作顺序排列。 */}
      <div className="grid min-w-0 gap-3">
        <ConfigCard
          id="ai-quota"
          title="每日用户次数"
          description="三个任务共享 · 上海时间每日零点重置"
          Icon={Users}
          tone="blue"
        >
          <div className="adm-config-quota-fields">
            {field("quotas.freeAI", "免费用户每日次数", "integer-field")}
            {field("quotas.vipAI", "永久 VIP 每日次数", "integer-field")}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            管理员免个人次数限制，调用仍计入平台预算。调用失败不扣个人次数。
          </p>
        </ConfigCard>
        <ConfigCard
          id="ai-budget"
          title="平台每日预算"
          description="达到任一上限时暂停新任务"
          Icon={Gauge}
          tone="amber"
        >
          <div className="grid min-w-0 gap-3">
            {field("budget.calls", "调用次数上限（含失败）", "integer-field")}
            {field("budget.tokens", "Token 总量上限", "integer-field")}
            {field("budget.cost", "估算费用上限", "decimal-field")}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            费用按配置费率估算，服务商已产生的成本仍计入预算。
          </p>
        </ConfigCard>
      </div>
    </div>
  );
}

/** 主网图标由 Trust Wallet 和 Web3 Icons 提供，以链 ID 对应到本地文件。 */
const paymentChainIcons: Readonly<Partial<Record<string, string>>> = {
  1: "ethereum.png",
  10: "optimism.png",
  56: "bsc.png",
  137: "polygon.png",
  196: "xlayer.svg",
  8453: "base.png",
  42161: "arbitrum.png",
};

/** 收款选择器的图标与文本同排，名称由选项文字提供。 */
function PaymentOptionIcon({ src }: { src: string }) {
  return (
    <img
      src={src}
      alt=""
      width={18}
      height={18}
      className="size-[18px] rounded-full object-contain"
    />
  );
}

/** 历史网络没有专属图标时使用通用标记。 */
function renderPaymentChainIcon(id: string) {
  const icon = paymentChainIcons[id];
  return icon ? (
    <PaymentOptionIcon src={`/chains/${icon}`} />
  ) : (
    <Network size={18} className="text-muted" />
  );
}

/** 快捷预设与手动填写合约的同名代币共用图标。 */
function renderPaymentTokenIcon(id: string) {
  const symbol = id.replace(/^preset-/, "");
  return paymentSymbols.some((value) => symbol === value) ? (
    <PaymentOptionIcon src={`/chains/tokens/${symbol.toLowerCase()}.png`} />
  ) : (
    <Coins size={18} className="text-muted" />
  );
}

/** 用网络和代币选项填充主网参数，支持手动调整已载入配置。 */
function BillingSettingsPanels({
  form,
  field,
  onReadingDecimals,
}: {
  form: UseFormReturn<PlatformConfig>;
  field: RenderConfigField;
  onReadingDecimals: (reading: boolean) => void;
}) {
  const payment = form.watch("payment");
  const [manualContract, setManualContract] = useState(false);
  const chain = paymentChains.find(({ id }) => id === payment.chainId);
  const preset = chain && getPaymentTokenPreset(chain.id);
  const presetId = preset && `preset-${preset.symbol}`;
  const symbol = payment.symbol.toUpperCase();
  // 未填写合约的默认配置优先展示快捷入口，手动选择的币种继续显示自定义字段。
  const needsTokenChoice =
    !!preset &&
    !manualContract &&
    !payment.token &&
    (symbol === "USDC" || symbol === preset.symbol);
  const appliedPreset =
    !!chain &&
    !!preset &&
    symbol === preset.symbol &&
    payment.token.toLowerCase() === preset.token.toLowerCase() &&
    payment.decimals === preset.decimals;
  const lookupToken = payment.token.toLowerCase();
  const canReadDecimals =
    !!chain &&
    !appliedPreset &&
    !!form.formState.dirtyFields.payment?.token &&
    /^0x[\da-f]{40}$/.test(lookupToken);
  const decimalsLookup = useQuery({
    queryKey: ["admin-payment-token-decimals", payment.chainId, lookupToken],
    enabled: canReadDecimals,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const previous = form.getValues("payment.decimals");
      const result = await api<{ decimals: number }>(
        `admin/payment/token-decimals?chainId=${payment.chainId}&token=${lookupToken}`,
        "GET",
        undefined,
        signal,
      );
      return { ...result, previous };
    },
  });
  const readingDecimals = canReadDecimals && decimalsLookup.isFetching;
  useEffect(() => {
    onReadingDecimals(readingDecimals);
    return () => onReadingDecimals(false);
  }, [onReadingDecimals, readingDecimals]);
  useEffect(() => {
    const result = decimalsLookup.data;
    if (!canReadDecimals || readingDecimals || !result) return;
    // 合约、网络或精度已被修改时，丢弃旧请求的结果。
    const current = form.getValues("payment");
    if (
      current.chainId === payment.chainId &&
      current.token.toLowerCase() === lookupToken &&
      current.decimals === result.previous &&
      current.decimals !== result.decimals
    )
      form.setValue("payment.decimals", result.decimals, {
        shouldDirty: true,
        shouldValidate: true,
      });
  }, [
    canReadDecimals,
    readingDecimals,
    decimalsLookup.data,
    form,
    lookupToken,
    payment.chainId,
  ]);
  const chainOptions: [string, string][] = paymentChains.map(({ id, name }) => [
    String(id),
    `${name} · ${id}`,
  ]);
  const tokenOptions: [string, string][] = paymentSymbols.map((value) => [
    value,
    `${value} · 自定义合约`,
  ]);
  // 历史草稿中的旧值仍能查看，只有主动选择受支持的选项才改写它们。
  if (!chain)
    chainOptions.push([
      String(payment.chainId),
      `历史网络 · ${payment.chainId}`,
    ]);
  if (preset && presetId) tokenOptions.unshift([presetId, preset.label]);
  if (needsTokenChoice) tokenOptions.unshift(["unset", "选择收款代币"]);
  if (!paymentSymbols.some((value) => value === symbol))
    tokenOptions.push([symbol || "unset", symbol || "选择收款代币"]);

  /** 将关联字段一次写入表单，避免链 ID、RPC 和合约在切换时各自更新。 */
  function updatePayment(values: Partial<Payment>) {
    form.setValue(
      "payment",
      { ...form.getValues("payment"), ...values },
      { shouldDirty: true, shouldValidate: true },
    );
  }

  /** 切换网络使用新网络的 RPC，并重新配置代币合约；保留金额和收款地址。 */
  function selectChain(value: string) {
    const next = paymentChains.find(({ id }) => String(id) === value);
    if (!next || next.id === payment.chainId) return;
    // 只沿用同币种的预设，避免切链时直接改变收款币种。
    const nextPreset = getPaymentTokenPreset(next.id);
    const nextToken =
      (appliedPreset || needsTokenChoice) && nextPreset?.symbol === symbol
        ? nextPreset
        : undefined;
    setManualContract(
      !nextToken && !appliedPreset && (manualContract || !!payment.token),
    );
    updatePayment({
      chainId: next.id,
      name: next.name,
      rpc: next.rpcUrls.default.http[0],
      token: nextToken?.token ?? "",
      symbol: nextToken?.symbol ?? payment.symbol,
      decimals: nextToken?.decimals ?? payment.decimals,
    });
  }

  /** 快捷选项填入当前链的代币信息，自定义选项清空原合约。 */
  function selectToken(value: string) {
    const rpc = payment.rpc || chain?.rpcUrls.default.http[0] || "";
    if (preset && value === presetId) {
      setManualContract(false);
      updatePayment({
        symbol: preset.symbol,
        token: preset.token,
        decimals: preset.decimals,
        rpc,
      });
    } else if (paymentSymbols.some((symbol) => symbol === value)) {
      setManualContract(true);
      updatePayment({ symbol: value, token: "", rpc });
    }
  }

  return (
    <div className="adm-config-grid grid min-w-0 items-start gap-3">
      <ConfigCard
        id="billing-payment"
        title="稳定币收款"
        description="设置永久 VIP 的付款网络、代币和收款地址"
        Icon={CreditCard}
        tone="violet"
      >
        <div className="border-b border-(--adm-line) pb-3">
          {field("payment.enabled", "启用收款", "switch")}
        </div>
        <div className="adm-config-fields">
          <AdminSelect
            label="收款网络"
            value={String(payment.chainId)}
            options={chainOptions}
            onChange={selectChain}
            showLabel
            renderOptionIcon={renderPaymentChainIcon}
          />
          <AdminSelect
            label="收款代币"
            value={
              appliedPreset && presetId
                ? presetId
                : needsTokenChoice || !symbol
                  ? "unset"
                  : symbol
            }
            options={tokenOptions}
            onChange={selectToken}
            showLabel
            renderOptionIcon={renderPaymentTokenIcon}
          />
        </div>
        {appliedPreset ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-(--adm-tint) px-3 py-2.5 text-xs">
            <span className="font-medium">
              {preset.name} · {preset.decimals} 位精度
            </span>
            <a
              className="adm-text-link"
              href={`${chain.blockExplorers.default.url}/address/${payment.token}`}
              target="_blank"
              rel="noreferrer"
            >
              查看链上合约 <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          </div>
        ) : needsTokenChoice && presetId ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-(--adm-tint) px-3 py-2.5">
            <span className="text-xs text-muted">
              一键填入当前网络的合约、精度和默认 RPC。
            </span>
            <Button
              size="sm"
              variant="outline"
              onPress={() => selectToken(presetId)}
            >
              使用{preset.name}
            </Button>
          </div>
        ) : (
          <div className="adm-config-fields">
            {field(
              "payment.token",
              "稳定币合约地址",
              "text",
              "填写所选网络的 ERC-20 合约，系统会自动读取精度。",
            )}
            {field("payment.decimals", "代币精度", "integer-field")}
            {canReadDecimals && (
              <div className="col-span-full flex flex-wrap items-center gap-2 text-xs text-muted">
                <span role="status">
                  {readingDecimals
                    ? "正在读取链上精度…"
                    : decimalsLookup.isError
                      ? "读取链上精度失败，可以手动填写。"
                      : decimalsLookup.data &&
                        `链上精度为 ${decimalsLookup.data.decimals} 位。`}
                </span>
                {decimalsLookup.isError && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => void decimalsLookup.refetch()}
                  >
                    重新读取
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
        <div className="adm-config-fields">
          {field("payment.recipient", "收款钱包地址")}
          {field(
            "payment.amount",
            "永久 VIP 支付金额",
            "amount",
            "按所选代币计价，Gas 另付。",
          )}
        </div>
        <Accordion className="adm-config-advanced">
          <Accordion.Item>
            <Accordion.Heading>
              <Accordion.Trigger>
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal size={15} aria-hidden="true" />
                  高级网络设置
                </span>
                <Accordion.Indicator />
              </Accordion.Trigger>
            </Accordion.Heading>
            <Accordion.Panel>
              <Accordion.Body>
                <div className="adm-form">
                  {field(
                    "payment.rpc",
                    "RPC 地址",
                    "url",
                    "选链会填入公共 RPC，可替换为自己的 HTTPS 节点。",
                  )}
                  {chain && !payment.rpc && (
                    <Button
                      className="justify-self-start"
                      size="sm"
                      variant="outline"
                      onPress={() =>
                        updatePayment({ rpc: chain.rpcUrls.default.http[0] })
                      }
                    >
                      填入默认 RPC
                    </Button>
                  )}
                  <div className="adm-config-fields">
                    {field("payment.name", "网络显示名称")}
                    {field(
                      "payment.confirmations",
                      "到账确认数",
                      "integer-field",
                    )}
                  </div>
                </div>
              </Accordion.Body>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted">
          <Info size={15} className="mt-px shrink-0" aria-hidden="true" />
          切换网络会重新设置 RPC 和代币合约。已创建的订单继续使用原收款配置。
        </p>
      </ConfigCard>

      {/* 会员、社区和分享各自成卡，窄屏顺序跟随收款表单。 */}
      <div className="grid min-w-0 gap-3">
        <ConfigCard
          id="billing-quota"
          title="云端空间与简历额度"
          description="永久 VIP 解锁全部高级模板"
          Icon={HardDrive}
          tone="blue"
        >
          <div className="adm-config-quota-fields">
            {field("quotas.freeCount", "免费用户简历份数", "integer-field")}
            {field("quotas.vipCount", "VIP 简历份数", "integer-field")}
            {field("quotas.freeMB", "免费用户空间（MB）", "decimal-field")}
            {field("quotas.vipMB", "VIP 空间（MB）", "decimal-field")}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            调整额度后，用户现有内容仍会保留。
          </p>
        </ConfigCard>
        <ConfigCard
          id="billing-credits"
          title="社区模板积分"
          description="首次登录赠送积分，模板按次解锁"
          Icon={Coins}
          tone="amber"
        >
          <div className="adm-config-quota-fields">
            {field("credits.initialGrant", "首次登录赠送积分", "integer-field")}
            {field(
              "credits.maxTemplatePrice",
              "模板最高标价（积分）",
              "integer-field",
            )}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            永久 VIP 解锁模板时，平台按标价补贴作者。
          </p>
        </ConfigCard>
        <ConfigCard
          id="billing-sharing"
          title="分享默认设置"
          description="应用于新建预览链接"
          Icon={FileDown}
          tone="blue"
        >
          {field("sharing.pdf", "默认允许 PDF 下载", "switch")}
        </ConfigCard>
      </div>
    </div>
  );
}

/** 系统配置的两个独立保存分区。 */
type ConfigSection = "ai" | "billing";

/** 页内切换配置分区，使用查询参数保留当前标签及直达链接。 */
export function SystemConfigPage() {
  // 混用 Pages API 时，Next 导航类型允许路由上下文缺省。
  const search = useSearchParams() ?? new URLSearchParams();
  const section: ConfigSection =
    search.get("tab") === "billing" ? "billing" : "ai";
  const { dirty } = useContext(DirtyContext);
  const action = useAdminAction();
  const settings = useSystemConfig();
  const [reloadCount, setReloadCount] = useState(0);

  /** 重新载入成功后才重建表单，失败时保留当前输入。 */
  async function reload() {
    if (
      dirty &&
      !window.confirm("重新载入会放弃本页未保存的输入，确定继续吗？")
    )
      return;
    const { isSuccess } = await settings.refetch();
    if (!isSuccess) return;
    action.clearError();
    setReloadCount((count) => count + 1);
  }

  /** 切换前保护当前表单，保存进行时保持操作对象稳定。 */
  function selectSection(key: React.Key) {
    if (action.busy || key === section || (key !== "ai" && key !== "billing"))
      return;
    if (dirty && !window.confirm("当前标签有未保存的更改，确定放弃并切换吗？"))
      return;
    action.clearError();
    const url = new URL(window.location.href);
    if (key === "billing") url.searchParams.set("tab", key);
    else url.searchParams.delete("tab");
    // 切换分区时刷新生效配置，新表单用最新读取结果初始化。
    void settings.refetch();
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="adm-overview">
      <header className="adm-overview-heading grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:items-end">
        <div>
          <h1 className="text-[25px] leading-tight font-semibold tracking-tight sm:text-[29px]">
            系统配置
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            管理平台 AI 服务、支付与用户权益。
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onPress={reload}
          isPending={settings.isFetching}
          isDisabled={action.busy || !settings.data}
        >
          <RefreshCw size={14} aria-hidden="true" /> 重新载入
        </Button>
      </header>
      <Tabs
        selectedKey={section}
        onSelectionChange={selectSection}
        keyboardActivation="manual"
        className="min-w-0 gap-3"
      >
        <Tabs.ListContainer className="self-start max-w-full">
          <Tabs.List aria-label="系统配置">
            <Tabs.Tab
              id="ai"
              className="gap-2 whitespace-nowrap"
              isDisabled={action.busy && section !== "ai"}
            >
              <Bot size={16} aria-hidden="true" />
              AI 设置
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab
              id="billing"
              className="gap-2 whitespace-nowrap"
              isDisabled={action.busy && section !== "billing"}
            >
              <CreditCard size={16} aria-hidden="true" />
              支付与权益
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id={section} className="min-w-0 p-0!">
          {/* 切换后以生效配置装载新分区，避免将已放弃的输入带到其他表单。 */}
          <ConfigSectionForm
            key={`${section}-${reloadCount}`}
            section={section}
            settings={settings}
            action={action}
          />
        </Tabs.Panel>
      </Tabs>
    </div>
  );
}

/** 管理单个分区的表单，校验通过后保存并立即生效。 */
function ConfigSectionForm({
  section,
  settings,
  action,
}: {
  section: ConfigSection;
  settings: ReturnType<typeof useSystemConfig>;
  action: ReturnType<typeof useAdminAction>;
}) {
  const client = useQueryClient(),
    [baseline, setBaseline] = useState<{
      revision: string | null;
    } | null>(null);
  const [pendingNumberEdit, setPendingNumberEdit] = useState(false);
  const [readingTokenDecimals, setReadingTokenDecimals] = useState(false);
  const isAi = section === "ai";
  const form = useForm<PlatformConfig>({
    resolver: zodResolver(configSchema) as Resolver<PlatformConfig>,
  });
  useEffect(() => {
    if (settings.data && !settings.isFetching && !baseline) {
      setBaseline({ revision: settings.data.revision });
      form.reset(settings.data.current);
    }
  }, [settings.data, settings.isFetching, baseline, form]);
  // 数值在失焦或按 Enter 时提交，编辑期间先开放保存以响应首次点击。
  const isDirty = form.formState.isDirty || pendingNumberEdit;
  useUnsaved(isDirty);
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
  /** 套用推荐只改当前任务的草稿，随后沿用表单保存与版本校验。 */
  function applyRecommendedPrompt(task: keyof typeof recommendedAiPrompts) {
    form.setValue(`ai.${task}.prompt`, recommendedAiPrompts[task], {
      shouldDirty: true,
      shouldValidate: true,
    });
  }

  /** 使用服务端返回的生效值重置本页，避免保存后再读取其他标签页的版本。 */
  async function save(value: PlatformConfig) {
    if (!baseline || readingTokenDecimals || action.busy) return;
    await action.run(async () => {
      const next = await api<SystemConfig>("admin/config", "PATCH", {
        section,
        config: value,
        expectedRevision: baseline.revision,
      });
      setBaseline({ revision: next.revision });
      form.reset(next.current);
      client.setQueryData(["private-admin-config"], next);
    }, "系统配置已保存并生效");
  }
  return (
    <>
      <QueryState
        pending={settings.isPending || (!baseline && settings.isFetching)}
        error={settings.error}
        retry={settings.refetch}
      />
      {baseline && (
        <form
          className="adm-settings adm-overview adm-config-page"
          onInput={(event) => {
            if (
              event.target instanceof HTMLInputElement &&
              event.target.dataset.slot === "number-field-input"
            )
              setPendingNumberEdit(true);
          }}
          onBlur={() => setPendingNumberEdit(false)}
          onSubmit={form.handleSubmit(save)}
        >
          {settings.data?.revision !== baseline.revision && (
            <AdminAlert>
              系统配置已在其他页面更新。当前输入已保留，请重新载入后核对并保存。
            </AdminAlert>
          )}
          {action.error && <AdminAlert>{action.error}</AdminAlert>}
          {isAi ? (
            <AiSettingsPanels field={f} applyRecommendedPrompt={applyRecommendedPrompt} />
          ) : (
            <BillingSettingsPanels
              form={form}
              field={f}
              onReadingDecimals={setReadingTokenDecimals}
            />
          )}
          {Object.keys(form.formState.errors).length > 0 && (
            <AdminAlert>
              部分字段填写不完整或格式无效，请检查标红字段。
            </AdminAlert>
          )}
          <div className="adm-save-bar" data-sticky={isDirty}>
            <div>
              <strong role="status">
                {isDirty ? "更改尚未保存" : "配置已生效"}
              </strong>
              <span>保存后立即生效</span>
            </div>
            <Button
              type="submit"
              isPending={action.busy}
              isDisabled={
                !isDirty ||
                readingTokenDecimals ||
                settings.data?.revision !== baseline.revision
              }
            >
              <Save size={16} />
              保存配置
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
