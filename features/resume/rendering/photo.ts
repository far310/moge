import { defaultImageTransform, imageTransformStyle, isQuarterTurn, type ImageTransform } from "./image-transform";

export const photoSize = { width: 80, height: 112 };
/** 新上传证件照的纸面比例；已有简历和模板仍读取各自保存的比例。 */
export const initialPhotoScale = 1.5;
export const portraitSize = { width: 295, height: 413 };
export type PhotoPosition = { x: number; y: number; unit?: "px" };
export const clampPhotoScale = (scale: number) => Math.max(0.25, scale);

export function clampPhotoPosition(position: PhotoPosition): PhotoPosition {
  if (position.unit === "px") {
    return {
      x: Math.max(0, position.x),
      y: Math.max(0, position.y),
      unit: "px",
    };
  }
  return {
    x: Math.max(0, Math.min(1, position.x)),
    y: Math.max(0, Math.min(1, position.y)),
  };
}

export function portraitCrop(
  width: number,
  height: number,
  zoom: number,
  position: PhotoPosition,
) {
  const scale =
    Math.max(portraitSize.width / width, portraitSize.height / height) * zoom;
  const cropWidth = portraitSize.width / scale;
  const cropHeight = portraitSize.height / scale;
  const pan = clampPhotoPosition(position);
  return {
    x: Math.max(0, width - cropWidth) * pan.x,
    y: Math.max(0, height - cropHeight) * pan.y,
    width: cropWidth,
    height: cropHeight,
    scale,
  };
}

/** 将自然像素等比放进证件照的基准框，图片尚未就绪时使用默认尺寸。 */
export function getPhotoBaseSize(width: number, height: number) {
  if (!width || !height) return photoSize;
  const scale = Math.min(photoSize.width / width, photoSize.height / height);
  return { width: width * scale, height: height * scale };
}

/** 计算证件照绕排占位尺寸。自由定位图片仍使用基准比例。 */
export function getPhotoWrapScale(scale: number, position?: PhotoPosition | null) {
  return position ? 1 : Math.max(1, Math.min(scale, initialPhotoScale));
}

/** 从纸面坐标计算照片和编辑手柄的位置，侧转时保持两者中心一致。 */
export function getPhotoStyles(size: typeof photoSize, position?: PhotoPosition | null, orientation = defaultImageTransform) {
  const { width, height } = size;
  const frame = {
    width,
    height,
    left: position?.unit === "px" ? position.x : position ? `calc(${position.x * 100}% - ${width * position.x}px)` : undefined,
    top: position?.unit === "px" ? position.y : position ? `calc(${position.y * 100}% - ${height * position.y}px)` : undefined,
    right: position ? "auto" : undefined,
  };
  const offset = (width - height) / 2;
  const image = {
    ...frame,
    ...imageTransformStyle(orientation),
    ...(isQuarterTurn(orientation) && {
      width: height,
      height: width,
      translate: `${position ? offset : -offset}px ${-offset}px`,
    }),
  };
  return { frame, image };
}

/** 发布预览使用照片的保存参数和浏览器读到的实际宽高，恢复编辑器的显示尺寸。 */
export function updateStaticPortrait(paper: HTMLElement, layout: {
  position?: PhotoPosition | null;
  scale: number;
  scaleY?: number | null;
  orientation?: ImageTransform;
}) {
  const image = paper.querySelector<HTMLImageElement>(":scope > img.resume-photo");
  if (!image?.naturalWidth || !image.naturalHeight) return;
  const base = getPhotoBaseSize(image.naturalWidth, image.naturalHeight);
  const quarter = isQuarterTurn(layout.orientation ?? defaultImageTransform);
  const size = {
    width: (quarter ? base.height : base.width) * layout.scale,
    height: (quarter ? base.width : base.height) * (layout.scaleY ?? layout.scale),
  };
  const { image: style } = getPhotoStyles(size, layout.position, layout.orientation);
  for (const [key, value] of Object.entries(style)) {
    if (value !== undefined) image.style.setProperty(key, typeof value === "number" ? value + "px" : value);
  }
  const space = paper.querySelector<HTMLElement>(":scope > .resume-photo-space");
  if (!space) return;
  const wrapScale = getPhotoWrapScale(layout.scale, layout.position);
  space.style.width = base.width * wrapScale + "px";
  space.style.height = base.height * wrapScale + "px";
}
