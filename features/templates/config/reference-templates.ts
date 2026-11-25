import { defaultAppearance } from "@/features/resume/model/model";
import type { Appearance } from "@/types/business/resume/model";
import type { ResumeTemplate } from "@/types/business/templates/catalog";

import { formatSkillProgress } from "@/features/resume/markdown/skill-progress";

/** 参考图共用虚构履历，文字、段落和分栏可以在编辑器中独立修改。 */
const contact = "icon:phone 138 0000 0000　 icon:email lin@example.com";
const profile = "求职意向：行政专员　　意向城市：上海\n\n期望薪资：12k / 月　　入职时间：一个月内";
const details = "icon:user 28 岁\n\nicon:location 上海\n\nicon:briefcase 7 年经验\n\nicon:phone 138 0000 0000\n\nicon:email lin@example.com";
const education = `### 江城大学 · 工商管理 · 本科
2012.09 — 2016.07

**专业成绩**：GPA 3.66（专业前 5%）

**主修课程**：基础会计学、货币银行学、统计学、经济法概论、财务会计学、管理学与人力资源管理。具备扎实的专业基础，能将课堂知识应用于项目分析和组织协作。`;
const work = `### 云合科技 · 行政专员
2018.09 — 至今

- 负责日常办公运营，协调会议室和办公用品的采购、领用与维护。
- 跟进行政项目进展，协助组织部门活动，保障各项事务按计划完成。
- 整理合同和档案材料，推动电子化归档，提升跨部门查询和交接效率。
- 完成部门费用核对与报销，维护供应商台账，持续优化日常办事流程。

### 星野商务服务 · 行政助理
2016.09 — 2018.08

- 协助接待来访客户，负责会议安排，跟进差旅预订及相关费用结算。
- 负责办公资产日常盘点，更新固定资产记录，协调维修与更换安排。
- 建立会议与物资管理共享清单，及时向各部门同步更新与使用情况。
- 参与月度考勤汇总与部门数据整理，按时完成资料归档和流程检查。
- 协助筹办年会和新员工活动，跟踪物料和人员安排，复盘活动结果。
- 回应同事的行政服务需求，主动跟进未完成事项并反馈解决进度。`;
const skillSummary = "语言能力：大学英语四级，能阅读英文资料并进行基本沟通。\n\n计算机：熟练使用 Word、Excel、PowerPoint，能独立整理台账和报表。\n\n团队协作：能协调跨部门工作并跟进任务落地。";
/** 参考模板在左右布局中展示两个可编辑技能条。 */
const skillBars = `::: left
${formatSkillProgress({ label: "计算机", level: "精通", value: 95 })}
:::

::: right
${formatSkillProgress({ label: "英语", level: "良好", value: 65 })}
:::`;
const awards = "- 获部门优秀员工称号，认可其稳定的交付质量与跨部门协作能力。\n- 通过全国计算机等级考试，具备基础数据整理与文档管理能力。";
const about = "工作细致，重视及时沟通和反馈。能根据业务优先级合理安排事务，遇到临时变化时能及时调整并跟进结果。乐于学习新工具，曾通过整理共享清单减少重复查询，帮助团队提高日常协作效率。";

/** 同一段履历可按各张参考图的标题顺序编排，图标仍是可编辑节点。 */
function chapters(markers: "line" | "icon" | "campus" = "line", showAwards = true, showSkills = true) {
  const headings = {
    line: ["教育背景", "工作经历", "技能特长", "荣誉证书", "自我评价"],
    icon: ["icon:education 教育背景", "icon:briefcase 工作经历", "icon:code 技能特长", "icon:award 荣誉证书", "icon:user 自我评价"],
    campus: ["教育背景 · EDUCATION", "工作经历 · WORK", "技能特长 · SKILLS", "荣誉证书 · AWARDS", "自我评价 · ABOUT ME"],
  }[markers];
  const sections = [
    [headings[0], education],
    [headings[1], work],
    ...(showSkills ? [[headings[2], skillSummary + "\n\n" + skillBars]] : []),
    ...(showAwards ? [[headings[3], awards]] : []),
    [headings[4], about],
  ];
  return sections.map(([heading, body]) => `## ${heading}\n\n${body}`).join("\n\n");
}

