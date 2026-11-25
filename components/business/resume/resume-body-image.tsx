import { useState, type CSSProperties } from "react";
import { readImageLayout } from "@/features/resume/markdown/image-layout";
import { imageFrameRotation, imageTransformStyle, isQuarterTurn, quarterTurnFrame } from "@/features/resume/rendering/image-transform";

/** 预览、分享和导出使用同一份正文图片布局，旧行内图片仍可直接显示。 */
export function ResumeBodyImage({ src, alt, title }: { src: string; alt?: string; title?: string }) {
  const layout = readImageLayout(title);
  const [natural, setNatural] = useState<{ width: number; height: number }>();
  const quarterTurn = isQuarterTurn(layout);
  const angle = imageFrameRotation(layout);
  const frame = quarterTurn ? quarterTurnFrame(natural?.width ?? 0, natural?.height ?? 0, layout.width) : null;
  const shownCaption = layout.captionVisible && layout.caption;
  const image = <img src={src} alt={alt || "简历图片"} title={layout.title ?? undefined}
    width={layout.width ?? undefined} data-resume-image-align={layout.alignment ?? undefined}
    style={imageTransformStyle(layout, angle)} onLoad={quarterTurn ? (event) => {
      const { naturalWidth, naturalHeight } = event.currentTarget;
      setNatural({ width: naturalWidth, height: naturalHeight });
    } : undefined}
    ref={quarterTurn ? (node) => {
      // 旋转由文档状态切换时，已缓存的图片不一定再触发 load。
      if (node?.naturalWidth && (!natural || natural.width !== node.naturalWidth || natural.height !== node.naturalHeight)) {
        setNatural({ width: node.naturalWidth, height: node.naturalHeight });
      }
    } : undefined} />;
  if (!frame && !angle && !layout.aboveText && !shownCaption) return image;
  const figure = <span className="resume-captioned-image" role={shownCaption ? "figure" : undefined}
    aria-label={shownCaption || undefined} data-align={layout.alignment ?? "left"}
    style={{ width: frame?.width ?? layout.width ?? undefined,
      "--image-source-ratio": frame?.sourceRatio,
      translate: layout.aboveText ? `${layout.offsetX}px ${layout.offsetY}px` : undefined } as CSSProperties}>
    {/* 外框以同一个中心旋转，图注留在外框下方。 */}
    {frame || angle ? <span className={frame ? "resume-image-quarter-turn" : "resume-image-frame"}
      style={{ rotate: angle ? `${angle}deg` : undefined }}>{image}</span> : image}
    {shownCaption && <span className="resume-image-caption">{shownCaption}</span>}
  </span>;
  // 浮层保持原段落锚点和对齐，后续正文自然占用同一位置。
  return layout.aboveText ? <span className="resume-image-overlay">{figure}</span> : figure;
}
