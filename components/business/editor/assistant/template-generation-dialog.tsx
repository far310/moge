"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Description, Input, Label, TextArea, TextField } from "@heroui/react";
import { ArrowRight, FileText, Sparkles } from "lucide-react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { useStatus } from "@/features/platform/availability/queries";
import { useSession } from "@/features/account/session/queries";
import { WalletControl } from "@/components/business/account/wallet/wallet";
import type { GeneratedResumeTemplate, TemplateGenerationRequest } from "@/features/templates/config/generation";
import { getTemplateDirections, templateArtDirections, templateDesignStyles, type TemplateArtDirection } from "@/features/templates/config/template-art-catalog";
import { api, ApiError } from "@/lib/http/platform-client";
import { TemplateGenerationPreview } from "./template-generation-preview";
import { TemplateDesignStyleSelect } from "./template-design-style-select";
import { TemplateStyleSpecimen } from "./template-style-specimen";
import "../styles/template-generation.scss";

/** 账号每日共享的 AI 余额，管理员的个人上限与剩余次数为空。 */
type DailyAIQuota = { limit: number | null; remaining: number | null };

/** 生成并预览模板，可保存到工作台草稿，或预览并应用到现有简历的纸面。 */
export function TemplateGenerationDialog({ onClose, onApply, disabled, applying = false, previewForResume }: {
  onClose: () => void;
  onApply: (template: GeneratedResumeTemplate) => void;
  disabled: boolean;
  applying?: boolean;
  previewForResume?: (template: GeneratedResumeTemplate) => GeneratedResumeTemplate;
}) {
  const status = useStatus();
  const session = useSession();
  const user = session.data?.user;
  const client = useQueryClient();
  const quotaKey = ["private-ai-quota", user?.id];
  const quota = useQuery({
    queryKey: quotaKey,
    queryFn: () => api<DailyAIQuota>("ai/quota"),
    enabled: !!user,
    retry: false,
    // 弹窗从任一入口打开或重新聚焦时，读取其他 AI 操作之后的余额。
    refetchInterval: (query) => query.state.data?.remaining === 0 ? 30_000 : false,
  });
  const provider = status.data?.config.ai.polish;
  const [role, setRole] = useState("");
  const [brief, setBrief] = useState("");
  const [language, setLanguage] = useState<TemplateGenerationRequest["language"]>("zh-CN");
  const [layout, setLayout] = useState<TemplateGenerationRequest["layout"]>("auto");
  const [continuation, setContinuation] = useState(false);
  const [designStyle, setDesignStyle] = useState<NonNullable<TemplateGenerationRequest["designStyle"]>>("conservative");
  const [artDirection, setArtDirection] = useState<TemplateArtDirection | "auto">("auto");
  // 随机模式在生成时决定构图，预览区先显示待生成状态。
  const directions = designStyle === "random" ? [] : getTemplateDirections(designStyle);
  const specimenId = designStyle === "random" ? undefined : artDirection === "auto" ? directions[0] : artDirection;
  const specimen = specimenId && templateArtDirections[specimenId];
  const [length, setLength] = useState<NonNullable<TemplateGenerationRequest["length"]>>("auto");
  const [result, setResult] = useState<GeneratedResumeTemplate>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const previewRegion = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const inputLimit = provider?.inputLimit ?? 0;
  const exceedsLimit = role.trim().length + brief.trim().length + 1 > inputLimit;
  const exhausted = quota.data?.remaining === 0;
  const canGenerate = !!user && !!provider?.enabled && !exhausted && !!role.trim() && !exceedsLimit && !pending && !disabled;
  useEffect(() => () => active.current?.abort(), []);

  // 手机提交后将焦点移到结果，让键盘和读屏用户也能接着查看或应用。
  useEffect(() => {
    if (result && window.matchMedia("(max-width: 760px)").matches) {
      previewRegion.current?.focus({ preventScroll: true });
      previewRegion.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [result]);

  /** 保留上次成功的结果，停止、失败或关闭时取消请求并忽略迟到响应。 */
  async function generate() {
    if (!canGenerate || active.current || !provider) return;
    const request = new AbortController();
    active.current = request;
    setError("");
    setPending(true);
    try {
      const response = await api<{ template: GeneratedResumeTemplate }>(
        "ai/generate-template",
        "POST",
        { role, brief, language, layout, designStyle, artDirection: artDirection === "auto" ? undefined : artDirection, length, revision: provider.revision, consent: true },
        request.signal,
      );
      if (!request.signal.aborted) setResult(response.template);
    } catch (cause) {
      if (request.signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 409) void status.refetch();
      setError(cause instanceof Error ? cause.message : "生成失败，请重试。");
    } finally {
      // 成功、失败和并发用尽都重新读取服务端余额，应用预览无需再次调用 AI。
      void client.invalidateQueries({ queryKey: quotaKey });
      if (active.current === request) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <Dialog open wide title="AI 生成模板" onClose={onClose} dismissible={!applying} className="template-generation-dialog">
      <div className="template-generation-workspace">
        <form className="template-generation-form" onSubmit={(event) => {
          event.preventDefault();
          void generate();
        }}>
          <div className="template-generation-fields">
            <TextField value={role} onChange={setRole} isDisabled={pending} isRequired>
              <Label>目标岗位</Label>
              <Input maxLength={100} placeholder="例如：资深产品设计师" autoComplete="off" />
            </TextField>
            <TemplateDesignStyleSelect value={designStyle} disabled={pending} onChange={value => {
              // 具体风格归属于单个分组，切换分组后恢复岗位推荐。
              setDesignStyle(value);
              setArtDirection("auto");
            }} />
            {designStyle !== "random" && specimen && <div>
              <StudioSelect label="具体风格" showLabel value={artDirection} disabled={pending}
                options={[{ id: "auto", label: "按岗位推荐" }, ...directions.map(id => ({ id, label: templateArtDirections[id].label }))]}
                onChange={(value) => setArtDirection(value as typeof artDirection)}
              />
              <p className="mt-1 text-xs text-muted">{artDirection === "auto" ? templateDesignStyles[designStyle].description : specimen.description}</p>
            </div>}
            <div className="grid grid-cols-2 gap-3">
              <StudioSelect label="模板布局" showLabel value={layout} disabled={pending}
                onChange={(value) => {
                  setLayout(value as typeof layout);
                  setContinuation(false);
                }}
                options={[{ id: "auto", label: "自动选择" }, { id: "single", label: "单栏" }, { id: "two", label: "双栏" }, { id: "splitCover", label: "摘要双栏 · 正文通栏" }, { id: "free", label: "自由布局" }]}
              />
              <StudioSelect label="目标篇幅" showLabel value={length} disabled={pending}
                onChange={(value) => setLength(value as typeof length)}
                options={[{ id: "auto", label: "自动分页" }, { id: "one", label: "精简一页" }, { id: "multi", label: "展开多页" }]}
              />
            </div>
            <TextField value={brief} onChange={setBrief} isDisabled={pending}>
              <Label>设计要求（可选）</Label>
              <TextArea rows={2} maxLength={1200} placeholder="例如：使用非对称布局，第二页展开项目案例" />
              <Description>可描述背景图片、装饰图、HTML 内容和章节摆放。</Description>
            </TextField>
            <StudioSelect label="模板语言" showLabel value={language} disabled={pending}
              onChange={(value) => setLanguage(value as typeof language)}
              options={[{ id: "zh-CN", label: "中文" }, { id: "en", label: "英文" }]}
            />
          </div>
          <div className="template-generation-submit">
            {!session.isPending && !user && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs text-muted">登录后可以使用账号的 AI 次数生成模板。</p>
                <WalletControl />
              </div>
            )}
            {user && (
              <p className="text-xs text-muted" role="status">
                {quota.data?.limit === null ? "生成使用平台 AI 预算。"
                  : quota.data ? `今日 AI 剩余 ${quota.data.remaining} / ${quota.data.limit} 次。成功生成扣 1 次，与润色、翻译等共用额度。`
                  : quota.isError ? "暂时无法读取余额，提交时校验账号次数。"
                  : "正在读取账号 AI 次数…"}
              </p>
            )}
            {exhausted && <p className="text-sm text-danger">今日 AI 次数已用完，按北京时间每日重置。</p>}
            <p className="text-xs text-muted" role={status.isError ? "alert" : undefined}>
              {status.isPending ? "正在加载 AI 配置…" : status.isError ? "AI 配置加载失败。"
                : provider?.enabled ? `创作要求将发送给 ${provider.name || "平台配置的 AI 服务"}。`
                  : "模板生成需要启用平台的内容润色服务。"}
            </p>
            {provider?.enabled && exceedsLimit && <p role="alert" className="text-sm text-danger">岗位与设计要求最多 {inputLimit} 字符。</p>}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            {/* 完整模板与原创图形的生成耗时较长，等待期间持续说明当前操作。 */}
            {pending && <p className="text-xs text-muted" role="status">正在生成完整履历、排版和图形，复杂设计可能需要几分钟。</p>}
            <div className="flex flex-wrap gap-2">
              <Button className="template-generation-primary" type="submit" isDisabled={!canGenerate} isPending={pending}>
                {!pending && <Sparkles size={16} aria-hidden="true" />}
                {pending ? "正在生成" : result ? "重新生成" : "生成模板"}
              </Button>
              {pending && <Button type="button" variant="outline" onPress={() => active.current?.abort()}>停止生成</Button>}
              {status.isError && <Button type="button" variant="outline" onPress={() => void status.refetch()}>重新加载</Button>}
            </div>
          </div>
        </form>
        <div ref={previewRegion} className="template-generation-result" role="region" aria-label="模板预览" tabIndex={-1} aria-busy={pending}>
          {result ? (
            <>
              <TemplateGenerationPreview template={previewForResume ? previewForResume(result) : result} />
              <div className="template-generation-apply">
                <p>{previewForResume ? "应用后更新当前简历的纸面版式，保留正文和照片。" : "应用后替换当前草稿的名称、示例正文和纸面样式。"}</p>
                <Button className="template-generation-primary" isPending={applying} isDisabled={disabled || pending} onPress={() => onApply(result)}>
                  {previewForResume ? "应用版式" : "应用到草稿"} <ArrowRight size={16} aria-hidden="true" />
                </Button>
              </div>
            </>
          ) : !specimenId || !specimen ? (
            <div className="template-generation-empty flex items-center justify-center">
              <p role="status">{pending ? "正在生成随机风格模板…" : "生成后预览本次构图"}</p>
            </div>
          ) : (
            <div className="template-generation-empty">
              <div className="template-generation-preview-meta">
                <FileText size={16} aria-hidden="true" />
                <h3>{specimen.label} · 风格示意</h3>
                {layout === "splitCover" && length !== "one" && <Button size="sm" variant="ghost" onPress={() => setContinuation(!continuation)}
                  aria-label={continuation ? "查看首页样张" : "查看续页样张"}>{continuation ? "2 / 2 · 返回首页" : "1 / 2 · 查看续页"}</Button>}
                <span>A4</span>
              </div>
              <div className="template-generation-sample-stage">
                <TemplateStyleSpecimen direction={specimenId} language={language} layout={layout} continuation={continuation && length !== "one"} />
              </div>
              {pending && <p role="status">正在生成你的模板…</p>}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
