import { formatColumnBlock } from "@/features/resume/markdown/columns";
import { formatSkillProgress } from "@/features/resume/markdown/skill-progress";
import {
  resumeTableLanguage,
  type ResumeTableCell,
} from "@/features/resume/markdown/table";

/** 图集模板的交付正文使用虚构履历，保留平台的段落、章节和编辑节点。 */
const contact = "icon:phone 138 0000 0000　 icon:email lin@example.com";
const profile =
  "熟悉行政流程和跨部门协作。擅长整理分散信息、制定执行清单和跟进事项，能独立完成会议组织、行政采购与档案维护。";
const education = `### 江城大学 · 工商管理
2016.09 — 2020.06 · 本科

主修组织行为学、企业运营管理、会计学和统计分析。曾担任学院志愿服务队负责人。`;
const experience = `### 云合科技 · 行政专员
2022.07 — 至今

- 负责办公室日常运营与供应商对接，建立采购、入库和领用台账。
- 统筹季度会议和内部培训，协调场地、设备及物料，跟进活动复盘。
- 推进合同和档案电子化，为人事、财务与业务团队建立共享查询流程。

### 星野商务服务 · 行政助理
2020.07 — 2022.06

- 协助客户接待、会议安排与差旅结算，配合整理部门预算。
- 维护固定资产和耗材清单，按月汇总用量与维护需求。
- 参与年度员工活动筹办，协调供应商和现场志愿者。`;
const skills =
  "- 办公软件：能独立制作台账、活动简报和基础分析报表。\n- 项目协作：熟悉采购比价、供应商维护和跨部门需求跟进。\n- 语言能力：大学英语四级，可进行基础书面沟通。";
const personal = formatColumnBlock(
  "**姓　名**　林亦宁\n\n**学　历**　本科\n\n**现居地**　上海",
  "**求职意向**　行政专员\n\n**手　机**　138 0000 0000\n\n**邮　箱**　lin@example.com",
);

/** 保留蓝灰圆角原图的栏目顺序与页首信息网格。 */
export const blueTabs = `# 求职简历

PERSONAL RESUME · 行政专员

## 基本信息

${personal}

## 自我评价

${profile}

## 教育背景

${education}

## 工作经历

${experience}

## 职业技能

${skills}`;

/** 横线版以姓名和分组信息开头，长段经历仍走普通章节。 */
export const navyRule = `# 林亦宁

行政专员 · 上海

## 个人信息

${personal}

## 教育背景

${education}

## 实践经历

${experience}

## 技能与证书

${skills}

## 自我评价

${profile}`;

/** 中国语种侧栏各自保存实际栏目，技能条可在编辑器里继续改值。 */
const sidebar = `# 林亦宁

行政专员

## 联系方式

icon:location 上海

icon:phone 138 0000 0000

icon:email lin@example.com

## 基本资料

学历：本科

专业：工商管理

## 技能特长

${formatSkillProgress({ label: "办公软件", level: "熟练", value: 82 })}

${formatSkillProgress({ label: "项目协作", level: "熟练", value: 75 })}`;
const chapters = `## icon:user 个人简介

${profile}

## icon:education 教育背景

${education}

## icon:briefcase 工作经历

${experience}

## icon:award 技能与证书

${skills}`;

/** 纵向浅色侧栏和深色侧栏共用履历内容，颜色和分隔方式来自各自的 CSS。 */
export const sidebarResume = formatColumnBlock(sidebar, chapters);

/** 灰带简历保留居中页标题和填色分区。 */
export const greyBands = `# 个人简历

## 基本资料

${personal}

## 求职意向

行政专员 · 可在一个月内到岗

## 教育背景

${education}

## 工作经历

${experience}

## 专业技能

${skills}`;

/** 青绿色横幅先显示联系方式，正文栏按原图顺序排列。 */
export const greenHeader = `# 林亦宁

ADMINISTRATION · 个人简历

${contact}

上海 · 本科 · 工商管理

## icon:user 个人概况

${profile}

## icon:education 教育背景

${education}

## icon:briefcase 工作经历

${experience}

## icon:award 技能与证书

${skills}`;

const englishEducation = `### Willow University
BA in Business Administration · 2016–2020

Coursework in operations, financial reporting and project management.`;
const englishWork = `### Northline Studio · Operations Associate
2022 — Present

- Coordinate weekly planning and maintain the team's project tracker.
- Reorganized supplier records and shortened invoice follow-up time.
- Prepare monthly reports and document decisions for cross-functional teams.

### Riverbank Office · Administrative Assistant
2020 — 2022

- Scheduled client meetings and supported internal training sessions.
- Maintained the asset inventory and improved the onboarding checklist.`;
const englishProfile =
  "An operations associate interested in practical ways to improve scheduling, reporting and team coordination.";
