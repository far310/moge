import { formatColumnBlock } from "@/features/resume/markdown/columns";
import { formatSkillProgress } from "@/features/resume/markdown/skill-progress";
import { type ResumeTableCell } from "@/features/resume/markdown/table";
import { blankTable, formatImageTemplateTable, photoTable } from "./samples";

/** 图集记录包含展示名称和归一化纸面几何，合并格记录起始列及行列跨度。 */
export type ScreenedImage = {
  source: string;
  name: string;
  design: string;
  decoration?: string;
  color: string;
  paper: string;
  split: number;
  tablePadding?: number;
  grid?: {
    columns: number[];
    rows: Array<[number, number[][]]>;
    left: number;
    top: number;
  };
};

/** 标题图标跟随可编辑 Markdown，横线、色带、图标等样式由对应 CSS 决定。 */
const icons = ["user", "education", "briefcase", "sparkles", "award"];
const content = {
  zh: {
    name: "林亦宁",
    role: "运营专员",
    contact: [
      "icon:location 上海",
      "icon:phone 138 0000 0000",
      "icon:email lin@example.com",
    ],
    headers: ["个人简介", "教育背景", "工作经历", "项目经历", "专业技能"],
    skills: ["数据整理", "项目协作"],
    body: [
      "负责业务资料整理、活动运营与跨部门协作。擅长把分散的需求整理成执行清单，持续跟进项目进度和交付质量。",
      `### 江城大学 · 工商管理

2016.09 — 2020.06 · 本科

主修企业运营管理、会计学和统计分析，曾参与院系的案例研究。`,
      `### 云合科技 · 运营专员

2022.07 — 至今

- 负责季度活动执行，协调场地、物料与供应商，维护活动预算和排期。
- 搭建项目跟踪表，记录业务需求与关键节点，按周整理数据和反馈。
- 完善资料归档和交接流程，减少重复沟通与进度查询。

### 星野商务服务 · 运营助理

2020.07 — 2022.06

- 协助组织客户活动和内部培训，负责报名、联系与现场支持。
- 维护部门资料与采购台账，按月汇总服务反馈。`,
      `### 客户活动复盘

- 整理活动参与数据和问卷反馈，提出报名流程与现场动线改进建议。
- 汇总活动模板、物料清单与常见问题，供后续项目复用。`,
      `- 办公软件与电子表格
- 活动执行和项目协调
- 基础报表与资料维护`,
    ],
  },
  en: {
    name: "Alex Lin",
    role: "Operations Associate",
    contact: [
      "icon:location Shanghai",
      "icon:phone +86 138 0000 0000",
      "icon:email alex@example.com",
    ],
    headers: ["Profile", "Education", "Work Experience", "Projects", "Skills"],
    skills: ["Reporting", "Coordination"],
    body: [
      "Operations associate experienced in project coordination, record management and event delivery. Interested in improving the way teams share information and track progress.",
      `### Willow University

BA in Business Administration · 2016–2020

Coursework in operations, financial reporting and project management.`,
      `### Northline Studio · Operations Associate

2022 — Present

- Coordinate quarterly events and maintain the project tracker.
- Reorganized supplier records and shortened invoice follow-up time.
- Prepare reports and document decisions for cross-functional teams.

### Riverbank Office · Administrative Assistant

2020 — 2022

- Scheduled client meetings and supported internal training sessions.
- Maintained the asset inventory and improved the onboarding checklist.`,
      `### Client Event Retrospective

- Compiled feedback and identified improvements for registration and check-in.
- Published an event checklist and shared templates with other teams.`,
      `- Reporting and documentation
- Event planning and coordination
- Supplier administration`,
    ],
  },
} as const;

const personalLabels = [
  "姓名",
  "学历",
  "电话",
  "邮箱",
  "现居地",
  "毕业院校",
  "求职意向",
  "出生年月",
];
const personalValues = [
  "林亦宁",
  "本科",
  "138 0000 0000",
  "lin@example.com",
  "上海市",
  "江城大学",
  "运营专员",
  "1998.05",
];
const sectionLabels = [
  "教育背景",
  "工作经历",
  "项目经历",
  "专业技能",
  "自我评价",
];
const sectionValues = [
  "江城大学 · 工商管理 · 本科",
  "云合科技 · 运营专员",
  "客户活动复盘与改进",
  "活动运营、电子表格、项目协调",
  "做事有条理，重视同步进展和及时反馈。",
];
const portrait =
  '![示例证件照](/templates/sample-portrait.jpg "moge:image:v1:center:84|")';

