"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Tabs } from "@heroui/react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { scopeCss } from "@/features/resume/markdown/markdown";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { createPaperBaseCss, type readPaperStyles } from "@/features/resume/rendering/paper-styles";
import type { Appearance } from "@/types/business/resume/model";
import { CssSource } from "./css-source";

/** 简历设置和 CSS 工作台共用的自定义规则长度上限。 */
export const resumeCssLimit = 5_000;
const templateCssLimit = 12_000;

/** 使用各编辑区的渲染作用域，标记当前规则命中的纸张或其中的内容。 */
function findPreviewMatches(paper: HTMLElement, selector: string, base: boolean) {
  const scoped = base ? selector : scopeCss(`${selector}{color:inherit}`, ":scope").split("{", 1)[0];
  if (!scoped) return null;
  try {
    const matches = Array.from(paper.querySelectorAll(scoped));
    if (paper.matches(scoped)) matches.unshift(paper);
    // 只标出有可见区域的纸面元素，跳过样式标签等无布局节点。
    return matches.filter((element) => element.getClientRects().length > 0);
  } catch {
    // 输入中的选择器可能尚未闭合，等它可以查询时再标记纸面。
    return null;
  }
}

/** 用真实纸张尺寸渲染，并在预览内标记当前规则命中的位置。 */
const CssPaperPreview = memo(function CssPaperPreview({ markdown, appearance, fitScale, selector, base }: {
  markdown: string;
  appearance: Appearance;
  fitScale: number;
  selector: string;
  base: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const lastMatch = useRef("");
  const { width } = getPaperSize(appearance.paperSize);
  const [scale, setScale] = useState(0.5);
  const [matchCount, setMatchCount] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const resize = () => setScale(Math.min(1, element.clientWidth / width));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);

  useLayoutEffect(() => {
    const paper = viewport.current?.querySelector<HTMLElement>(".resume-paper");
    const matches = selector && paper ? findPreviewMatches(paper, selector, base) : null;
    setMatchCount(matches?.length ?? null);
    const first = matches?.[0];
    const key = first ? `${base}:${selector}` : "";
    if (first && scroller.current && lastMatch.current !== key) {
      // 切换规则时把首处匹配带入视野，只滚动预览，保留编辑器的光标和滚动位置。
      const pane = scroller.current;
      const target = first.getBoundingClientRect();
      const bounds = pane.getBoundingClientRect();
      if (target.top >= bounds.bottom || target.bottom <= bounds.top) {
        pane.scrollTop += target.top - bounds.top - 16;
      }
    }
    lastMatch.current = key;
    // 高亮只存在于弹窗 DOM，规则修改及纸张重绘时重新关联元素。
    matches?.forEach((element) => element.setAttribute("data-css-preview-match", ""));
    return () => matches?.forEach((element) => element.removeAttribute("data-css-preview-match"));
  }, [appearance, base, fitScale, markdown, scale, selector]);

  return (
    <section aria-label="实时纸面预览" className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border">
      {/* 状态固定在纸面上方，滚动纸张时仍能核对选择器。 */}
      <div role="status" className="flex min-h-9 shrink-0 items-center gap-2 border-b border-border bg-surface px-3 py-1.5 text-xs">
        <span className="shrink-0 font-medium text-foreground">当前选择器</span>
        {selector ? (
          <>
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded bg-accent/10 px-1.5 py-0.5 text-accent" title={selector}>{selector}</code>
            <span className="shrink-0 text-muted">
              {matchCount === null ? "暂无法匹配" : matchCount === 0 ? "纸面无匹配" : `命中 ${matchCount} 处`}
            </span>
          </>
        ) : <span className="text-muted">将光标移到一条 CSS 规则</span>}
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto overscroll-contain bg-default/50 p-3 sm:p-4 [&_[data-css-preview-match]]:[outline:4px_solid_var(--accent)] [&_[data-css-preview-match]]:outline-offset-[-2px]">
        <div ref={viewport}>
          {/* CSS zoom 同时缩放纸面和占位尺寸，纵向滚动与显示长度保持一致。 */}
          <div className="mx-auto" style={{ width, zoom: scale }}>
            <ResumePaper compact markdown={markdown} appearance={appearance} fitScale={fitScale} />
          </div>
        </div>
      </div>
    </section>
  );
});

