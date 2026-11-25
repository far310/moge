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

/** 预览使用真实纸张宽度排版，按容器宽度缩放，长内容在纸面区域内自然滚动。 */
const CssPaperPreview = memo(function CssPaperPreview({ markdown, appearance, fitScale }: {
  markdown: string;
  appearance: Appearance;
  fitScale: number;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const { width } = getPaperSize(appearance.paperSize);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const resize = () => setScale(Math.min(1, element.clientWidth / width));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);

  return (
    <section aria-label="实时纸面预览" className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-border">
      <p className="shrink-0 border-b border-border px-3 py-2 text-sm font-medium text-foreground">实时预览</p>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-default/50 p-3 sm:p-4">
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
          <Tabs defaultSelectedKey="custom" className="min-h-0 min-w-0">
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
                readOnly={!editable || applying}
                maxLength={cssLimit}
                onLimit={() => notice(template ? "模板 CSS 最多 12,000 字符" : "简历 CSS 最多 5,000 字符")}
              />
              <p className="shrink-0 text-xs leading-relaxed text-muted">
                例如 <code className="text-foreground">{"h2 { color: #365179; }"}</code> 会修改所有章节标题的颜色。
              </p>
            </Tabs.Panel>
            <Tabs.Panel id="base" shouldForceMount className={panelClass}>
              <CssSource
                className={sourceClass}
                label="当前纸张基础 CSS"
                value={base}
                onChange={setBase}
                readOnly={!editable || applying}
                maxLength={styles.defaults.length + templateCssLimit}
                onLimit={() => notice("基础样式编辑内容过长")}
              />
              <p className="shrink-0 text-xs leading-relaxed text-muted">
                按注释修改已有值。删除改过的声明可恢复默认值，纸张变量会覆盖对应的工具栏设置。
              </p>
            </Tabs.Panel>
          </Tabs>
          <CssPaperPreview markdown={markdown} appearance={previewAppearance} fitScale={fitScale} />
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
