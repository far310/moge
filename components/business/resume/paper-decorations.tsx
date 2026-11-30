"use client";

import {
  isPaperImage,
  type PaperDecoration,
} from "@/features/resume/rendering/paper-images";
import { ResumePhoto } from "./resume-photo";

/** 将装饰图的纸面调整和换图操作回传给编辑器。 */
export type PaperDecorationActions = {
  onChange: (id: string, change: Partial<PaperDecoration>) => void;
  onEdit: (id: string) => void;
};

/** 装饰图沿用证件照的拖动、拉伸和旋转控件，位置以当前纸页为基准。 */
export function PaperDecorations({
  images,
  paperWidth,
  actions,
}: {
  images: PaperDecoration[];
  paperWidth: number;
  actions?: PaperDecorationActions;
}) {
  if (!images.length) return null;
  return (
    <div
      className="resume-paper-decorations"
      data-paper-decorations=""
      aria-hidden={!actions || undefined}
    >
      {images
        .filter(({ src }) => isPaperImage(src))
        .map((image) => (
          <ResumePhoto
            key={image.id + image.src.slice(-32)}
            src={image.src}
            position={{ x: image.x / 100, y: image.y / 100 }}
            orientation={image.orientation}
            locked={image.locked}
            onLockChange={actions && ((locked) => actions.onChange(image.id, { locked }))}
            decoration={{
              value: image,
              paperWidth,
              onChange:
                actions && ((change) => actions.onChange(image.id, change)),
            }}
            onTransformChange={
              actions &&
              ((orientation) => actions.onChange(image.id, { orientation }))
            }
            onEdit={actions && (() => actions.onEdit(image.id))}
          />
        ))}
    </div>
  );
}
