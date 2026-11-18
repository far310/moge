"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@heroui/react";
import { Crop, ImagePlus, Move, RotateCcw, Upload } from "lucide-react";
import { clampPhotoPosition, portraitCrop, portraitSize } from "@/features/resume/rendering/photo";
import { Dialog } from "@/components/ui/overlay/dialog";
import { SettingSlider } from "@/components/ui/forms/setting-slider";
import styles from "./photo-upload.module.css";

const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
const maxSize = 1024 * 1024;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("图片无法读取，请重新选择 PNG、JPG 或 WebP 图片"));
    image.src = src;
  });
}

/** Keep the original file unless the user explicitly enables cropping. */
export function PhotoUploadDialog({
  value,
  onClose,
  onConfirm,
}: {
  value: string;
  onClose: () => void;
  onConfirm: (photo: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(100);
  const [pan, setPan] = useState({ x: 0.5, y: 0.5 });
  const [cropping, setCropping] = useState(false);
  const [busy, setBusy] = useState(Boolean(value));
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    pan: typeof pan;
  } | null>(null);

  useEffect(() => {
    const version = ++request.current;
    if (value) {
      loadImage(value)
        .then((loaded) => {
          if (request.current === version) setImage(loaded);
        })
        .catch((reason: Error) => {
          if (request.current === version) setError(reason.message);
        })
        .finally(() => {
          if (request.current === version) setBusy(false);
        });
    }
    return () => {
      request.current++;
    };
  }, [value]);

  async function selectFile(file?: File) {
    if (!file) return;
    const version = ++request.current;
    setBusy(false);
    if (!allowedTypes.includes(file.type)) {
      setError("请选择 PNG、JPG 或 WebP 图片");
      return;
    }
    if (file.size > maxSize) {
      setError("图片不能超过 1 MB，请压缩后重试");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const source = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("图片读取失败，请重试"));
        reader.readAsDataURL(file);
      });
      const loaded = await loadImage(source);
      if (request.current !== version) return;
      setImage(loaded);
      setZoom(100);
      setPan({ x: 0.5, y: 0.5 });
      setCropping(false);
    } catch (reason) {
      if (request.current === version)
        setError(
          reason instanceof Error ? reason.message : "图片读取失败，请重试",
        );
    } finally {
      if (request.current === version) setBusy(false);
    }
  }

  function confirm() {
    if (!image || busy) return;
    if (!cropping) {
      onConfirm(image.src);
      return;
    }
    try {
      const crop = portraitCrop(
        image.naturalWidth,
        image.naturalHeight,
        zoom / 100,
        pan,
      );
      const canvas = document.createElement("canvas");
      canvas.width = portraitSize.width;
      canvas.height = portraitSize.height;
      const context = canvas.getContext("2d");
      if (!context)
        throw new Error("当前浏览器无法处理图片，请更换浏览器后重试");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(
        image,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      onConfirm(canvas.toDataURL("image/jpeg", 0.94));
    } catch {
      setError("图片处理失败，请重新选择本地图片");
    }
  }

  const crop = image
    ? portraitCrop(image.naturalWidth, image.naturalHeight, zoom / 100, pan)
    : null;
  const displayScale = 160 / portraitSize.width;
  const imageWidth =
    image && crop ? image.naturalWidth * crop.scale * displayScale : 0;
  const imageHeight =
    image && crop ? image.naturalHeight * crop.scale * displayScale : 0;

  return (
    <Dialog
      open
      onClose={onClose}
      title="上传证件照"
      description="保留原图尺寸与比例，也可以自行选择裁剪。"
      className={styles.dialog}
    >
      <div className={styles.content}>
        <p className={styles.spec}>
          建议 295 × 413 px · PNG / JPG / WebP · ≤ 1 MB
        </p>
        <div
          className={styles.dropzone}
          data-drag-over={over || undefined}
          aria-busy={busy}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={(event) => {
            if (
              !(event.relatedTarget instanceof Node) ||
              !event.currentTarget.contains(event.relatedTarget)
            )
              setOver(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            void selectFile(event.dataTransfer.files[0]);
          }}
        >
          {image && !cropping ? (
            <>
              <img
                className={styles.original}
                src={image.src}
                alt="证件照原图预览"
                draggable={false}
              />
              <span className={styles.hint}>
                {image.naturalWidth} × {image.naturalHeight} px · 原图
              </span>
            </>
          ) : image && crop ? (
            <>
              <div
                className={styles.crop}
                role="group"
                tabIndex={0}
                aria-label="证件照裁剪，拖动图片或使用方向键调整"
                onPointerDown={(event) => {
                  if (event.button !== 0 || busy) return;
                  event.preventDefault();
                  event.currentTarget.focus();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = {
                    id: event.pointerId,
                    x: event.clientX,
                    y: event.clientY,
                    pan,
                  };
                }}
                onPointerMove={(event) => {
                  const start = drag.current;
                  if (!start || start.id !== event.pointerId) return;
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const overflowX = imageWidth - bounds.width;
                  const overflowY = imageHeight - bounds.height;
                  setPan(
                    clampPhotoPosition({
                      x:
                        overflowX > 0.5
                          ? start.pan.x - (event.clientX - start.x) / overflowX
                          : start.pan.x,
                      y:
                        overflowY > 0.5
                          ? start.pan.y - (event.clientY - start.y) / overflowY
                          : start.pan.y,
                    }),
                  );
                }}
                onPointerUp={() => {
                  drag.current = null;
                }}
                onPointerCancel={() => {
                  drag.current = null;
                }}
                onLostPointerCapture={() => {
                  drag.current = null;
                }}
                onKeyDown={(event) => {
                  const delta = {
                    ArrowLeft: [0.05, 0],
                    ArrowRight: [-0.05, 0],
                    ArrowUp: [0, 0.05],
                    ArrowDown: [0, -0.05],
                  }[event.key];
                  if (!delta || busy) return;
                  event.preventDefault();
                  setPan(
                    clampPhotoPosition({
                      x: pan.x + delta[0],
                      y: pan.y + delta[1],
                    }),
                  );
                }}
              >
                <img
                  src={image.src}
                  alt="证件照裁剪预览"
                  draggable={false}
                  style={{
                    width: imageWidth,
                    height: imageHeight,
                    left: -crop.x * crop.scale * displayScale,
                    top: -crop.y * crop.scale * displayScale,
                  }}
                />
                <span className={styles.guides} aria-hidden="true" />
              </div>
              <span className={styles.hint}>
                <Move size={13} /> 拖动照片调整裁剪
              </span>
            </>
          ) : (
            <Button
              variant="ghost"
              className={styles.empty}
              isDisabled={busy}
              onPress={() => input.current?.click()}
            >
              <ImagePlus size={30} strokeWidth={1.5} />
              <span>{busy ? "正在读取图片…" : "点击或拖入证件照"}</span>
              <small>照片仅保存在当前浏览器</small>
            </Button>
          )}
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {image && cropping && (
          <SettingSlider
            label="照片缩放"
            value={zoom}
            min={100}
            max={300}
            step={5}
            unit="%"
            disabled={busy}
            onChange={(next) => {
              setZoom(next);
            }}
          />
        )}
        <div className={styles.actions}>
          <Button
            variant="outline"
            size="sm"
            isDisabled={busy}
            onPress={() => input.current?.click()}
          >
            <Upload size={14} />
            {image ? "重新选择" : "选择图片"}
          </Button>
          {image && !cropping && (
            <Button
              size="sm"
              variant="ghost"
              isDisabled={busy}
              onPress={() => setCropping(true)}
            >
              <Crop size={14} />
              裁剪照片
            </Button>
          )}
          {image && cropping && (
            <Button
              size="sm"
              variant="ghost"
              isDisabled={busy}
              onPress={() => {
                setZoom(100);
                setPan({ x: 0.5, y: 0.5 });
              }}
            >
              <RotateCcw size={14} />
              重置裁剪
            </Button>
          )}
          {cropping && (
            <Button
              size="sm"
              variant="ghost"
              onPress={() => {
                setCropping(false);
                setZoom(100);
                setPan({ x: 0.5, y: 0.5 });
              }}
            >
              使用原图
            </Button>
          )}
        </div>
        <p className={styles.note}>
          确认后可在预览中拖动照片，拉动四边或四角自由调整宽高。
        </p>
        <div className={styles.footer}>
          {value && (
            <Button
              size="sm"
              variant="danger-soft"
              onPress={() => onConfirm("")}
            >
              移除证件照
            </Button>
          )}
          <Button size="sm" variant="ghost" onPress={onClose}>
            取消
          </Button>
          <Button size="sm" isDisabled={!image || busy} onPress={confirm}>
            确认使用
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept={allowedTypes.join(",")}
          aria-label="选择证件照文件"
          onChange={(event) => {
            void selectFile(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }}
        />
      </div>
    </Dialog>
  );
}
