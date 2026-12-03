"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Appearance } from "@/types/business/resume/model";
import { getPaperSize } from "@/features/resume/rendering/paper";
import { getFittedPaperPages } from "@/features/resume/rendering/paper-layout";
import type { PaperPage } from "@/features/resume/rendering/pagination";
import { ResumePaper } from "../../resume/resume-paper";
import { EditorPaperPages } from "./editor-paper-pages";

/** 封面只取稿件正文和正式纸张外观。 */
type PaperSource = { markdown: string; appearance: Appearance };

/** 平台和社区共用首张分页纸面的 JPEG 捕获。调用方应挂载 captureView，并串行调用 generateCover。 */
export function useTemplateCover() {
  // 只在保存时渲染不带编辑控件的纸面，宽度与工作台缩放及手机视口无关。
  const captureId = useId();
  const captureHost = useRef<HTMLDivElement>(null);
  const [capture, setCapture] = useState<
    PaperSource & { pages?: PaperPage[] }
  >();
  const capturePaper = capture && getPaperSize(capture.appearance.paperSize);
  /** 复用分页预览生成首张纸的 JPEG，返回供保存请求使用的 Base64 图片。 */
  async function generateCover({ markdown, appearance }: PaperSource) {
    const paper = getPaperSize(appearance.paperSize);
    flushSync(() => setCapture({ markdown, appearance }));
    try {
      const source = document.getElementById(captureId);
      if (!source) throw Error("纸面未就绪");
      await Promise.all([
        document.fonts.ready,
        ...Array.from(source.querySelectorAll("img"), (image) =>
          image.decode().catch(() => undefined),
        ),
      ]);
      const [firstPage] = getFittedPaperPages(source, appearance.fontSize, appearance.fit);
      if (!firstPage) throw Error("纸面未就绪");
      flushSync(() => setCapture({ markdown, appearance, pages: [firstPage] }));
      const sheet = captureHost.current?.querySelector<HTMLElement>(
        ".editor-paper-sheet",
      );
      if (!sheet) throw Error("纸面未就绪");
      const { toJpeg } = await import("html-to-image");
      const width = 640;
      const image = await toJpeg(sheet, {
        pixelRatio: 1,
        canvasWidth: width,
        canvasHeight: Math.round((width * paper.heightMm) / paper.widthMm),
        quality: 0.82,
        style: { boxShadow: "none" },
      });
      const prefix = "data:image/jpeg;base64,";
      if (!image.startsWith(prefix)) throw Error("图片编码失败");
      return image.slice(prefix.length);
    } catch {
      throw Error("模板封面生成失败，请重试");
    } finally {
      setCapture(undefined);
    }
  }

  const captureView =
    capture && capturePaper ? (
      <div
        ref={captureHost}
        className="pointer-events-none fixed top-0 right-full"
        style={{ width: capturePaper.width }}
        inert
        aria-hidden="true"
      >
        <ResumePaper
          id={captureId}
          markdown={capture.markdown}
          appearance={capture.appearance}
          compact
        />
        {capture.pages && (
          <EditorPaperPages
            paper={capturePaper}
            pages={capture.pages}
            sourceId={captureId}
            printing={false}
            designHandles={false}
          />
        )}
      </div>
    ) : null;
  return { generateCover, captureView };
}
