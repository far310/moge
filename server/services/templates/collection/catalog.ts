import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultAppearance } from "@/features/resume/model/model";
import { generalTemplateLabel } from "@/features/templates/config/template-dictionary";
import type { Appearance } from "@/types/business/resume/model";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import * as samples from "./samples";
import screened from "./screened.json";
import { screenedMarkdown, type ScreenedImage } from "./screened-samples";

/** 每条记录对应一张已对照的来源图片，编号同时决定独立纸面 CSS 文件名。 */
type ImageDesign = {
  source: string;
  name: string;
  role: string;
  category: "中文简历" | "英文简历" | "表格简历" | "多页简历精选";
  style: "经典" | "极简" | "双栏" | "表格版式";
  color: string;
  markdown: string;
  appearance?: Partial<Appearance>;
};

/** 新入库图集使用岗位对应的分类，图集原分组继续用于来源描述。 */
function collectionTemplateCategory(role: string) {
  switch (role.trim().toLowerCase()) {
    case "运营专员":
    case "operations associate":
      return "产品运营";
    case "行政专员":
    case "行政助理":
      return "人力与行政";
    case "视觉设计师":
      return "设计创意";
    case "财务助理":
      return "财务与会计";
    default:
      return generalTemplateLabel;
  }
}

/** 样片使用平台内置肖像，坐标是 A4 纸面像素，可在编辑器中调整。 */
function portrait(
  x: number,
  y: number,
  scale = 1,
  scaleY: number | null = null,
): Partial<Appearance> {
  return {
    photo: "/templates/sample-portrait.jpg",
    photoPosition: { x, y, unit: "px" },
    photoScale: scale,
    photoScaleY: scaleY,
  };
}

/** 支持原生单栏、双栏及富表格的图片模板；未制作的来源编号不会进入目录。 */
const designs: ImageDesign[] = [
  {
    source: "1-001",
    name: "蓝灰圆角标签 · 通用简历",
    role: "行政专员",
    category: "中文简历",
    style: "经典",
    color: "#507193",
    markdown: samples.blueTabs,
    appearance: { paperColor: "#f5f6fb", ...portrait(665, 165, 0.98) },
  },
  {
    source: "1-003",
    name: "藏蓝细线 · 校招单栏",
    role: "行政助理",
    category: "中文简历",
    style: "经典",
    color: "#314b63",
    markdown: samples.navyRule,
    appearance: { ...portrait(653, 100, 0.95), pagePadding: 34 },
  },
  {
    source: "1-004",
    name: "珊瑚红浅侧栏 · 行政简历",
    role: "行政专员",
    category: "中文简历",
    style: "双栏",
    color: "#b34450",
    markdown: samples.sidebarResume,
    appearance: { sidebarWidth: 64, ...portrait(92, 65, 1.28) },
  },
  {
    source: "1-005",
    name: "深蓝左侧栏 · 商务简历",
    role: "行政专员",
    category: "中文简历",
    style: "双栏",
    color: "#345676",
    markdown: samples.sidebarResume,
    appearance: { sidebarWidth: 73, ...portrait(56, 58, 1.25) },
  },
  {
    source: "1-009",
    name: "浅蓝曲线 · 创意双栏",
    role: "视觉设计师",
    category: "中文简历",
    style: "双栏",
    color: "#194963",
    markdown: samples.pathResume,
    appearance: {
      paperColor: "#dcecf6",
      sidebarWidth: 48,
      pagePadding: 30,
      fontSize: 13,
      lineHeight: 1.65,
      ...portrait(567, 19, 2.25),
    },
  },
  {
    source: "1-010",
    name: "白底金点 · 创意双栏",
    role: "视觉设计师",
    category: "中文简历",
    style: "双栏",
    color: "#08738f",
    markdown: samples.pathResume,
    appearance: {
      paperColor: "#ffffff",
      sidebarWidth: 48,
      pagePadding: 30,
      fontSize: 13,
      lineHeight: 1.65,
      ...portrait(579, 39, 2.0),
    },
  },
  {
    source: "1-013",
    name: "灰色横带 · 通用单栏",
    role: "行政专员",
    category: "中文简历",
    style: "经典",
    color: "#42474e",
    markdown: samples.greyBands,
    appearance: { ...portrait(670, 122, 0.9) },
  },
  {
    source: "1-035",
    name: "墨绿横幅 · 职场单栏",
    role: "行政专员",
    category: "中文简历",
    style: "经典",
    color: "#2f736d",
    markdown: samples.greenHeader,
    appearance: { ...portrait(42, 44, 1.0) },
  },
  {
    source: "2-001",
    name: "浅蓝左侧栏 · 英文简历",
    role: "Operations Associate",
    category: "英文简历",
    style: "双栏",
    color: "#315868",
    markdown: samples.englishPale,
    appearance: { sidebarWidth: 71, ...portrait(48, 45, 1.62, 1.25) },
  },
  {
    source: "2-010",
    name: "黑白分栏 · 英文简历",
    role: "Operations Associate",
    category: "英文简历",
    style: "双栏",
    color: "#303239",
    markdown: samples.englishSplit,
    appearance: { sidebarWidth: 73, ...portrait(668, 44, 0.94) },
  },
  {
    source: "2-018",
    name: "雾灰右侧栏 · 英文简历",
    role: "Operations Associate",
    category: "英文简历",
    style: "双栏",
    color: "#494b49",
    markdown: samples.englishRight,
    appearance: { sidebarWidth: 34, ...portrait(601, 53, 1.32) },
  },
  {
    source: "2-025",
    name: "黑白衬线 · 英文学术简历",
    role: "Operations Associate",
    category: "英文简历",
    style: "极简",
    color: "#252525",
    markdown: samples.englishPlain,
    appearance: { font: "serif", pagePadding: 62 },
  },
  {
    source: "5-001",
    name: "黑白细线 · 证件照合并表",
    role: "行政专员",
    category: "表格简历",
    style: "表格版式",
    color: "#333333",
    markdown: samples.photoTable,
    appearance: { pagePadding: 47 },
  },
  {
    source: "5-005",
    name: "经典黑白 · 空白简历表",
    role: "通用岗位",
    category: "表格简历",
    style: "表格版式",
    color: "#333333",
    markdown: samples.blankTable,
    appearance: { pagePadding: 48 },
  },
  {
    source: "5-022",
    name: "浅绿分组 · 通用简历表",
    role: "行政专员",
    category: "表格简历",
    style: "表格版式",
    color: "#4f5b3b",
    markdown: samples.greenTable,
    appearance: { pagePadding: 51 },
  },
  {
    source: "5-031",
    name: "蓝色分区 · 多语履历表",
    role: "国际业务助理",
    category: "表格简历",
    style: "表格版式",
    color: "#3b5972",
    markdown: samples.languageWordGrid,
    appearance: { pagePadding: 55, fontSize: 12 },
  },
  {
    source: "5-051",
    name: "浅蓝表头 · 财务履历表",
    role: "财务助理",
    category: "表格简历",
    style: "表格版式",
    color: "#3c566c",
    markdown: samples.financeWordGrid,
    appearance: { pagePadding: 59, fontSize: 12 },
  },
];

