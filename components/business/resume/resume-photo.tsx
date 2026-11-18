"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Button } from "@heroui/react";
import { Minus, Plus } from "lucide-react";
import {
  clampPhotoPosition,
  clampPhotoScale,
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

export function ResumePhoto({
  src,
  position,
  photoScale = 1,
  photoScaleY,
  onPositionChange,
  onScaleChange,
  onEdit,
}: {
  src: string;
  position?: PhotoPosition | null;
  photoScale?: number;
  photoScaleY?: number | null;
  onPositionChange?: (position: PhotoPosition) => void;
  onScaleChange?: (
    scale: number,
    position: PhotoPosition,
    scaleY: number,
  ) => void;
  onEdit?: () => void;
}) {
  const photo = useRef<HTMLImageElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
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
  const size = {
    width: baseSize.width * scale.x,
    height: baseSize.height * scale.y,
  };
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

  function geometry(): Geometry | null {
    const element = photo.current;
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

  function resizePosition(bounds: Geometry) {
    return clampPhotoPosition({
      x: bounds.left,
      y: bounds.top,
      unit: "px",
    });
  }
  function resize(factor: number) {
    const bounds = geometry();
    if (!bounds) return;
    const limited = Math.max(Math.max(0.25 / scale.x, 0.25 / scale.y), factor);
    const next = { x: scale.x * limited, y: scale.y * limited };
    onScaleChange?.(next.x, resizePosition(bounds), next.y);
  }
  function stretch(
    edge: ResizeEdge,
    dx: number,
    dy: number,
    initial: Scales,
    bounds: Geometry,
  ): Draft {
    const horizontal = edge.includes("e") ? 1 : edge.includes("w") ? -1 : 0;
    const vertical = edge.includes("s") ? 1 : edge.includes("n") ? -1 : 0;
    const next = {
      x: clampPhotoScale(initial.x + (horizontal * dx) / baseSize.width),
      y: clampPhotoScale(initial.y + (vertical * dy) / baseSize.height),
    };
    const anchored = {
      ...bounds,
      left:
        bounds.left +
        (horizontal < 0 ? baseSize.width * (initial.x - next.x) : 0),
      top:
        bounds.top +
        (vertical < 0 ? baseSize.height * (initial.y - next.y) : 0),
    };
    return { size: next, position: resizePosition(anchored) };
  }
  function start(event: PointerEvent<HTMLElement>, kind: "move" | ResizeEdge) {
    if (event.button !== 0) return;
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
  function cancel() {
    drag.current = null;
    setDraft(null);
  }

  return (
    <>
      {/* Reserve the original text wrap; moving the photo must not shift the page. */}
      <span
        className="resume-photo-space"
        aria-hidden="true"
        style={{ width: baseSize.width, height: baseSize.height }}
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
        style={style}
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
          className="resume-photo-controls"
          data-export-ignore
          data-active={draft ? true : undefined}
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
          </span>
          {resizeHandles.map(({ edge, label }) => (
            <button
              key={edge}
              type="button"
              className="resume-photo-resize"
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
        </span>
      )}
    </>
  );
}