/** 两种 CSS 共用实时纸面，输入只更新弹窗内部，应用时才将规则提交给工作区。 */
export function CssDesignDialog({ template, editable, markdown, appearance, styles, fitScale, onClose, onApply }: {
  template: boolean;
  editable: boolean;
  markdown: string;
  appearance: Appearance;
  styles: ReturnType<typeof readPaperStyles>;
  fitScale: number;
  onClose: () => void;
  onApply: (styles: Pick<Appearance, "css" | "baseCss">) => Promise<void>;
}) {
  const notice = useNotice();
  const [css, setCss] = useState(appearance.css);
  const [base, setBase] = useState(styles.source);
  const [preview, setPreview] = useState({ css: appearance.css, baseCss: appearance.baseCss });
  const [applying, setApplying] = useState(false);
  // 只有模板专属的基础规则才决定初始页签，纸面的通用规则仍可手动打开。
  const hasBase = template ? styles.hasTemplateBase : Boolean(appearance.baseCss?.trim());
  const [activeTab, setActiveTab] = useState(
    hasBase && (template || !appearance.css.trim()) ? "base" : "custom",
  );
  // 两个源码区分别记录光标规则，切换页签时恢复相应的预览提示。
  const [customSelector, setCustomSelector] = useState("");
  const [baseSelector, setBaseSelector] = useState("");
  // 编辑器先响应输入，纸面只在预览样式或原稿变动时重新排版。
  const previewAppearance = useMemo(() => ({ ...appearance, ...preview }), [appearance, preview]);
  const cssLimit = template ? templateCssLimit : resumeCssLimit;
  const panelClass = "mt-0 flex min-h-0 flex-1 flex-col gap-2 p-0 data-[inert=true]:hidden";
  const sourceClass = "h-auto min-h-0 flex-1";

  useEffect(() => {
    // 合并连续输入。当某个编辑区暂时没有可应用的结果时，保留该区域最后一次有效的预览。
    const timer = window.setTimeout(() => {
      const baseCss = createPaperBaseCss(styles.defaults, base);
      const validCustom = !css.trim() || Boolean(scopeCss(css));
      setPreview((current) => {
        const nextCss = validCustom ? css : current.css;
        const nextBase = baseCss !== null && baseCss.length <= templateCssLimit ? baseCss : current.baseCss;
        if (current.css === nextCss && current.baseCss === nextBase) return current;
        return { css: nextCss, baseCss: nextBase };
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [base, css, styles.defaults]);

  /** 使用编辑区当前值校验并提交，避免快速点击应用时读到较早的预览。 */
  async function apply() {
    if (!editable || applying) return;
    if (css.trim() && !scopeCss(css)) {
      notice("未发现可应用的 CSS 规则，请检查选择器和属性");
      return;
    }
    const baseCss = createPaperBaseCss(styles.defaults, base);
    if (baseCss === null || baseCss.length > templateCssLimit) {
      notice(baseCss === null ? "请检查基础样式的选择器和排版属性" : "基础样式改动最多 12,000 字符");
      return;
    }
    setApplying(true);
    try {
      await onApply({ baseCss, css });
    } finally {
      setApplying(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={template ? "模板 CSS" : "设置 CSS"}
      dismissible={!applying}
      wide
      className="css-design-dialog h-[min(94dvh,62rem)] max-w-[min(96vw,84rem)]"
    >
      <div className="flex h-full min-h-0 flex-col gap-3">
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,0.85fr)] gap-3 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:grid-rows-1">
          <Tabs selectedKey={activeTab} onSelectionChange={(key) => setActiveTab(String(key))} className="min-h-0 min-w-0">
            <Tabs.ListContainer className="shrink-0">
              <Tabs.List aria-label="纸面 CSS 视图">
                <Tabs.Tab id="custom">自定义 CSS<Tabs.Indicator /></Tabs.Tab>
                <Tabs.Tab id="base">基础样式<Tabs.Indicator /></Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>
            {/* 保留两个编辑实例，切换页签时光标和撤销历史不会丢失。 */}
            <Tabs.Panel id="custom" shouldForceMount className={panelClass}>
              <CssSource
                className={sourceClass}
                value={css}
                onChange={setCss}
                onSelectorChange={setCustomSelector}
                readOnly={!editable || applying}
                showAddRule={template}
                maxLength={cssLimit}
                onLimit={() => notice(template ? "模板 CSS 最多 12,000 字符" : "简历 CSS 最多 5,000 字符")}
              />
              <p className="shrink-0 text-xs leading-relaxed text-muted">
                {hasBase && !css.trim()
                  ? "模板随附的 CSS 可在「基础样式」查看和编辑。"
                  : <>例如 <code className="text-foreground">{"h2 { color: #365179; }"}</code> 会修改所有章节标题的颜色。</>}
              </p>
            </Tabs.Panel>
            <Tabs.Panel id="base" shouldForceMount className={panelClass}>
              <CssSource
                className={sourceClass}
                styleKind="base"
                label="当前纸张基础 CSS"
                value={base}
                onChange={setBase}
                onSelectorChange={setBaseSelector}
                readOnly={!editable || applying}
                maxLength={styles.defaults.length + templateCssLimit}
                onLimit={() => notice("基础样式编辑内容过长")}
              />
              <p className="shrink-0 text-xs leading-relaxed text-muted">
                按注释修改已有值。删除改过的声明可恢复默认值，纸张变量会覆盖对应的工具栏设置。
              </p>
            </Tabs.Panel>
          </Tabs>
          <CssPaperPreview
            markdown={markdown}
            appearance={previewAppearance}
            fitScale={fitScale}
            selector={activeTab === "base" ? baseSelector : customSelector}
            base={activeTab === "base"}
          />
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border pt-3">
          <small className="text-muted">{template ? "应用后，记得保存模板草稿。" : "应用后，样式随简历保存。"}</small>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="ghost" isDisabled={applying} onPress={onClose}>取消</Button>
            <Button size="sm" variant="primary" isDisabled={!editable} isPending={applying} onPress={apply}>应用 CSS</Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
