"use client";

import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PaperDecorations, type PaperDecorationActions } from "@/components/business/resume/paper-decorations";
import { ResumePhoto, type ResumePhotoProps } from "@/components/business/resume/resume-photo";
import type { PaperDecoration } from "@/features/resume/rendering/paper-images";
import { stripFreeLayoutEditing } from "@/features/resume/rendering/paper-layout";
import { positionFreeSections, type FreeLayoutAdjustment } from "@/features/resume/rendering/section-position";
import { clonePaperDecorations, createPaperPageBackground } from "@/features/resume/rendering/paper-page-background";
import type { PaperPage } from "@/features/resume/rendering/pagination";
import { bindPagedPaperColumnResizers, bindPagedPaperDesignHandles } from "./paged-paper-design";
import { bindPagedFreeLayout, type FreeLayoutPage } from "./paged-free-layout";

/** 将可编辑证件照定位到当前页，同时保留模板选择器和原稿坐标系。 */
function attachPagedPhoto(source: HTMLElement, sheet: HTMLElement, page: PaperPage, host: HTMLElement) {
  for (const attribute of [...host.attributes]) host.removeAttribute(attribute.name);
  for (const { name, value } of source.attributes) {
    if (["id", "data-testid", "data-free-section-editing"].includes(name)) continue;
    host.setAttribute(name, value);
  }
  host.classList.add("editor-paged-photo-layer");
  host.dataset.pagedPhoto = "";
  host.style.top = `${page.top - page.start}px`;
  host.style.height = `${source.offsetHeight}px`;
  sheet.append(host);
}