const englishContacts =
  "icon:location Shanghai\n\nicon:phone +86 138 0000 0000\n\nicon:email alex@example.com";
const englishSkills =
  "- Reporting and documentation\n- Conference coordination\n- Supplier administration";

const englishMain = `## Education

${englishEducation}

## Work Experience

${englishWork}

## Training

### Business Communications Certificate
Willow Continuing Education · 2023

## Skills

${englishSkills}`;

/** 浅蓝左栏承载头像、个人简介与联系方式，右栏从教育经历开始。 */
export const englishPale = formatColumnBlock(
  `# Alex Lin

Operations Associate

## Contact

${englishContacts}

## About Me

${englishProfile}`,
  englishMain,
);

/** 黑白双栏把姓名放在通栏页首，再以竖线区分资料与经历。 */
export const englishSplit = `# Alex Lin

OPERATIONS ASSOCIATE

${formatColumnBlock(
  `## Qualifications

Bachelor of Arts

Business Administration

## Skills

${englishSkills}

## Contact

${englishContacts}`,
  englishMain,
)}`;

/** 灰色右栏保留独立的肖像和联系方式，阅读顺序与正文栏一致。 */
export const englishRight = formatColumnBlock(
  `## icon:user About Me

${englishProfile}

## icon:briefcase Work Experience

${englishWork}

## icon:education Education

${englishEducation}

## Skills

${formatSkillProgress({ label: "Reporting", level: "Advanced", value: 84 })}

${formatSkillProgress({ label: "Planning", level: "Proficient", value: 75 })}`,
  `# Alex Lin

Operations Associate

## Contact

${englishContacts}

## Skills

${englishSkills}`,
);

/** 文字型英文原图采用通栏姓名、联系方式和细分隔线。 */
export const englishPlain = `# Alex Lin

Shanghai · +86 138 0000 0000 · alex@example.com

## Profile

${englishProfile}

${englishMain}`;

/** 富表格写入平台原生跨行、跨列和列宽字段，单元格正文仍可用 Markdown。 */
export function formatImageTemplateTable(
  title: string,
  rows: ResumeTableCell[][],
) {
  return [
    "# " + title,
    "",
    "\`\`\`" + resumeTableLanguage,
    JSON.stringify(rows),
    "\`\`\`",
  ].join("\n");
}

/** 表格标签使用加粗，保留原图浅色表面。 */
function label(
  markdown: string,
  attrs: Omit<ResumeTableCell, "markdown"> = {},
): ResumeTableCell {
  return { markdown: `**${markdown}**`, verticalAlign: "middle", ...attrs };
}

/** 表格正文可通过单元格工具编辑或合并。 */
function cell(
  markdown: string,
  attrs: Omit<ResumeTableCell, "markdown"> = {},
): ResumeTableCell {
  return { markdown, ...attrs };
}

/** 真实五列信息区，证件照占四行，教育和经历各占一个合并正文格。 */
export const photoTable = formatImageTemplateTable("个人简历", [
  [
    label("姓　名", { colwidth: [90] }),
    cell("林亦宁", { colwidth: [185] }),
    label("出生年月", { colwidth: [90] }),
    cell("1998.05", { colwidth: [175] }),
    cell(
      '![示例证件照](/templates/sample-portrait.jpg "moge:image:v1:center:92|")',
      { rowspan: 4, colwidth: [118], verticalAlign: "middle" },
    ),
  ],
  [label("民　族"), cell("汉"), label("政治面貌"), cell("群众")],
  [label("电　话"), cell("138 0000 0000"), label("毕业院校"), cell("江城大学")],
  [label("邮　箱"), cell("lin@example.com"), label("学　历"), cell("本科")],
  [label("地　址"), cell("上海市", { colspan: 4 })],
  [label("求职意向"), cell("行政专员", { colspan: 4 })],
  [label("教育背景"), cell(education, { colspan: 4 })],
  [
    label("实习经历"),
    cell(
      "**星野商务服务 · 行政助理**\n\n- 整理合同和往来文件，维护资产和办公用品台账。\n- 协助组织来访接待、内部培训和会议。",
      { colspan: 4 },
    ),
  ],
  [
    label("校内实践"),
    cell(
      "**学院志愿服务队 · 活动负责人**\n\n- 组织校园开放日的咨询接待与现场引导。\n- 协调志愿者排班，汇总服务记录和活动反馈。",
      { colspan: 4 },
    ),
  ],
  [label("技能证书"), cell(skills, { colspan: 4 })],
  [label("自我评价"), cell(profile, { colspan: 4 })],
]);

