/** 内置纸张风格与其默认配色。 */
export const themes = [
  {
    id: "moge",
    name: "墨格 · 经典",
    subtitle: "清晰、有序，适合每一次出发",
    color: "#4f5ee8",
    style: "classic",
  },
  {
    id: "minimal",
    name: "留白 · 极简",
    subtitle: "让内容成为主角",
    color: "#334155",
    style: "minimal",
  },
  {
    id: "line",
    name: "蓝调 · 线条",
    subtitle: "克制的线条与细节",
    color: "#1688ff",
    style: "line",
  },
  {
    id: "serif",
    name: "书页 · 雅致",
    subtitle: "沉静而有力量",
    color: "#735b4b",
    style: "serif",
  },
  {
    id: "forest",
    name: "青屿 · 自然",
    subtitle: "舒展的绿色与留白",
    color: "#14816c",
    style: "classic",
  },
  {
    id: "plum",
    name: "紫序 · 重点",
    subtitle: "有分寸地突出重点",
    color: "#8056c2",
    style: "line",
  },
  {
    id: "ink",
    name: "墨迹 · 深色",
    subtitle: "经典的黑白排版",
    color: "#172238",
    style: "bold",
  },
  {
    id: "columns",
    name: "双栏 · 简约",
    subtitle: "正文按章节分入可编辑的左右栏",
    color: "#4f5ee8",
    style: "columns",
  },
] as const;
