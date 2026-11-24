/** 姓名移入局部双栏时，记录原来的页眉起点供排版和正文目录识别。 */
export const resumeHeaderMarker = "<!--resume:header-->";

/** 右栏标记随二级标题序列化，无标记的章节自然进入左栏。 */
export const sidebarHeadingMarker = "<!--resume:sidebar-->";

/** 兼容存储字段 sidebarWidth，值始终表示扣除栏距后的右栏百分比。 */
export const sidebarWidth = { min: 20, max: 80, initial: 50 } as const;

/** 纸面栏宽映射的键前缀，区分旧章节栏、局部左右布局和独立双栏。 */
export const columnWidthKey = { section: "section:", row: "row:", columns: "columns:" } as const;

/** 保存旧稿中左右布局曾继承的比例，避免调整双栏时改变未单独调宽的布局。 */
export const layoutRowFallbackKey = "row:default";

/** 将布局源码起点转换成可持久化的独立栏宽键。 */
export function getColumnWidthKey(kind: keyof typeof columnWidthKey, group: number) {
  return `${columnWidthKey[kind]}${group}`;
}

/** 将拖动的左栏比例限制为可布局的整数百分比。 */
export function clampLeftColumn(value: number) {
  return Math.max(100 - sidebarWidth.max, Math.min(100 - sidebarWidth.min, Math.round(value)));
}

/** 读取独立布局宽度；旧简历没有对应键时使用传入的兼容比例。 */
export function readColumnLeft(columnWidths: Record<string, number> | undefined, key: string, fallback: number) {
  const value = columnWidths?.[key];
  return value === undefined ? fallback : clampLeftColumn(value);
}

/** 同时显示两个物理栏位的占比，避免把较窄的一边固定为侧栏。 */
export function formatColumnRatio(left: number) {
  return `左 ${left}% · 右 ${100 - left}%`;
}
