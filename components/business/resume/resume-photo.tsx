"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Button, Dropdown, Label } from "@heroui/react";
import { Minus, Plus, RotateCw } from "lucide-react";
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
}: {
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
}) {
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
  const interactive = Boolean(onPositionChange);
  const placed = draft?.position ?? position;
  const scale = draft?.size ?? { x: photoScale, y: photoScaleY ?? photoScale };
  const shownOrientation = draftOrientation ?? orientation;
  const quarterTurn = isQuarterTurn(shownOrientation);
  const frameAngle = imageFrameRotation(shownOrientation);
  const orientedBase = quarterTurn ? { width: baseSize.height, height: baseSize.width } : baseSize;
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

  /** 旋转和装饰不参与拖动坐标计算，优先测量与手柄一致的可见框。 */
  function geometry(): Geometry | null {
    const element = controls.current ?? photo.current;
    const paper = element?.closest<HTMLElement>(".resume-paper");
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
  /** 以现有比例缩放证件照，沿用尺寸下限。 */
  function resize(factor: number) {
    const bounds = geometry();
    if (!bounds) return;
    const limited = Math.max(Math.max(0.25 / scale.x, 0.25 / scale.y), factor);
    const next = { x: scale.x * limited, y: scale.y * limited };
    onScaleChange?.(next.x, resizePosition(bounds), next.y);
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
    const next = {
      x: clampPhotoScale(initial.x + (horizontal * delta.x) / orientedBase.width),
      y: clampPhotoScale(initial.y + (vertical * delta.y) / orientedBase.height),
    };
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
    if (start.next) {
      if (start.kind !== "move")
        onScaleChange?.(
          start.next.size.x,
          start.next.position,
          start.next.size.y,
        );
      else onPositionChange?.(start.next.position);
    }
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
    if (commit && active.next) onTransformChange?.(active.next);
    setDraftOrientation(null);
  }

  return (
    <>
      {/* 自由定位的照片沿用原版式的绕排区。 */}
      <span
        className="resume-photo-space"
        aria-hidden="true"
        style={{ width: baseSize.width * wrapScale, height: baseSize.height * wrapScale }}
      />
      <img
        ref={photo}
        className="resume-photo"
        src={src}
        alt="证件照"
        draggable={false}
        tabIndex={interactive ? 0 : undefined}
        data-movable={interactive || undefined}
        data-dragging={draft ? true : undefined}
        title={
          interactive
            ? "拖动调整位置 · 四边与四角自由拉伸 · 双击更换照片"
            : undefined
        }
        aria-label={
          interactive ? "证件照，拖动调整位置，方向键微调" : undefined
        }
        style={imageStyle}
        onLoad={(event) => {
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
        onDoubleClick={onEdit}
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
                onPositionChange?.(
                  clampPhotoPosition({
                    x: bounds.left + delta[0] * step,
                    y: bounds.top + delta[1] * step,
                    unit: "px",
                  }),
                );
              }
            : undefined
        }
      />
      {interactive && onScaleChange && (
        <span
          ref={controls}
          className="resume-photo-controls"
          data-export-ignore
          data-active={draft || draftOrientation ? true : undefined}
          style={style}
        >
          <span className="resume-photo-toolbar">
            <Button
              size="sm"
              variant="ghost"
              isIconOnly
              aria-label="缩小证件照"
              isDisabled={Math.min(scale.x, scale.y) <= 0.25}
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
              aria-label="放大证件照"
              onPress={() => resize((scale.x + 0.1) / scale.x)}
            >
              <Plus size={13} />
            </Button>
            {onTransformChange && (
              <Dropdown>
                <Button size="sm" variant="ghost" isIconOnly aria-label="旋转与翻转证件照">
                  <RotateCw size={13} />
                </Button>
                <Dropdown.Popover className="studio-popover">
                  <Dropdown.Menu aria-label="证件照方向"
                    onAction={(action) => onTransformChange(applyImageTransform(orientation, String(action)))}>
                    {imageTransformActions.map(({ id, label }) => (
                      <Dropdown.Item key={id} id={id} textValue={label}><Label>{label}</Label></Dropdown.Item>
                    ))}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
            )}
          </span>
          <span className="resume-photo-handle-frame" style={{ rotate: frameAngle ? `${frameAngle}deg` : undefined }}>
          {resizeHandles.map(({ edge, label }) => (
            <button
              key={edge}
              type="button"
              className="paper-resize-handle resume-photo-resize"
              data-edge={edge}
              aria-label={"从" + label + "拉伸证件照"}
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
                onScaleChange?.(next.size.x, next.position, next.size.y);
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
                aria-label={`从${label}自由旋转证件照`}
                title="拖动旋转证件照 · 方向键微调"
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
        </span>
      )}
    </>
  );
}