/** 生成与工具栏双栏一致的 Markdown，使参考图侧栏可作为普通栏位拖动和编辑。 */
function columns(left: string, right: string) {
  return `::: columns\n::: column-left\n${left}\n::: column-right\n${right}\n::: end-columns`;
}

const studio = `# 朱莉

图形和网页设计师

::: columns
::: column-left
[WWW.ZHULI.COM](https://zhuli.com)

icon:location 丽水街97号 上海，中国

## 教育

### 上海计算机学院
2019

### 上海计算机学院
2022

### 上海计算机学院
2023

## 技能

Adobe Photoshop

Adobe Illustrator

HTML/CSS

WordPress

沟通

团队合作

创造力

领导
::: column-right
## 关于我

> 客户很重要，有了客户才会跟着客户。但与此同时，他们的发生也伴随着巨大的努力和痛苦。细究起来，任何人都不应该从事任何一种工作，除非他从中得到一些好处。不要在痛苦中，在训练中，在思考中被一根毛，被淫没有发生。

## 工作经验

### 高级网页设计师
**XYZ 机构**
2018 年 1 月 — 2021 年 1 月

客户很重要，有了客户才会跟着客户。但与此同时，他们的发生也伴随着巨大的努力和痛苦。

- 客户很重要，有了客户才会跟着客户
- 但与此同时，他们的发生也伴随着巨大的努力和痛苦
- 细究起来，任何人都不应该从事任何一种工作

### 高级平面设计师
**ABC公司**
2021 年 2 月 — 2022 年 2 月

客户很重要，有了客户才会跟着客户。但与此同时，他们的发生也伴随着巨大的努力和痛苦。

- 客户很重要，有了客户才会跟着客户
- 但与此同时，他们的发生也伴随着巨大的努力和痛苦
- 细究起来，任何人都不应该从事任何一种工作

### 自由网页设计师
**自有运营策略**
2022 年 — 3 月至今

客户很重要，有了客户才会跟着客户。但与此同时，他们的发生也伴随着巨大的努力和痛苦。

- 客户很重要，有了客户才会跟着客户
- 但与此同时，他们的发生也伴随着巨大的努力和痛苦
- 细究起来，任何人都不应该从事任何一种工作
::: end-columns`;

const consultant = `# 林程 · 实施顾问

## 求职意向

**期望职位**：实施顾问　　**工作经验**：四年

**学历**：本科　　**意向城市**：深圳

${contact}

## 个人优势

- 熟练使用 Oracle、SQL Server 和 MySQL，能编写复杂 SQL 并协助排查性能问题。
- 熟悉 Linux、Windows 服务部署与运维，能够独立完成实施环境的配置。
- 熟悉项目现场交付、需求沟通和用户培训，能跟进问题直至解决。
- 具备良好的文档编写能力，能按项目要求输出交付和验收资料。

## 工作经历

### 云合软件科技有限公司　　2022.11 — 至今

**实施工程师**　｜　企业软件 · 600 人

1. 负责项目现场硬件和软件的安装调试。
2. 配置业务系统、数据库和接口，验证系统集成流程。
3. 和用户确认界面与报表需求，协调开发团队完成交付。
4. 组织用户培训，编写操作说明与部署文档。
5. 跟踪项目上线与验收，协助现场问题定位和修复。

### 星野信息技术有限公司　　2020.07 — 2022.10

**实施工程师**　｜　软件开发 · 500 人

1. 协助实施企业管理系统，收集并整理用户反馈。
2. 维护测试与现场环境，检查配置及定时任务运行状态。
3. 参与实施计划、交付清单与验收报告的编写。`;

