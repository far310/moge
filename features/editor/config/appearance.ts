/** 插件选项及编辑器内显示的说明。 */
export const pluginInfo = [
  ["check", "规则纠错", "检查常见错字、重复词与技术名词"],
  ["fit", "智能一页", "调整字号，尽量容纳到一张当前尺寸的纸张"],
  ["sync", "滚动跟随", "编辑时同步滚动右侧预览"],
  ["font", "更换字体", "选择适合内容的字体"],
  ["color", "主题配色", "自由调整主题强调色"],
  ["photo", "证件照", "添加本地头像或证件照"],
  ["spacing", "页面排版", "调整行距与页面留白"],
  ["size", "字体大小", "让内容保持舒适的阅读密度"],
  ["css", "自定义 CSS", "为简历内容添加额外样式"],
] as const;
/** 排版设置支持的字体。 */
export const resumeFontOptions = [
  { id: "sans", label: "清晰 · 无衬线" },
  { id: "serif", label: "雅致 · 宋体" },
  { id: "mono", label: "理性 · 等宽" },
];
/** 同时调整字号、行高与页边距的预设。 */
export const densityPresets = [
  { name: "紧凑", fontSize: 11, lineHeight: 1.45, pagePadding: 36 },
  { name: "标准", fontSize: 12, lineHeight: 1.65, pagePadding: 44 },
  { name: "舒展", fontSize: 13, lineHeight: 1.85, pagePadding: 52 },
] as const;
