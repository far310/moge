"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { PaperDecoration } from "@/features/resume/rendering/paper-images";
import { Button, Dropdown, Label } from "@heroui/react";
import { Minus, Pin, PinOff, Plus, RotateCw } from "lucide-react";
import {
  applyImageTransform, defaultImageTransform, imageDragFrame, imageFrameRotation, imageLocalDelta, imagePointerAngle,
  imageRotationCorners, imageTransformActions, imageTransformStyle, isQuarterTurn, readImageRotation, type ImageTransform,
} from "@/features/resume/rendering/image-transform";
import {
  clampPhotoPosition,
  clampPhotoScale,
  initialPhotoScale,
  photoSize,
  type PhotoPosition,
} from "@/features/resume/rendering/photo";

type Geometry = {
  left: number;
  top: number;
  scale: number;
};
type Scales = { x: number; y: number };
type Draft = { position: PhotoPosition; size: Scales };
type ResizeEdge = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
/** 装饰图沿用证件照的手柄，但以纸面百分比保存几何尺寸。 */
type DecorationFrame = {
  value: PaperDecoration;
  paperWidth: number;
  onChange?: (change: Partial<PaperDecoration>) => void;
};

const resizeHandles: { edge: ResizeEdge; label: string }[] = [
  { edge: "n", label: "上边" },
  { edge: "ne", label: "右上角" },
  { edge: "e", label: "右边" },
  { edge: "se", label: "右下角" },
  { edge: "s", label: "下边" },
  { edge: "sw", label: "左下角" },
  { edge: "w", label: "左边" },
  { edge: "nw", label: "左上角" },
];

/** 把图钉工具条对齐图片顶边，贴近纸边时换到有足够空间的一侧。 */
function positionPhotoPinToolbar(controls: HTMLElement, paper: HTMLElement) {
  const frame = controls.getBoundingClientRect();
  const bounds = paper.getBoundingClientRect();
  controls.dataset.toolbarSide = frame.top - bounds.top >= 42
    ? "above" : bounds.bottom - frame.bottom >= 42 ? "below" : "inside";
  controls.dataset.toolbarAlign = frame.right - bounds.left >= 180 ? "end" : "start";
}

/** 证件照和装饰图共用交互；分页可保留正文副本自带的绕排占位。 */
export type ResumePhotoProps = {
  src: string;
  position?: PhotoPosition | null;
  photoScale?: number;
  photoScaleY?: number | null;
  orientation?: ImageTransform;
  onPositionChange?: (position: PhotoPosition) => void;
  onScaleChange?: (
    scale: number,
    position: PhotoPosition,
    scaleY: number,
  ) => void;
  onTransformChange?: (transform: ImageTransform) => void;
  onEdit?: () => void;
  /** 图钉固定几何属性，保持状态时隐藏编辑手柄。 */
  locked?: boolean;
  onLockChange?: (locked: boolean) => void;
  decoration?: DecorationFrame;
  reserveSpace?: boolean;
};