/** 空白网格保留可填写的单元格和多次经历的行列。 */
export const blankTable = formatImageTemplateTable("个人简历", [
  [
    label("姓名", { colwidth: [95] }),
    cell("", { colwidth: [115] }),
    label("性别", { colwidth: [80] }),
    cell("", { colwidth: [100] }),
    label("出生年月", { colwidth: [105] }),
    cell("", { colwidth: [160] }),
  ],
  [
    label("学历"),
    cell(""),
    label("民族"),
    cell(""),
    label("联系电话"),
    cell(""),
  ],
  [label("毕业院校"), cell("", { colspan: 3 }), label("所学专业"), cell("")],
  [label("电子邮箱"), cell("", { colspan: 3 }), label("求职意向"), cell("")],
  [
    label("教育背景", { rowspan: 4 }),
    label("起止时间", { colspan: 2 }),
    label("学校名称", { colspan: 2 }),
    label("专业"),
  ],
  ...Array.from({ length: 3 }, () => [
    cell("", { colspan: 2 }),
    cell("", { colspan: 2 }),
    cell(""),
  ]),
  [
    label("工作经历", { rowspan: 4 }),
    label("起止时间", { colspan: 2 }),
    label("单位名称", { colspan: 2 }),
    label("岗位"),
  ],
  ...Array.from({ length: 3 }, () => [
    cell("", { colspan: 2 }),
    cell("", { colspan: 2 }),
    cell(""),
  ]),
  [label("技能证书", { rowspan: 3 }), cell("", { colspan: 5 })],
  ...Array.from({ length: 2 }, () => [cell("", { colspan: 5 })]),
  [label("自我评价", { rowspan: 4 }), cell("", { colspan: 5 })],
  ...Array.from({ length: 3 }, () => [cell("", { colspan: 5 })]),
]);

/** 淡绿原图分成短行资料和可填写的章节，横条跨越全部四列。 */
export const greenTable = formatImageTemplateTable("个人简历", [
  [
    label("个人信息", {
      colspan: 4,
      colwidth: [94, 236, 94, 236],
      background: "#dae3c9",
    }),
  ],
  [label("姓　名"), cell("林亦宁"), label("学　历"), cell("本科")],
  [
    label("电　话"),
    cell("138 0000 0000"),
    label("邮　箱"),
    cell("lin@example.com"),
  ],
  [label("现居地"), cell("上海市"), label("求职意向"), cell("行政专员")],
  [label("教育背景", { colspan: 4, background: "#dae3c9" })],
  [cell("江城大学 · 工商管理 · 本科", { colspan: 4 })],
  [label("工作经历", { colspan: 4, background: "#dae3c9" })],
  [cell("云合科技 · 行政专员", { colspan: 4 })],
  [label("项目经历", { colspan: 4, background: "#dae3c9" })],
  [cell("", { colspan: 4 })],
  [label("专业技能", { colspan: 4, background: "#dae3c9" })],
  [cell("", { colspan: 4 })],
  [label("荣誉证书", { colspan: 4, background: "#dae3c9" })],
  [cell("", { colspan: 4 })],
  [label("自我评价", { colspan: 4, background: "#dae3c9" })],
  [cell("", { colspan: 4 })],
]);

/** 路径样稿使用两组原生双栏，章节和示例履历在编辑器中可单独修改。 */
export const pathResume = `# 个人简历

PERSONAL RESUME

${formatColumnBlock(
  `## 自我评价 · PROFILE

关注视觉表达与信息设计，能把复杂内容整理成清晰、易读的页面。擅长品牌视觉、版式设计和活动物料，从概念草图到落地交付均可独立推进。

重视与业务和制作团队协作，善于整理反馈并快速迭代。`,
  `## 基本信息 · ABOUT

**姓　名**　林亦宁

**职　位**　视觉设计师

**城　市**　上海

**电　话**　138 0000 0000

**邮　箱**　lin@example.com`,
)}

${formatColumnBlock(
  `## 教育背景 · EDUCATION

### 江城大学 · 视觉传达设计

2016.09 — 2020.06 · 本科

主修品牌识别、信息设计和数字出版。毕业设计聚焦社区导视与公共信息的可读性。

### 交换学习 · 信息设计

2019.03 — 2019.06