/** 用源图测得的尺寸组装富表格，示例字段根据单元格大小填入。 */
function measuredTable(
  grid: NonNullable<ScreenedImage["grid"]>,
  filled: boolean,
  hasPhoto: boolean,
) {
  const rows: ResumeTableCell[][] = [];
  let field = 0;
  let section = 0;
  let fieldValue: string | undefined;
  let bodyValue = "";
  let photoPlaced = false;
  for (const [row, [height, tiles]] of grid.rows.entries()) {
    rows.push(
      tiles.map(([left, colspan, rowspan]): ResumeTableCell => {
        const widths = grid.columns.slice(left, left + colspan);
        const width = widths.reduce((sum, item) => sum + item, 0);
        let markdown = "";
        if (row < 5) {
          if (
            hasPhoto &&
            !photoPlaced &&
            rowspan >= 2 &&
            left + colspan === grid.columns.length &&
            width >= 67
          ) {
            markdown = portrait;
            photoPlaced = true;
          } else if (
            width >= 38 &&
            width <= 135 &&
            field < personalLabels.length &&
            !fieldValue
          ) {
            markdown = "**" + personalLabels[field] + "**";
            fieldValue = personalValues[field++];
          } else if (fieldValue && width >= 45) {
            markdown = filled ? fieldValue : "";
            fieldValue = undefined;
          }
        } else if (
          left === 0 &&
          width >= 48 &&
          section < sectionLabels.length
        ) {
          if (width < 140 || height < 40 || tiles.length === 1) {
            markdown = "**" + sectionLabels[section] + "**";
            bodyValue = sectionValues[section++];
          }
        } else if (
          filled &&
          bodyValue &&
          width >= 190 &&
          (height >= 30 || rowspan > 1)
        ) {
          markdown = bodyValue;
          bodyValue = "";
        }
        return {
          markdown,
          ...(colspan > 1 ? { colspan } : {}),
          ...(rowspan > 1 ? { rowspan } : {}),
          ...(row === 0 ? { colwidth: widths } : {}),
          verticalAlign: "middle",
        };
      }),
    );
  }
  return formatImageTemplateTable("个人简历", rows);
}

/** 横向分组表格保留信息区、章节带和实际可编辑的空格。 */
function bandTable(heading: string, hasPhoto: boolean, background: string) {
  const band = heading === "b" ? { background } : {};
  const columns = hasPhoto ? [95, 185, 95, 168, 123] : [95, 240, 95, 240];
  const length = columns.length;
  const rows: ResumeTableCell[][] = [
    [{ markdown: "**个人信息**", colspan: length, colwidth: columns, ...band }],
  ];
  for (const [row, label] of personalLabels
    .filter((_, index) => index % 2 === 0)
    .entries()) {
    const i = row * 2;
    rows.push([
      { markdown: "**" + label + "**" },
      { markdown: personalValues[i] },
      { markdown: "**" + personalLabels[i + 1] + "**" },
      { markdown: personalValues[i + 1] },
      ...(hasPhoto && row === 0
        ? [{ markdown: portrait, rowspan: 4, verticalAlign: "middle" as const }]
        : []),
    ]);
  }
  for (const [i, label] of sectionLabels.entries()) {
    rows.push([{ markdown: "**" + label + "**", colspan: length, ...band }]);
    rows.push([{ markdown: sectionValues[i], colspan: length }]);
  }
  return formatImageTemplateTable("个人简历", rows);
}

/** 按图片筛出的结构生成原生段落、栏位或表格。正文使用虚构履历。 */
export function screenedMarkdown(image: ScreenedImage, english: boolean) {
  const [kind, heading, photo] = image.design;
  if (kind === "t") {
    return image.grid
      ? measuredTable(image.grid, heading === "f", photo === "r")
      : heading === "f"
        ? photoTable
        : blankTable;
  }
  if (kind === "g") {
    return bandTable(
      heading,
      photo === "r",
      image.paper === "#ffffff" ? "#eef0f1" : image.paper,
    );
  }

  const copy = english ? content.en : content.zh;
  const identity = `# ${copy.name}\n\n${copy.role}`;
  const details = copy.contact.join("\n\n");
  const sections = copy.headers.map(
    (title, index) =>
      `## ${heading === "i" ? "icon:" + icons[index] + " " : ""}${title}\n\n${copy.body[index]}`,
  );
  const progress = copy.skills.map((label, i) =>
    formatSkillProgress({
      label,
      level: english ? "Proficient" : "熟练",
      value: 82 - i * 7,
    }),
  );
  // 主栏中的图表采用可编辑技能条，避免把图像嵌作技能正文。
  if (image.decoration === "skills") {
    sections[4] = `## ${copy.headers[4]}\n\n${progress.join("\n\n")}`;
  }
  const side = [
    `## ${english ? "Contact" : "联系方式"}\n\n${details}`,
    `## ${copy.headers[4]}\n\n${progress.join("\n\n")}`,
  ].join("\n\n");
  const main = sections.slice(0, 4).join("\n\n");
  if (kind === "l") return formatColumnBlock(identity + "\n\n" + side, main);
  if (kind === "r") return formatColumnBlock(main, identity + "\n\n" + side);
  if (kind === "d") {
    const first = [sections[0], sections[1], side].join("\n\n");
    const second = [sections[2], sections[3]].join("\n\n");
    if (photo === "c")
      return identity + "\n\n" + formatColumnBlock(first, second);
    return photo === "r"
      ? formatColumnBlock(first, identity + "\n\n" + second)
      : formatColumnBlock(identity + "\n\n" + first, second);
  }
  // 通栏页首的联系方式占一行，侧栏版本逐项保留可编辑图标。
  const inlineContact = copy.contact
    .map((item) => item.slice(item.indexOf(" ") + 1))
    .join("　 · 　");
  const header = identity + "\n\n" + inlineContact;
  if (kind === "a") return header + "\n\n" + formatColumnBlock(main, side);
  return header + "\n\n" + sections.join("\n\n");
}
