/** 角度以顺时针为正；手势可锁定外框原有宽高，旋转经过直角时也不重排。 */
export type ImageTransform = {
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  frameAngle?: 0 | 90 | 270;
};

/** 新图片和旧原稿都从原始方向开始。 */
export const defaultImageTransform: ImageTransform = { rotation: 0, flipX: false, flipY: false };

/** 读取有限角度，保留一位小数并统一到 [0, 360)。 */
export function readImageRotation(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.round(((value % 360 + 360) % 360) * 10) % 3600 / 10;
}

/** 计算指针绕中心的角度差，浏览器坐标向下为正，对应顺时针。 */
export function imagePointerAngle({ clientX, clientY }: Pick<PointerEvent, "clientX" | "clientY">, frame: DOMRect) {
  return Math.atan2(clientY - (frame.top + frame.height / 2), clientX - (frame.left + frame.width / 2)) * 180 / Math.PI;
}

/** 正文图片和证件照共用的两个旋转对角及可访问名称。 */
export const imageRotationCorners = [
  { corner: "top-left", label: "左上角" },
  { corner: "bottom-right", label: "右下角" },
] as const;

/** 两个图片工具共用同一组变换操作。 */
export const imageTransformActions = [
  { id: "left", label: "向左旋转 90°" },
  { id: "right", label: "向右旋转 90°" },
  { id: "flipX", label: "水平翻转" },
  { id: "flipY", label: "垂直翻转" },
  { id: "reset", label: "恢复原方向" },
] as const;

/** 计算用户选择的下一次变换，复位仅作用于方向。 */
export function applyImageTransform(
  current: ImageTransform,
  action: string,
): ImageTransform {
  switch (action) {
    case "left":
    case "right": {
      const rotation = readImageRotation(current.rotation + (action === "left" ? -90 : 90));
      return current.frameAngle == null
        ? { rotation, flipX: current.flipY, flipY: current.flipX }
        : { ...current, rotation };
    }
    case "flipX": return { ...current, flipX: !current.flipX };
    case "flipY": return { ...current, flipY: !current.flipY };
    case "reset": return { ...defaultImageTransform, frameAngle: undefined };
    default: return current;
  }
}

/** 旧稿按直角交换占位，新手势保持起始框的原有宽高。 */
export function isQuarterTurn({ rotation, frameAngle }: ImageTransform) {
  return frameAngle == null ? rotation === 90 || rotation === 270 : frameAngle !== 0;
}

/** 选框随自由旋转转动，旧稿的直角选择框仍与页面平行。 */
export function imageFrameRotation(transform: ImageTransform) {
  if (transform.frameAngle == null) return 0;
  return transform.rotation - transform.frameAngle;
}

/** 开始自由旋转时固定当前选择框，宽高和把手在跨过直角时不跳动。 */
export function imageDragFrame(transform: ImageTransform): NonNullable<ImageTransform["frameAngle"]> {
  if (transform.frameAngle != null) return transform.frameAngle;
  return transform.rotation === 90 || transform.rotation === 270 ? transform.rotation : 0;
}

/** 读取原稿或剪贴板保存的外框基准角度。 */
export function readImageFrameAngle(value: unknown): ImageTransform["frameAngle"] {
  return value === 0 || value === 90 || value === 270 ? value : undefined;
}

/** 把纸面的指针位移投影到旋转框的横纵轴。 */
export function imageLocalDelta(x: number, y: number, rotation: number) {
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: cos * x + sin * y, y: -sin * x + cos * y };
}

/** 从中心应用旋转和镜像，内部旋转可扣除已经由外框应用的角度。 */
export function imageTransformStyle(transform: ImageTransform, frameRotation = 0) {
  const { rotation, flipX, flipY } = transform;
  const [horizontal, vertical] = isQuarterTurn(transform) ? [flipY, flipX] : [flipX, flipY];
  const relativeRotation = readImageRotation(rotation - frameRotation);
  return {
    rotate: relativeRotation ? `${relativeRotation}deg` : undefined,
    scale: horizontal || vertical ? `${horizontal ? -1 : 1} ${vertical ? -1 : 1}` : undefined,
  };
}

/** 侧转后的可见框以原始高宽比排布，框内图片仍使用自己的原始比例。 */
export function quarterTurnFrame(width: number, height: number, storedWidth: number | null) {
  const sourceRatio = width > 0 && height > 0 ? width / height : 1;
  return { sourceRatio, width: storedWidth ?? (height || 1) };
}