/** 渲染可移动的证件照，拉伸手柄沿可见边缘定位，方向随简历外观保存。 */
export function ResumePhoto({
  src,
  position,
  photoScale = 1,
  photoScaleY,
  orientation = defaultImageTransform,
  onPositionChange,
  onScaleChange,
  onTransformChange,
  onEdit,
  locked = false,
  onLockChange,
  decoration,
  reserveSpace = true,
}: ResumePhotoProps) {
  const photo = useRef<HTMLImageElement>(null);
  const controls = useRef<HTMLSpanElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftOrientation, setDraftOrientation] = useState<ImageTransform | null>(null);
  // 捕获期间就地预览，松手才将角度写入简历外观。
  const rotationDrag = useRef<{
    id: number;
    start: number;
    initial: ImageTransform;
    next?: ImageTransform;
  } | null>(null);
  const [baseSize, setBaseSize] = useState(photoSize);
  const drag = useRef<{
    id: number;
    kind: "move" | ResizeEdge;
    pointerX: number;
    pointerY: number;
    geometry: Geometry;
    size: Scales;
    next: Draft | null;
  } | null>(null);
  const editable = Boolean(onPositionChange || decoration?.onChange);
  const interactive = editable && !locked;
  // 装饰图的可见副本在文字下方，独立的透明命中层用于拖动。
  const decorationHitTarget = Boolean(decoration) && editable;
  const decorationLayer = decoration && (decoration.value.layer ?? "behind");
  const name = decoration ? `装饰图 ${decoration.value.name}` : "证件照";
  const placed = (interactive ? draft?.position : undefined) ?? position;
  const shownOrientation = (interactive ? draftOrientation : null) ?? orientation;
  const quarterTurn = isQuarterTurn(shownOrientation);
  const frameAngle = imageFrameRotation(shownOrientation);
  const orientedBase = quarterTurn ? { width: baseSize.height, height: baseSize.width } : baseSize;
  // 新上传的图已记录宽高比。旧稿图片加载后使用其实际比例。
  const ratio = decoration?.value.ratio ?? baseSize.width / baseSize.height;
  const frameWidth = decoration ? decoration.paperWidth * decoration.value.width / 100 : 0;
  const scale = (interactive ? draft?.size : undefined) ?? (decoration ? {
    x: frameWidth / orientedBase.width,
    y: (decoration.value.height === undefined
      ? frameWidth * (quarterTurn ? ratio : 1 / ratio)
      : decoration.paperWidth * decoration.value.height / 100) / orientedBase.height,
  } : { x: photoScale, y: photoScaleY ?? photoScale });
  const size = {
    width: orientedBase.width * scale.x,
    height: orientedBase.height * scale.y,
  };
  // 默认位置为放大的证件照预留绕排空间。拖动过程中沿用已保存的比例，避免正文跟着抖动。
  const wrapScale = position ? 1 : Math.max(1, Math.min(photoScale, initialPhotoScale));
  const style: CSSProperties = {
    width: size.width,
    height: size.height,
    ...(placed
      ? placed.unit === "px"
        ? { left: placed.x, top: placed.y, right: "auto" }
        : {
            left:
              "calc(" + placed.x * 100 + "% - " + size.width * placed.x + "px)",
            top:
              "calc(" +
              placed.y * 100 +
              "% - " +
              size.height * placed.y +
              "px)",
            right: "auto",
          }
      : {}),
  };
  // 以同一中心旋转照片和手柄框，旧稿的侧转尺寸保持兼容。
  const offset = (size.width - size.height) / 2;
  const imageStyle: CSSProperties = {
    ...style,
    ...imageTransformStyle(shownOrientation),
    ...(quarterTurn ? {
      width: size.height,
      height: size.width,
      translate: `${placed ? offset : -offset}px ${-offset}px`,
    } : {}),
  };

  // 在提交布局后测量工具条的可用空间，固定前后沿用同一个锚点。
  useLayoutEffect(() => {
    const frame = controls.current;
    // 分页的照片坐标来自连续稿，工具条仍按可见纸页判断边缘空间。
    const paper = frame?.closest<HTMLElement>(".editor-paper-sheet") ?? frame?.closest<HTMLElement>(".resume-paper");
    if (onLockChange && frame && paper) positionPhotoPinToolbar(frame, paper);
  });

  /** 旋转和装饰不参与拖动坐标计算，优先测量与手柄一致的可见框。 */
  function geometry(): Geometry | null {
    const element = controls.current ?? photo.current;
    const paper = element?.closest<HTMLElement>(decoration ? "[data-paper-decorations]" : ".resume-paper");
    if (!element || !paper || !paper.offsetWidth) return null;
    const bounds = paper.getBoundingClientRect();
    const image = element.getBoundingClientRect();
    const scale = bounds.width / paper.offsetWidth;
    return {
      left: (image.left - bounds.left) / scale,
      top: (image.top - bounds.top) / scale,
      scale,
    };
  }

  /** 将外框位置转换为可持久化的纸面像素。 */
  function resizePosition(bounds: Geometry) {
    return clampPhotoPosition({
      x: bounds.left,
      y: bounds.top,
      unit: "px",
    });
  }
  /** 装饰图保留相对位置；证件照仍使用原来的像素坐标和回调。 */
  function commit(next: Draft, resized: boolean) {
    if (locked) return;
    if (decoration) {
      const layer = photo.current?.closest<HTMLElement>("[data-paper-decorations]");
      if (!layer) return;
      const width = next.size.x * orientedBase.width;
      const height = next.size.y * orientedBase.height;
      const paperWidth = decoration.paperWidth;
      const position = clampPhotoPosition({
        x: next.position.x / Math.max(1, paperWidth - width),
        y: next.position.y / Math.max(1, layer.offsetHeight - height),
      });
      decoration.onChange?.({
        x: position.x * 100,
        y: position.y * 100,
        ...(resized && {
          width: Math.min(100, Math.max(5, width / paperWidth * 100)),
          height: Math.min(500, Math.max(2, height / paperWidth * 100)),
        }),
      });
    } else if (resized) {
      onScaleChange?.(next.size.x, next.position, next.size.y);
    } else {
      onPositionChange?.(next.position);
    }
  }

  /** 装饰图的宽高按纸宽限制，证件照保留其缩放下限。 */
  function constrainScale(next: Scales): Scales {
    if (!decoration) return { x: clampPhotoScale(next.x), y: clampPhotoScale(next.y) };
    const { paperWidth } = decoration;
    return {
      x: Math.min(paperWidth, Math.max(paperWidth * 0.05, next.x * orientedBase.width)) / orientedBase.width,
      y: Math.min(paperWidth * 5, Math.max(paperWidth * 0.02, next.y * orientedBase.height)) / orientedBase.height,
    };
  }

  /** 以现有比例缩放图片。 */
  function resize(factor: number) {
    const bounds = geometry();
    if (!bounds) return;
    const limited = decoration ? factor : Math.max(Math.max(0.25 / scale.x, 0.25 / scale.y), factor);
    const next = constrainScale({ x: scale.x * limited, y: scale.y * limited });
    commit({ size: next, position: resizePosition(bounds) }, true);
  }
  /** 把移动量换算到旋转框中，保持手柄对面的边或角不动。 */
  function stretch(
    edge: ResizeEdge,
    dx: number,
    dy: number,
    initial: Scales,
    bounds: Geometry,
  ): Draft {
    const horizontal = edge.includes("e") ? 1 : edge.includes("w") ? -1 : 0;
    const vertical = edge.includes("s") ? 1 : edge.includes("n") ? -1 : 0;
    const delta = imageLocalDelta(dx, dy, frameAngle);
    const next = constrainScale({
      x: initial.x + (horizontal * delta.x) / orientedBase.width,
      y: initial.y + (vertical * delta.y) / orientedBase.height,
    });
    const growthX = orientedBase.width * (next.x - initial.x) / 2;
    const growthY = orientedBase.height * (next.y - initial.y) / 2;
    const centerDelta = imageLocalDelta(horizontal * growthX, vertical * growthY, -frameAngle);
    const anchored = {
      ...bounds,
      left: bounds.left + centerDelta.x - growthX,
      top: bounds.top + centerDelta.y - growthY,
    };
    return { size: next, position: resizePosition(anchored) };
  }
  /** 捕获移动或拉伸手势，以纸面缩放倍数换算指针位置。 */
  function start(event: PointerEvent<HTMLElement>, kind: "move" | ResizeEdge) {
    if (!event.isPrimary || event.button !== 0 || rotationDrag.current) return;
    const bounds = geometry();
    if (!bounds) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      kind,
      pointerX: event.clientX,
      pointerY: event.clientY,
      geometry: bounds,
      size: { ...scale },
      next: null,
    };
  }
  /** 实时预览证件照的移动或尺寸变化。 */
  function move(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    event.preventDefault();
    const bounds = start.geometry;
    const dx = (event.clientX - start.pointerX) / bounds.scale;
    const dy = (event.clientY - start.pointerY) / bounds.scale;
    if (start.kind !== "move") {
      start.next = stretch(start.kind, dx, dy, start.size, bounds);
    } else {
      start.next = {
        size: start.size,
        position: clampPhotoPosition({
          x: bounds.left + dx,
          y: bounds.top + dy,
          unit: "px",
        }),
      };
    }
    setDraft(start.next);
  }
  /** 松手保存位置和尺寸。 */
  function finish(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    drag.current = null;
    if (start.next) commit(start.next, start.kind !== "move");
    setDraft(null);
  }
  /** 中断移动或拉伸时舍弃预览位置。 */
  function cancel() {
    drag.current = null;
    setDraft(null);
  }

  /** 记录指针绕证件照中心的起始角，允许触屏和鼠标精细旋转。 */
  function startRotation(event: PointerEvent<HTMLButtonElement>) {
    if (!controls.current || drag.current || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    rotationDrag.current = {
      id: event.pointerId,
      start: imagePointerAngle(event, controls.current.getBoundingClientRect()),
      initial: orientation,
    };
  }

  /** 旋转经过直角时沿用开始拖动时的尺寸框。 */
  function moveRotation(event: PointerEvent<HTMLButtonElement>) {
    const active = rotationDrag.current;
    if (!active || active.id !== event.pointerId || !controls.current) return;
    const angle = imagePointerAngle(event, controls.current.getBoundingClientRect()) - active.start;
    const rotation = readImageRotation(active.initial.rotation + angle);
    active.next = rotation === active.initial.rotation
      ? undefined : { ...active.initial, rotation, frameAngle: imageDragFrame(active.initial) };
    setDraftOrientation(active.next ?? null);
  }

  /** 只提交有效的自由角度，捕获被中断时还原。 */
  function finishRotation(event: PointerEvent<HTMLButtonElement>, commit = false) {
    const active = rotationDrag.current;
    if (!active || active.id !== event.pointerId) return;
    rotationDrag.current = null;
    if (commit && !locked && active.next) onTransformChange?.(active.next);
    setDraftOrientation(null);
  }

  return (
    <>
      {/* 自由定位的照片沿用原版式的绕排区。 */}
      {!decoration && reserveSpace && <span
        className="resume-photo-space"
        aria-hidden="true"
        style={{ width: baseSize.width * wrapScale, height: baseSize.height * wrapScale }}
      />}
      {decorationHitTarget && (
        <img className="resume-decoration-photo" src={src} alt="" aria-hidden="true"
          data-decoration-layer={decorationLayer}
          draggable={false} style={imageStyle} />
      )}
      <img
        ref={photo}
        className={decoration ? "resume-decoration-photo" : "resume-photo"}
        data-decoration-id={decoration?.value.id}
        data-decoration-layer={decorationLayer}
        data-image-hit-target={decorationHitTarget || undefined}
        data-export-ignore={decorationHitTarget || undefined}
        src={src}
        alt={decoration && !interactive ? "" : name}
        draggable={false}
        tabIndex={interactive ? 0 : undefined}
        data-movable={interactive || undefined}
        data-dragging={draft ? true : undefined}
        title={
          interactive
            ? `拖动调整位置 · 四边与四角自由拉伸 · 双击更换${decoration ? "图片" : "照片"}`
            : undefined
        }
        aria-label={
          interactive ? `${name}，拖动调整位置，方向键微调` : undefined
        }
        style={imageStyle}
        onLoad={(event) => {
          if (decoration?.value.ratio) return;
          const image = event.currentTarget;
          const scale = Math.min(
            photoSize.width / image.naturalWidth,
            photoSize.height / image.naturalHeight,
          );
          setBaseSize({
            width: image.naturalWidth * scale,
            height: image.naturalHeight * scale,
          });
        }}
        onDoubleClick={interactive ? onEdit : undefined}
        onPointerDown={
          interactive ? (event) => start(event, "move") : undefined
        }
        onPointerMove={interactive ? move : undefined}
        onPointerUp={interactive ? finish : undefined}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={
          interactive
            ? (event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onEdit?.();
                  return;
                }
                const delta = {
                  ArrowLeft: [-1, 0],
                  ArrowRight: [1, 0],
                  ArrowUp: [0, -1],
                  ArrowDown: [0, 1],
                }[event.key];
                if (!delta) return;
                const bounds = geometry();
                if (!bounds) return;
                event.preventDefault();
                event.stopPropagation();
                const step = event.shiftKey ? 10 : 1;
                commit({ size: scale, position: clampPhotoPosition({
                    x: bounds.left + delta[0] * step,
                    y: bounds.top + delta[1] * step,
                    unit: "px",
                  }) }, false);
              }
            : undefined
        }
      />
      {(onLockChange || (interactive && (onScaleChange || decoration))) && (
        <span
          ref={controls}
          className="resume-photo-controls"
          data-export-ignore
          data-active={interactive && (draft || draftOrientation) ? true : undefined}
          data-locked={locked || undefined}
          data-has-pin={onLockChange ? "" : undefined}
          style={style}
        >
          <span className="resume-photo-toolbar">
            {interactive && (onScaleChange || decoration) && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  isIconOnly
                  aria-label={`缩小${name}`}
                  isDisabled={decoration ? decoration.value.width <= 5 : Math.min(scale.x, scale.y) <= 0.25}
                  onPress={() => resize((scale.x - 0.1) / scale.x)}
                >
                  <Minus size={13} />
                </Button>
                <span aria-label="照片尺寸，单位像素">
                  {Math.round(size.width)} × {Math.round(size.height)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  isIconOnly
                  aria-label={`放大${name}`}
                  onPress={() => resize((scale.x + 0.1) / scale.x)}
                >
                  <Plus size={13} />
                </Button>
                {onTransformChange && (
                  <Dropdown>
                    <Button size="sm" variant="ghost" isIconOnly aria-label={`旋转与翻转${name}`}>
                      <RotateCw size={13} />
                    </Button>
                    <Dropdown.Popover className="studio-popover">
                      <Dropdown.Menu aria-label={`${name}方向`}
                        onAction={(action) => onTransformChange(applyImageTransform(orientation, String(action)))}>
                        {imageTransformActions.map(({ id, label }) => (
                          <Dropdown.Item key={id} id={id} textValue={label}><Label>{label}</Label></Dropdown.Item>
                        ))}
                      </Dropdown.Menu>
                    </Dropdown.Popover>
                  </Dropdown>
                )}
              </>
            )}
            {onLockChange && (
              <Button type="button" size="sm" variant="ghost" isIconOnly
                className="resume-photo-pin" data-image-pin=""
                aria-label={`${locked ? "解锁" : "固定"}${name}`}
                aria-pressed={locked}
                onPress={() => onLockChange(!locked)}
              >
                {locked ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />}
              </Button>
            )}
          </span>
          {interactive && (onScaleChange || decoration) && (
              <span className="resume-photo-handle-frame" style={{ rotate: frameAngle ? `${frameAngle}deg` : undefined }}>
              {resizeHandles.map(({ edge, label }) => (
                <button
                  key={edge}
                  type="button"
                  className="paper-resize-handle resume-photo-resize"
                  data-edge={edge}
                  aria-label={`从${label}拉伸${name}`}
                  title={"拖动" + label + "自由调整宽高"}
                  onPointerDown={(event) => start(event, edge)}
                  onPointerMove={move}
                  onPointerUp={finish}
                  onPointerCancel={cancel}
                  onLostPointerCapture={cancel}
                  onKeyDown={(event) => {
                    const delta = {
                      ArrowUp: [0, -1],
                      ArrowRight: [1, 0],
                      ArrowDown: [0, 1],
                      ArrowLeft: [-1, 0],
                    }[event.key];
                    if (!delta) return;
                    const bounds = geometry();
                    if (!bounds) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const step = event.shiftKey ? 10 : 1;
                    const next = stretch(
                      edge,
                      delta[0] * step,
                      delta[1] * step,
                      scale,
                      bounds,
                    );
                    commit(next, true);
                  }}
                />
              ))}
                {/* 两个对角的旋转柄共用手势，保留四角原有的缩放柄。 */}
                {onTransformChange && imageRotationCorners.map(({ corner, label }) => (
                  <button
                    key={corner}
                    type="button"
                    className="paper-image-rotate-handle"
                    data-rotate-corner={corner}
                    aria-label={`从${label}自由旋转${name}`}
                    title={`拖动旋转${name} · 方向键微调`}
                    onPointerDown={startRotation}
                    onPointerMove={moveRotation}
                    onPointerUp={(event) => finishRotation(event, true)}
                    onPointerCancel={finishRotation}
                    onLostPointerCapture={finishRotation}
                    onKeyDown={(event) => {
                      const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
                      if (!direction) return;
                      event.preventDefault();
                      event.stopPropagation();
                      onTransformChange({
                        ...orientation,
                        rotation: readImageRotation(orientation.rotation + direction * (event.shiftKey ? 10 : 1)),
                        frameAngle: imageDragFrame(orientation),
                      });
                    }}
                  />
                ))}
              </span>
          )}
        </span>
      )}
    </>
  );
}