/** 样式映射到参考图 136–144，肖像使用可移动的系统证件照字段。 */
export const referenceTemplates: ResumeTemplate[] = [
  reference("gold-studio", "朱莉 · 图形和网页设计师", "图形和网页设计师", "设计创意", "双栏", "#f3c844", studio, { sidebarWidth: 70, fontSize: 10, pagePadding: 30 }),
  reference("formal-line", "商务细线 · 居中", "行政专员", "职能管理", "经典", "#33291d", `# 全民简历\n\n行政专员　 上海　 13k / 月　 一个月内到岗\n\n28 岁 · 上海 · 7 年经验\n\n${contact}\n\n${chapters()}`, { photoPosition: { x: 680, y: 31, unit: "px" }, photoScale: .78, photoScaleY: .72 }),
  reference("navy-sidebar", "藏蓝侧栏 · 深色", "行政专员", "职能管理", "双栏", "#254564", columns(`${details}\n\n${skillSummary}\n\n${skillBars}\n\n## 兴趣爱好\n\n` + "`登山` `旅游` `摄影`", `# 全民简历\n\n${profile}\n\n${chapters("icon", true, false)}`), { sidebarWidth: 71, photoPosition: { x: 58, y: 29, unit: "px" }, photoScale: 1.45, photoScaleY: 1.13 }),
  reference("blue-card", "冰蓝卡片 · 浅色", "行政专员", "职能管理", "经典", "#396f9b", `# 全民简历\n\n**行政专员　 上海　 13k / 月　 一个月内到岗**\n\n28 岁 · 上海 · 7 年经验　 ${contact}\n\n${chapters("icon")}`, { photoPosition: { x: 648, y: 46, unit: "px" }, photoScale: 1.12, photoScaleY: .9 }),
  reference("campus-pop", "奶黄撞色 · 校园", "实习生", "应届校招", "一页纸", "#3575b8", `# 全民简历\n\n**求职意向**：行政实习生\n\n` + "`应届` `本科` `城市：上海`" + `\n\n${contact}\n\n${chapters("campus", false)}`, { paperColor: "#fbf9ed", photoPosition: { x: 34, y: 31, unit: "px" }, photoScale: 1.18, photoScaleY: 1.02 }),
  reference("green-story", "草木手账 · 清新", "行政专员", "职能管理", "一页纸", "#4b8d73", `# 全民简历\n\n**求职意向**：行政专员\n\n` + "`28 岁` `上海` `7 年经验`" + `\n\n${contact}\n\n${chapters("icon", false)}`, { paperColor: "#fbfbef", photoPosition: { x: 41, y: 27, unit: "px" }, photoScale: 1.36, photoScaleY: 1.02 }),
  reference("ribbon-sidebar", "蓝旗侧栏 · 双栏", "行政专员", "职能管理", "双栏", "#2d698e", columns(`# 全民简历\n\n${details}\n\n## 技能特长\n\n${skillSummary}\n\n${skillBars}`, `## icon:briefcase 求职意向\n\n${profile}\n\n${chapters("icon", true, false)}\n\n## icon:heart 兴趣爱好\n\n` + "`登山` `旅游` `摄影`"), { sidebarWidth: 70, photoPosition: { x: 59, y: 39, unit: "px" }, photoScale: 1.35, photoScaleY: 1.04 }),
  reference("ink-ribbon", "墨黑旗标 · 单栏", "行政专员", "职能管理", "经典", "#252525", `# 全民简历\n\n${columns("icon:user 28 岁\n\nicon:location 上海\n\nicon:phone 138 0000 0000", "icon:user 本科\n\nicon:briefcase 7 年经验\n\nicon:email lin@example.com")}\n\n## icon:briefcase 求职意向\n\n${profile}\n\n${chapters("icon")}`, { photoPosition: { x: 676, y: 57, unit: "px" }, photoScale: .87, photoScaleY: .76 }),
  reference("consultant", "灰条履历 · 实施顾问", "实施顾问", "开发工程", "经典", "#242424", consultant, { fontSize: 13, pagePadding: 38 }),
];

/** 通过现有发布外观携带预设；证件照位置仍可通过纸面工具编辑。 */
function reference(
  paperVariant: NonNullable<Appearance["paperVariant"]>, name: string, role: string, category: string,
  style: string, color: string, markdown: string, overrides: Partial<Appearance>,
): ResumeTemplate {
  const theme = "moge";
  return {
    id: `reference-${paperVariant}`, name, role, category, style, theme, color, markdown,
    description: `适合${role}的${style}简历，可编辑内容和版式。`,
    publishedAppearance: {
      ...defaultAppearance, theme, layout: "classic", paperVariant, color, pagePadding: 30, fontSize: 12,
      lineHeight: 1.5, photo: overrides.photoPosition ? "/templates/sample-portrait.jpg" : "",
      ...overrides,
    },
  };
}
