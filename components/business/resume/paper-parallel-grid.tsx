"use client";

import { createContext, useEffectEvent, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { parallelGridStyle, type ParallelLayout } from "@/features/resume/markdown/parallel-layout";
import { attachParallelResizers, type ParallelResizeChange } from "./parallel-column-resizers";
import type { PaperSourceAttributes } from "./paper-source-range";

/** 纸面报告命中的完整围栏及其原稿偏移，供编辑器校验后保存。 */
export type PaperParallelResize = ParallelResizeChange & { start: number; fence: string; body: string };

/** 仅可写编辑器提供保存回调，普通纸面与 PDF 共用只读网格。 */
export const PaperParallelResizeContext = createContext<((change: PaperParallelResize) => void) | undefined>(undefined);

/** 在纸面挂载与正文共用的列间手柄，整组使用同一个原稿范围。 */
export function PaperParallelGrid({ layout, start, onResize, children, sourceRange }: {
  layout: ParallelLayout;
  start?: number;
  onResize?: (change: ParallelResizeChange) => void;
  children: ReactNode;
  sourceRange?: PaperSourceAttributes;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const resizers = useRef<ReturnType<typeof attachParallelResizers>>(null);
  const editable = !!onResize;
  const settings = useEffectEvent(() => ({ editable, itemCount: layout.items.length, widths: layout.widths }));
  const commit = useEffectEvent((change: ParallelResizeChange) => onResize?.(change));

  useLayoutEffect(() => {
    if (!editable || !grid.current || !toolbar.current) return;
    const controls = attachParallelResizers(grid.current, toolbar.current, () => settings(), (change) => commit(change));
    resizers.current = controls;
    return () => {
      controls.destroy();
      resizers.current = null;
    };
  }, [editable]);

  useLayoutEffect(() => { resizers.current?.refresh(); });

  return (
    <div className="resume-parallel-container" data-parallel-start={editable ? start : undefined} {...sourceRange}>
      <div ref={grid} className="resume-parallel-layout" data-parallel="" data-parallel-columns={layout.columns ?? undefined}
        style={parallelGridStyle(layout) as CSSProperties}>
        {children}
      </div>
      {editable && <div ref={toolbar} />}
    </div>
  );
}