/** 按平台 ID 读取纸面 CSS，卡片、编辑器、分享和导出共用发布快照。 */
function defineTemplate(design: ImageDesign): ResumeTemplate {
  const id = "image-" + design.source;
  const baseCss = readFileSync(
    join(
      process.cwd(),
      "components/business/resume/styles/paper/templates",
      id + ".css",
    ),
    "utf8",
  );
  return {
    id,
    name: design.name,
    role: design.role,
    category: collectionTemplateCategory(design.role),
    style: design.style,
    color: design.color,
    theme: "moge",
    description: `${design.category} ${design.source.slice(2)} 对应的版式，正文与纸面样式可编辑。`,
    markdown: design.markdown,
    publishedAppearance: {
      ...defaultAppearance,
      layout: "classic",
      color: design.color,
      fontSize: 13,
      lineHeight: 1.65,
      pagePadding: 42,
      ...design.appearance,
      baseCss,
    },
  };
}

/** 使用图集记录的展示名称、页眉、分栏和网格参数构建可发布模板。 */
function screenedDesign(image: ScreenedImage): ImageDesign {
  const [kind, heading, photo] = image.design;
  const group = image.source[0];
  const english = group === "2" || image.design.endsWith("e");
  const hasColumns = "lrda".includes(kind);
  const table = "tg".includes(kind);
  const category = {
    "1": "中文简历",
    "2": "英文简历",
    "3": "多页简历精选",
    "5": "表格简历",
  }[group] as ImageDesign["category"];
  const pagePadding = image.tablePadding ?? 44;
  const sideSize = 100 - image.split;
  const photoScale = hasColumns && kind !== "a" ? 1.15 : 1;
  const photoWidth = 80 * photoScale;
  const photoX =
    photo === "c"
      ? 397 - photoWidth / 2
      : photo === "l"
        ? hasColumns && kind !== "a"
          ? ((794 * image.split) / 100 - photoWidth) / 2
          : 46
        : hasColumns && kind !== "a"
          ? 794 - ((794 * sideSize) / 100 + photoWidth) / 2
          : 794 - 48 - photoWidth;
  return {
    source: image.source,
    name: image.name,
    role:
      table && heading === "b"
        ? "通用岗位"
        : english
          ? "Operations Associate"
          : "运营专员",
    category,
    style: table
      ? "表格版式"
      : hasColumns
        ? "双栏"
        : heading === "n"
          ? "极简"
          : "经典",
    color: image.color,
    markdown: screenedMarkdown(image, english),
    appearance: {
      paperColor: image.paper,
      pagePadding,
      fontSize: 12,
      lineHeight: 1.6,
      ...(hasColumns ? { sidebarWidth: 100 - image.split } : {}),
      ...(!table && photo !== "n"
        ? portrait(Math.round(photoX), 36, photoScale)
        : {}),
    },
  };
}

/** 发布首批手工设计及完成筛查的全部可还原图集纸样。 */
export const collectionTemplates = [
  ...designs,
  ...(screened as ScreenedImage[]).map(screenedDesign),
]
  .sort((left, right) => left.source.localeCompare(right.source))
  .map(defineTemplate);
