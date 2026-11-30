"use client";

import { Button } from "@heroui/react";
import { ImagePlus, Trash2, Upload } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import uploadStyles from "@/components/business/resume/photo-upload.module.css";
import { SettingSlider } from "@/components/ui/forms/setting-slider";
import {
  defaultPaperBackgroundStyle,
  getPaperBackgroundStyle,
  paperDecorationLimit,
  paperImageUrl,
  type PaperBackgroundStyle,
  type PaperDecoration,
} from "@/features/resume/rendering/paper-images";
import { readInlineImage } from "@/features/resume/rendering/read-inline-image";
import { resumeImageMimeTypes } from "@/features/resume/markdown/image";

/** 纸面图片可在浏览器压缩，超限原文件在解码前拒绝。 */
const paperImageFileLimitMiB = 2;
const paperImageFormats = "PNG、JPG、WebP、GIF、AVIF、BMP、ICO";

/** 已通过解码的位图，宽高比供纸面调整时使用。 */
type UploadedPaperImage = { src: string; name: string; ratio: number };

/** 读取本次选择的图片。空间不足时保留可加入的图片，单张失败不影响其余图片。 */
function ImageUpload({
  label,
  compactLabel,
  actions,
  capacity = 1,
  multiple = false,
  dropPreview,
  onBusyChange,
  onUpload,
}: {
  label: string;
  /** 窄面板使用短标题，文件输入和按钮仍保留完整名称。 */
  compactLabel?: string;
  /** 与上传按钮同行的控件，格式说明和处理结果各占一行。 */
  actions?: ReactNode;
  capacity?: number;
  multiple?: boolean;
  dropPreview?: ReactNode;
  onBusyChange?: (busy: boolean) => void;
  onUpload: (images: UploadedPaperImage[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const latestUpload = useRef(onUpload);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [message, setMessage] = useState("");
  useLayoutEffect(() => {
    latestUpload.current = onUpload;
  }, [onUpload]);
  useEffect(
    () => () => {
      if (!active.current) return;
      active.current.abort();
      onBusyChange?.(false);
    },
    [onBusyChange],
  );

  /** 压缩并解码位图，浮层关闭后丢弃尚未提交的结果。 */
  async function read(files: File[]) {
    if (!files.length || active.current || capacity < 1) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setBusy(true);
    onBusyChange?.(true);
    setMessage("");
    const images: UploadedPaperImage[] = [];
    const errors = new Set<string>();
    try {
      for (const file of files.slice(0, capacity)) {
        if (signal.aborted) return;
        if (!resumeImageMimeTypes.includes(file.type.toLowerCase())) {
          errors.add(`不支持该文件类型，请选择 ${paperImageFormats}。`);
          continue;
        }
        if (file.size > paperImageFileLimitMiB * 1024 * 1024) {
          errors.add(`单张图片不能超过 ${paperImageFileLimitMiB} MB。`);
          continue;
        }
        try {
          const src = await readInlineImage(file, undefined, signal);
          const image = new Image();
          image.src = src;
          await image.decode();
          images.push({
            src,
            name: file.name.slice(0, 120),
            ratio: image.naturalWidth / image.naturalHeight,
          });
        } catch {
          errors.add("部分图片无法读取或压缩，请检查图片后重试。");
        }
      }
      if (signal.aborted) return;
      if (images.length) latestUpload.current(images);
      if (files.length > capacity) {
        errors.add(
          multiple
            ? `最多可保存 ${paperDecorationLimit} 张装饰图。`
            : "一次只能选择一张图片。",
        );
      }
      setMessage([...errors].join(" "));
    } finally {
      active.current = null;
      if (!signal.aborted) {
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  }

  return (
    <div className="grid gap-2">
      <input
        ref={input}
        hidden
        type="file"
        accept={resumeImageMimeTypes.join(",")}
        multiple={multiple}
        aria-label={label}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void read(files);
        }}
      />
      <p
        className={
          dropPreview !== undefined
            ? uploadStyles.spec
            : "m-0 text-xs text-muted"
        }
      >
        {paperImageFormats} · 单张不超过 {paperImageFileLimitMiB} MB
        {multiple && ` · 最多 ${paperDecorationLimit} 张`}
      </p>
      {dropPreview !== undefined && (
        <div
          className={uploadStyles.dropzone}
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
            void read(Array.from(event.dataTransfer.files));
          }}
        >
          {dropPreview || (
            <Button
              variant="ghost"
              className={uploadStyles.empty}
              isDisabled={busy || capacity < 1}
              onPress={() => input.current?.click()}
            >
              <ImagePlus size={30} strokeWidth={1.5} aria-hidden="true" />
              <span>{busy ? "正在处理图片…" : "点击或拖入装饰图片"}</span>
            </Button>
          )}
        </div>
      )}
      {/* 上传状态独立于操作行，图片处理中也保留其他控件的位置。 */}
      <div className="flex min-w-0 items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={compactLabel ? "min-w-0 shrink-0 whitespace-nowrap px-2" : undefined}
          aria-label={compactLabel ? label : undefined}
          aria-busy={busy}
          isDisabled={busy || capacity < 1}
          onPress={() => input.current?.click()}
        >
          {!compactLabel && <Upload size={15} aria-hidden="true" />}
          {compactLabel ?? (busy ? "正在处理图片…" : label)}
        </Button>
        {actions}
      </div>
      {busy && compactLabel && <p role="status" className="m-0 text-xs text-muted">正在处理图片…</p>}
      {message && (
        <p role="status" className="text-xs text-muted">
          {message}
        </p>
      )}
    </div>
  );
}

/** 回显背景图外观，并将更换、移除和填充方式排在同一行。 */
export function PaperBackgroundControl({
  value,
  config = defaultPaperBackgroundStyle,
  paperColor,
  aspectRatio,
  onChange,
  onStyleChange,
}: {
  value?: string | null;
  config?: PaperBackgroundStyle;
  paperColor: string;
  aspectRatio: number;
  onChange: (src: string | null) => void;
  onStyleChange: (style: PaperBackgroundStyle) => void;
}) {
  return (
    <div className="grid min-w-0 gap-3" role="group" aria-label="纸张背景图片">
      <span className="text-xs font-medium">纸张背景图片</span>
      {value && (
        <div
          aria-hidden="true"
          className="relative w-24 justify-self-center overflow-hidden rounded-sm border border-default"
          style={{ aspectRatio, backgroundColor: paperColor }}
        >
          <div
            className="absolute inset-0"
            style={getPaperBackgroundStyle(value, config)}
          />
        </div>
      )}
      <ImageUpload
        label={value ? "更换背景图" : "上传背景图"}
        compactLabel={value ? "更换" : undefined}
        onUpload={([image]) => onChange(image.src)}
        actions={value && <>
          <Button type="button" size="sm" variant="ghost"
            className="min-w-0 shrink-0 whitespace-nowrap px-2"
            aria-label="移除背景图"
            onPress={() => onChange(null)}
          >
            移除
          </Button>
          <StudioSegments
            className="shrink-0 whitespace-nowrap [&_.toggle-button]:px-2"
            label="背景图填充方式"
            value={config.fit}
            options={[
              { id: "cover", label: "铺满纸张" },
              { id: "contain", label: "完整显示" },
            ]}
            onChange={(fit) =>
              onStyleChange({
                ...config,
                fit: fit === "contain" ? "contain" : "cover",
              })
            }
          />
        </>}
      />
      {value && (
        <div className="grid gap-3">
          <SettingSlider
            label="背景缩放"
            value={config.zoom}
            min={100}
            max={300}
            step={5}
            unit="%"
            onChange={(zoom) => onStyleChange({ ...config, zoom })}
          />
          <SettingSlider
            label="背景水平位置"
            value={config.x}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(x) => onStyleChange({ ...config, x })}
          />
          <SettingSlider
            label="背景垂直位置"
            value={config.y}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(y) => onStyleChange({ ...config, y })}
          />
          <SettingSlider
            label="背景不透明度"
            value={config.opacity}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(opacity) => onStyleChange({ ...config, opacity })}
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="justify-self-start"
            onPress={() => onStyleChange(defaultPaperBackgroundStyle)}
          >
            重置背景图样式
          </Button>
        </div>
      )}
    </div>
  );
}