完成展览导览和城市步行地图设计，参与跨专业工作坊。

## 获得荣誉 · HONORS

- 学院优秀毕业设计
- 校园文化节视觉设计一等奖
- 院系志愿服务项目优秀成员`,
  `## 工作经历 · EXPERIENCE

### 云合文化 · 视觉设计师

2022.07 — 至今

负责品牌活动的主视觉和物料系统。建立版式组件与交付规范，帮助团队保持线上、线下物料的一致性。

### 星野设计 · 设计助理

2020.07 — 2022.06

参与展览导视、宣传册和活动海报制作，负责排版、打样和印前检查。

### 社区展览导视

协助建立楼层标识和展区说明，整理易读字号与色彩的使用规则。`,
)}`;

/** Word 预览为空白的两份表单共用同一网格，示例内容按岗位分别填写。 */
function recoveredWordGrid(field: "language" | "finance") {
  const tinted = "#dce8f2";
  const head = (text: string, attrs: Omit<ResumeTableCell, "markdown"> = {}) =>
    label(text, { background: tinted, ...attrs });
  const wide = (text: string) => cell(text, { colspan: 6 });
  const firstWidth = [111, 161, 18, 96, 74, 46, 135];
  const language = field === "language";
  const photo =
    '![示例证件照](/templates/sample-portrait.jpg "moge:image:v1:center:96|")';
  return formatImageTemplateTable("个人简历", [
    [
      head("求职意向", { colwidth: [firstWidth[0]] }),
      cell(language ? "国际业务助理" : "财务助理", {
        colspan: 6,
        colwidth: firstWidth.slice(1),
      }),
    ],
    [
      head("姓　名"),
      cell("林亦宁"),
      head("出生年月", { colspan: 2 }),
      cell("1998.09", { colspan: 2 }),
      cell(photo, { rowspan: 4, verticalAlign: "middle" }),
    ],
    [
      head("学　历"),
      cell("本科"),
      head("现居城市", { colspan: 2 }),
      cell("上海", { colspan: 2 }),
    ],
    [
      head("专　业"),
      cell(language ? "商务英语" : "会计学"),
      head("求职状态", { colspan: 2 }),
      cell("可到岗", { colspan: 2 }),
    ],
    [
      head("邮　箱"),
      cell("lin@example.com"),
      head("电　话", { colspan: 2 }),
      cell("138 0000 0000", { colspan: 2 }),
    ],
    [head("教育经历"), wide("江城大学 · 本科")],
    [
      head(language ? "语言能力" : "专业培训", { rowspan: 4 }),
      cell("时间", { colspan: 2 }),
      cell(language ? "语种" : "项目", { colspan: 2 }),
      cell("水平", { colspan: 2 }),
    ],
    [
      cell("2021.09", { colspan: 2 }),
      cell(language ? "英语" : "财务报表", { colspan: 2 }),
      cell("熟练", { colspan: 2 }),
    ],
    [
      cell("2022.06", { colspan: 2 }),
      cell(language ? "日语" : "预算管理", { colspan: 2 }),
      cell("基础", { colspan: 2 }),
    ],
    [
      cell("2023.04", { colspan: 2 }),
      cell(language ? "西班牙语" : "会计实务", { colspan: 2 }),
      cell("入门", { colspan: 2 }),
    ],
    [
      head("技能证书"),
      wide(
        language
          ? "大学英语六级 · 熟悉商务书面沟通"
          : "初级会计专业技术资格 · 熟悉电子表格",
      ),
    ],
    [
      head("工作经历"),
      wide(
        language
          ? "**云合贸易 · 国际业务助理**\n\n负责客户来信、报价整理和跨部门交付联系。"
          : "**云合科技 · 财务助理**\n\n负责核对单据、维护费用台账和归档月度凭证。",
      ),
    ],
    [
      head("项目实践"),
      wide(
        language
          ? "维护产品术语表并整理双语邮件模板。"
          : "配合梳理成本科目，完善费用对账记录。",
      ),
    ],
    [
      head("实习经历"),
      wide(
        language
          ? "协助海外展会来宾接待和会后资料跟进。"
          : "协助核对采购、付款与发票信息。",
      ),
    ],
    [head("自我评价"), wide("做事有条理，重视沟通和资料准确性。")],
  ]);
}

/** 原始图片是空白时，通过 Word 纸面确认可编辑的行列与照片跨格。 */
export const languageWordGrid = recoveredWordGrid("language");

/** 同一表格结构的财务样稿，职业信息使用虚构内容。 */
export const financeWordGrid = recoveredWordGrid("finance");