/** 按测量结果显示独立纸页；两种布局的编辑操作都写回原纸面。 */
export function EditorPaperPages({ paper, pages, sourceId = "editor-paper", printing, designHandles, onFreeAdjust,
  decorations, decorationActions, photo, accessible = false }: {
  paper: { width: number; widthMm: number; heightMm: number };
  pages: PaperPage[];
  sourceId?: string;
  printing: boolean;
  designHandles: boolean;
  /** 静态分页预览需要向辅助技术开放正文，编辑器副本默认隐藏以避免重复朗读。 */
  accessible?: boolean;
  onFreeAdjust?: (key: string, change: FreeLayoutAdjustment) => void;
  decorations?: PaperDecoration[];
  decorationActions?: PaperDecorationActions;
  photo?: ResumePhotoProps;
}) {
  const container = useRef<HTMLDivElement>(null);
  const hosts = useRef<HTMLElement[]>([]);
  const photoHost = useRef<HTMLElement | null>(null);
  const [photoTarget, setPhotoTarget] = useState<HTMLElement | null>(null);
  const [decorationHosts, setDecorationHosts] = useState<HTMLElement[]>([]);
  const editDecorations = !printing && !!decorationActions && !!decorations?.length;
  const pageHeight = (paper.width * paper.heightMm) / paper.widthMm;
  const freeHandles = !!onFreeAdjust;
  const editPhoto = !printing && !!photo;
  /** 纸页事件保存到最新的简历状态，普通工具栏更新不打断手势。 */
  const adjust = useEffectEvent((key: string, change: FreeLayoutAdjustment) => onFreeAdjust?.(key, change));
  useLayoutEffect(() => {
    const source = document.getElementById(sourceId);
    const stack = container.current;
    if (!source || !stack || pages.length === 0) return;

    // 保留原纸面结构与模板选择器，裁切时保持正文换行和栏宽。
    const prototype = source.cloneNode(true) as HTMLElement;
    prototype.removeAttribute("id");
    prototype.removeAttribute("data-testid");
    // 打印切片使用原稿尺寸，编辑专用内边距只随可操作纸页显示。
    if (!freeHandles && prototype.hasAttribute("data-free-section-editing")) stripFreeLayoutEditing(prototype);
    prototype.querySelectorAll("[data-export-ignore], style").forEach((node) => {
      if (designHandles && node.matches(".resume-design-handle, .resume-column-resizer")) return;
      if (freeHandles && node.matches(".resume-free-section-glass")) return;
      node.remove();
    });
    prototype.querySelectorAll("a").forEach((link) => { link.tabIndex = -1; });
    // 静态切片保留绕排占位；实际交互由证件照所在页的 React 组件处理。
    const copiedPhoto = prototype.querySelector<HTMLElement>(":scope > .resume-photo");
    copiedPhoto?.removeAttribute("data-movable");
    copiedPhoto?.removeAttribute("tabindex");
    // 以原稿中的未旋转边框定位纸页，避免旋转外接框跨页时改变挂载点。
    const photoTop = editPhoto ? source.querySelector<HTMLElement>(":scope > .resume-photo")?.offsetTop ?? -1 : -1;
    const photoPage = photoTop >= 0
      ? pages.findIndex(({ start, end }) => photoTop >= start && photoTop < end)
      : -1;
    let nextPhotoTarget: HTMLElement | null = null;
    const background = getComputedStyle(source).backgroundColor;
    const pageBackground = createPaperPageBackground(source);
    const staticDecorations = editDecorations ? null : clonePaperDecorations(source);
    prototype.querySelector(":scope > [data-paper-decorations]")?.remove();
    if (pageBackground?.repeatBackground) {
      // 正文仍沿原纸面裁切，图片背景由每张纸单独绘制。
      prototype.style.setProperty("background", "none", "important");
      prototype.querySelector(":scope > [data-paper-images]")?.remove();
    }
    const fragment = document.createDocumentFragment();
    const sheets: FreeLayoutPage[] = [];
    const activeElement = document.activeElement;
    const activeDecoration = activeElement instanceof HTMLElement && stack.contains(activeElement)
      && activeElement.closest("[data-paper-decorations]") ? activeElement : null;
    const activePhotoControl = activeElement instanceof HTMLElement && stack.contains(activeElement)
      && activeElement.closest("[data-paged-photo]") ? activeElement : null;
    const nextHosts: HTMLElement[] = [];
    for (const [index, page] of pages.entries()) {
      const { start, end, top } = page;
      const sheet = document.createElement("div");
      sheet.className = "editor-paper-sheet";
      sheet.dataset.page = String(index + 1);
      sheet.style.backgroundColor = background;
      if (pageBackground) {
        // 整页背景覆盖正文边距和尾页留白。
        const fill = pageBackground.layer.cloneNode(true) as HTMLElement;
        fill.className = "editor-paper-background";
        sheet.append(fill);
      }
      const slice = document.createElement("div");
      slice.className = "editor-paper-slice";
      // 每页裁切副本都包含完整原稿，静态预览只开放首个副本以避免重复朗读。
      slice.setAttribute("aria-hidden", accessible && index === 0 ? "false" : "true");
      slice.style.top = String(top) + "px";
      slice.style.height = String(end - start) + "px";
      const content = prototype.cloneNode(true) as HTMLElement;
      content.style.top = String(-start) + "px";
      slice.append(content);
      sheet.append(slice);
      if (index === photoPage && copiedPhoto) {
        content.querySelector(":scope > .resume-photo")?.remove();
        const host = photoHost.current ?? document.createElement("article");
        photoHost.current = host;
        nextPhotoTarget = host;
        attachPagedPhoto(source, sheet, page, host);
      }
      if (editDecorations) {
        // 复用挂载点，翻页测量不会让正在使用的图片手柄卸载。
        const host = hosts.current[index] ?? document.createElement("div");
        host.style.display = "contents";
        nextHosts.push(host);
        sheet.append(host);
      } else if (staticDecorations) {
        sheet.append(staticDecorations.cloneNode(true));
      }
      if (designHandles) {
        bindPagedPaperDesignHandles(source, sheet, content, page);
        bindPagedPaperColumnResizers(source, sheet, content, page);
      }
      sheets.push({ sheet, slice, page });
      fragment.append(sheet);
    }
    // 尺寸或固定状态改变后重绘纸页，键盘仍聚焦在原来的自由布局控件。
    const focused = document.activeElement instanceof HTMLElement && stack.contains(document.activeElement)
      ? document.activeElement.dataset.pagedFreeControl : undefined;
    // 栏宽变化可能重新分页，重绘后恢复对应页的键盘焦点。
    const columnFocus = activeElement instanceof HTMLElement && stack.contains(activeElement)
      ? activeElement.dataset.pagedColumnResize : undefined;
    const columnPage = activeElement?.closest<HTMLElement>(".editor-paper-sheet")?.dataset.page;
    stack.replaceChildren(fragment);
    if (columnFocus !== undefined) {
      const selector = `[data-paged-column-resize="${columnFocus}"]`;
      (stack.querySelector<HTMLElement>(`[data-page="${columnPage}"] > ${selector}`)
        ?? stack.querySelector<HTMLElement>(selector))?.focus({ preventScroll: true });
    }
    setPhotoTarget(nextPhotoTarget);
    if (nextHosts.length !== hosts.current.length) setDecorationHosts(nextHosts);
    hosts.current = nextHosts;
    if (activeDecoration?.isConnected) activeDecoration.focus({ preventScroll: true });
    if (activePhotoControl?.isConnected) activePhotoControl.focus({ preventScroll: true });
    // 切片挂载后按实际打印容器校正坐标，避免继承屏幕编辑栏的偏移。
    if (printing) {
      stack.querySelectorAll<HTMLElement>(".editor-paper-slice > .resume-paper").forEach(positionFreeSections);
    }
    const cleanup = freeHandles ? bindPagedFreeLayout(source, stack, sheets, adjust) : undefined;
    if (focused) {
      stack.querySelector<HTMLElement>(`[data-paged-free-control="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    }
    return cleanup;
  }, [pages, sourceId, printing, designHandles, freeHandles, editDecorations, editPhoto, accessible]);

  return (
    <><div
      ref={container}
      className="editor-paper-pages"
      aria-hidden={!(accessible || designHandles || freeHandles || editDecorations || editPhoto) || undefined}
      style={{
        width: paper.width,
        "--editor-paper-page-height": String(pageHeight) + "px",
        "--resume-print-width": String(paper.widthMm) + "mm",
        "--resume-print-height": String(paper.heightMm) + "mm",
      } as React.CSSProperties}
    />
    {editPhoto && photoTarget && createPortal(<ResumePhoto key={photo.src} {...photo} reserveSpace={false} />, photoTarget)}
    {editDecorations && decorations && decorationHosts.map((host, index) =>
      createPortal(<PaperDecorations images={decorations} paperWidth={paper.width} actions={decorationActions} />, host, index))}
    </>
  );
}
