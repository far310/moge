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
    subtitle: "模块并排，信息更高效",
    color: "#4f5ee8",
    style: "columns",
  },
] as const;
export const categories = [
  "全部",
  "开发工程",
  "产品运营",
  "设计创意",
  "数据算法",
  "应届校招",
  "职能管理",
];
export const styles = ["全部风格", "经典", "极简", "一页纸", "双栏"];
export const sampleMarkdown = `# 墨格
全栈工程师 / AI 应用工程师

::: left
icon:email moge@example.com

icon:phone 138 0000 0000
:::
::: right
icon:location 上海 · 5 年工作经验

icon:github github.com/moge
:::

## 个人简介
专注于 Web 平台与 AI 应用开发，擅长将复杂需求转化为清晰、可用的产品体验。相信好的技术，应当让每一个想法被看见。

## 工作经历
### 云合科技 · 高级前端工程师
2021.10 — 至今
- 负责企业协作平台的前端架构设计，服务 **20,000+** 企业用户。
- 建立组件库与工程规范，将核心页面加载时间降低 **42%**。
- 与产品、设计团队协作，推动从需求到上线的完整交付流程。

### 星野科技 · 前端开发工程师
2019.07 — 2021.09
- 使用 React 与 TypeScript 搭建业务中台，交付 12 个核心业务模块。
- 优化构建与发布流程，将日常部署耗时从 20 分钟缩短至 5 分钟。

## 项目经验
### ACP 智能视觉检测系统
\`React\` \`TypeScript\` \`Python\` \`OpenCV\`
- 搭建可视化检测工作台，支持实时图像分析、结果标注和报表导出。
- 设计模块化数据处理流程，协助团队将人工复检时间减少 **60%**。

## 教育背景
::: left
**上海大学 · 计算机科学与技术**
:::
::: right
2015.09 — 2019.06 · 本科
:::

## 专业技能
- **前端开发**：React、Next.js、TypeScript、CSS，关注可访问性与性能。
- **工程实践**：组件设计、自动化测试、CI/CD、团队协作与代码评审。
- **其他技能**：Python、Node.js、SQL，能够独立推进产品从 0 到 1。
`;
export interface ResumeTemplate {
  publishedTheme?: {
    style: "classic" | "minimal" | "line" | "serif" | "bold" | "columns";
    css: string;
  };
  premium?: boolean;
  cover?: string;
  id: string;
  name: string;
  role: string;
  category: string;
  style: string;
  theme: string;
  color: string;
  description: string;
  markdown: string;
}
const entries = [
  ["fullstack", "全栈工程师", "开发工程", "经典", "moge"],
  ["frontend", "前端开发工程师", "开发工程", "极简", "minimal"],
  ["product", "产品经理", "产品运营", "经典", "line"],
  ["designer", "UI / UX 设计师", "设计创意", "双栏", "columns"],
  ["graduate", "应届生 · 第一份简历", "应届校招", "一页纸", "forest"],
  ["data", "数据分析师", "数据算法", "经典", "plum"],
  ["backend", "后端开发工程师", "开发工程", "经典", "ink"],
  ["operations", "用户运营", "产品运营", "极简", "minimal"],
  ["brand", "品牌策划", "设计创意", "经典", "serif"],
  ["algorithm", "算法工程师", "数据算法", "一页纸", "moge"],
  ["manager", "项目经理", "职能管理", "经典", "line"],
  ["intern", "校园实习生", "应届校招", "极简", "forest"],
] as const;
function roleContent(role: string, category: string) {
  if (category === "开发工程" || role.includes("校园") || role.includes("应届"))
    return sampleMarkdown
      .replace("全栈工程师 / AI 应用工程师", role)
      .replace("高级前端工程师", role);
  const skills =
    category === "设计创意"
      ? "Figma、用户研究、交互设计、视觉设计与设计系统"
      : category === "数据算法"
        ? "Python、SQL、数据建模、实验设计与数据可视化"
        : category === "职能管理"
          ? "项目管理、跨团队协作、风险控制与需求管理"
          : "需求分析、用户增长、数据分析、产品规划与跨团队协作";
  return `# 墨格\n${role}\n\n::: left\nicon:email moge@example.com\n\nicon:phone 138 0000 0000\n:::\n::: right\nicon:location 上海 · 3 年工作经验\n:::\n\n## 个人简介\n关注用户需求与业务价值，擅长用清晰的表达与扎实的专业能力，将想法变成可衡量的成果。\n\n## 工作经历\n### 星野科技 · ${role}\n2022.07 — 至今\n- 独立负责核心业务模块，推动跨团队协作，确保项目按计划交付。\n- 建立数据反馈机制，基于用户调研持续优化体验，满意度提升 **25%**。\n- 沉淀团队工作方法与规范，提升协作效率。\n\n## 项目经验\n### 用户体验升级计划\n2023.03 — 2023.09\n- 通过访谈与数据分析识别核心问题，制定分阶段实施计划。\n- 参与需求定义、方案设计与效果评估，核心流程完成率提升 **32%**。\n\n## 教育背景\n**上海大学 · 本科**\n\n2018.09 — 2022.06\n\n## 专业技能\n${skills}。\n`;
}
export const templates: ResumeTemplate[] = entries.map(
  ([id, role, category, style, theme]) => ({
    id,
    name: role,
    role,
    category,
    style,
    theme,
    color: themes.find((t) => t.id === theme)!.color,
    description: `为${role}准备的内容起点，清晰呈现你的经验与价值。`,
    markdown: roleContent(role, category),
  }),
);