/** 使用证件照的上传弹窗布局，草稿允许同时添加多图，也可替换或移除单张。 */
export function PaperDecorationDialog({
  images,
  initialSelection,
  onClose,
  onConfirm,
}: {
  images: PaperDecoration[];
  initialSelection?: string;
  onClose: () => void;
  onConfirm: (
    update: (current: PaperDecoration[]) => PaperDecoration[],
  ) => void;
}) {
  const [original] = useState(images);
  const [draft, setDraft] = useState(images);
  const [uploading, setUploading] = useState(false);
  const [replaceId, setReplaceId] = useState(initialSelection);
  const replacement = draft.find(({ id }) => id === replaceId);

  /** 新图分散到纸张四角，替换时保留原有的纸面位置和变换。 */
  function add(files: UploadedPaperImage[]) {
    if (replacement) {
      setDraft((current) =>
        current.map((entry) =>
          entry.id === replacement.id ? { ...entry, ...files[0] } : entry,
        ),
      );
      setReplaceId(undefined);
      return;
    }
    const additions = files.map((file, index) => {
      const slot = (draft.length + index) % 4;
      return {
        ...file,
        id: crypto.randomUUID(),
        x: slot % 2 ? 8 : 92,
        y: slot < 2 ? 8 : 92,
        width: 16,
      };
    });
    setDraft((current) =>
      [...current, ...additions].slice(0, paperDecorationLimit),
    );
  }

  /** 只写回弹窗中修改的素材及层级，保留同时保存的坐标和固定状态。 */
  function confirm() {
    const originalById = new Map(original.map((entry) => [entry.id, entry]));
    const draftById = new Map(draft.map((entry) => [entry.id, entry]));
    const added = draft.filter(({ id }) => !originalById.has(id));
    onConfirm((current) =>
      [
        ...current.flatMap((entry) => {
          const baseline = originalById.get(entry.id);
          if (!baseline) return [entry];
          const updated = draftById.get(entry.id);
          if (!updated) return [];
          const replaced =
            baseline.src !== updated.src || baseline.name !== updated.name;
          return [
            {
              ...entry,
              ...(replaced && {
                src: updated.src,
                name: updated.name,
                ratio: updated.ratio,
              }),
              ...(baseline.layer !== updated.layer && { layer: updated.layer }),
            },
          ];
        }),
        ...added,
      ].slice(0, paperDecorationLimit),
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="装饰图片"
      className={uploadStyles.dialog}
    >
      <div className={uploadStyles.content}>
        <ImageUpload
          key={replaceId ?? "add"}
          label={replacement ? "选择替换图片" : "上传装饰图"}
          multiple={!replacement}
          capacity={replacement ? 1 : paperDecorationLimit - draft.length}
          onBusyChange={setUploading}
          onUpload={add}
          dropPreview={
            !!draft.length && (
              <ul
                className="m-0 grid max-h-80 w-full list-none gap-2 overflow-y-auto p-0"
                aria-label="装饰图片草稿"
              >
                {(replacement ? [replacement] : draft).map((entry) => (
                  <li
                    key={entry.id}
                    className="grid min-w-0 gap-1 rounded-md border border-default p-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-10 shrink-0 rounded-sm bg-contain bg-center bg-no-repeat"
                        style={{ backgroundImage: paperImageUrl(entry.src) }}
                      />
                      <span className="min-w-0 flex-1 truncate text-xs">
                        {entry.name}
                      </span>
                      {!replacement && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          isDisabled={uploading}
                          aria-label={`更换装饰图 ${entry.name}`}
                          onPress={() => setReplaceId(entry.id)}
                        >
                          更换
                        </Button>
                      )}
                      <Button
                        type="button"
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        isDisabled={uploading}
                        aria-label={`移除装饰图 ${entry.name}`}
                        onPress={() => {
                          setDraft((current) =>
                            current.filter(({ id }) => id !== entry.id),
                          );
                          setReplaceId(undefined);
                        }}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </Button>
                    </div>
                    <StudioSegments
                      label={`${entry.name}的层级`}
                      value={entry.layer ?? "behind"}
                      options={[
                        { id: "behind", label: "文字下方" },
                        { id: "front", label: "文字上方" },
                      ]}
                      onChange={(layer) =>
                        setDraft((current) =>
                          current.map((image) =>
                            image.id === entry.id ? { ...image, layer } : image,
                          ),
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            )
          }
        />
        {replacement && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="justify-self-start"
            onPress={() => setReplaceId(undefined)}
          >
            返回全部图片
          </Button>
        )}
        <p className={uploadStyles.note}>
          已选 {draft.length} / {paperDecorationLimit}{" "}
          张。装饰图会出现在每一页。
        </p>
        <div className={uploadStyles.footer}>
          <Button type="button" variant="outline" size="sm" onPress={onClose}>
            取消
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            isDisabled={uploading}
            onPress={confirm}
          >
            确认装饰图片
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
