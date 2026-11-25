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
