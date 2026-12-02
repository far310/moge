"use client";

import { memo } from "react";
import { getTimelineLane, getTimelinePath, getTimelinePoint } from "@/features/resume/rendering/curve-timeline";
import { getTemplateComposition } from "@/features/templates/config/template-compositions";
import { getIllustratedPrint } from "@/features/templates/config/illustrated-prints";
import { sampleTemplateMotto } from "@/features/templates/config/template-art-catalog";
import { getSpatialComposition, getSpatialSlots, type spatialCompositions } from "@/features/templates/config/spatial-compositions";
import { createArtDirectionGraphic, createArtDirectionStyles, templateArtDirections, type TemplateArtDirection } from "@/features/templates/config/design-directions";
import type { TemplateGenerationRequest } from "@/features/templates/config/generation";

/** 用正式纸面的双侧留白与曲线算法绘制静态样张，阶段保持独立可读。 */
function createTimelineSpecimen(english: boolean, start: number, accent: string, paper: string) {
  const stages = english ? [
    ["2014–2018", "Visual communication", "Studied typography and information design at Jiangcheng University."],
    ["2018–2022", "Product designer", "Designed review tools at Yuan Studio and mapped the handoff between design and engineering."],
    ["2022–2024", "Design lead", "Piloted a shared component library with three product teams."],
    ["2025–2026", "Design systems", "Expanded the library to six teams and cut review time by 32%."],
  ] : [
    ["2014–2018", "江城大学 · 视觉传达", "主修信息设计与字体排印，毕业项目聚焦公共导视。"],
    ["2018–2022", "原点工作室 · 产品设计师", "负责协作工具的交互设计，梳理设计评审到研发交付的流程。"],
    ["2022–2024", "设计负责人 · 组件库试点", "与三个产品团队试点共享组件库，建立版本评审机制。"],
    ["2025–2026", "跨团队设计系统", "将组件规范推广到六个团队，评审耗时缩短 32%。"],
  ];
  const points = stages.map((_, index) => {
    const lane = getTimelineLane(index, 794, 48);
    return getTimelinePoint(lane.x, start + index * 190, lane.width, 794);
  });
  const path = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;inset:0" width="794" height="1123" fill="none" stroke="${accent}" stroke-width="3">
    <path d="${getTimelinePath(points)}"/><g fill="${paper}">${points.map(p => `<circle cx="${p.x}" cy="${p.y}" r="5"/>`).join("")}</g></svg>`;
  return path + stages.map(([date, title, detail], index) => {
    const lane = getTimelineLane(index, 794, 48);
    return `<section class="resume-section" style="position:absolute;left:${lane.x}px;top:${start + index * 190}px;width:${lane.width}px"><h2 style="margin-top:0">${date}</h2><h3>${title}</h3><p>${detail}</p></section>`;
  }).join("");
}

/** 空间样张采用编译器的同一轨道、沟槽与错位值，网格行高由样张文本自然撑开。 */
function createSpatialSpecimen(direction: keyof typeof spatialCompositions, english: boolean, start: number) {
  const content = english ? {
    context: ["Problem", "Design reviews", "Comments across six teams could rarely be traced to a specific draft."],
    project: ["Selected work", "One review workspace", "Led the redesign of a workspace that links feedback, versions and approvals."],
    method: ["Method", "Task observation", "Observed eight designers completing the same handoff task."],
    decision: ["Design decision", "Traceable feedback", "Linked each comment to its original version and named the next reviewer."],
    result: ["Outcome", "60% → 79%", "Task completion across two rounds of usability testing."],
    work: ["Experience", "Yuan Studio", "2022–2026 · Led collaboration design and coordinated delivery with six teams."],
    study: ["Education", "Visual communication", "2014–2018 · Jiangcheng University."],
  } : {
    context: ["项目起点", "评审反馈难回溯", "六个产品团队各自维护评审记录，设计师很难找到反馈所指的稿件。"],
    project: ["代表项目", "协作评审工作台", "主导评审工作台改版，把反馈、版本和交付记录集中到同一份设计稿。"],
    method: ["研究方法", "跟随任务观察", "邀请八位设计师重走交付流程，记录交接中断的位置。"],
    decision: ["关键决策", "让批注关联版本", "为反馈保留原始稿件版本，同时标明负责下一步操作的评审人。"],
    result: ["验证结果", "60% → 79%", "两轮可用性测试中，核心任务完成率的变化。"],
    work: ["工作经历", "原点设计工作室", "2022–2026 · 负责协作产品的体验设计，与六个业务团队推进上线。"],
    study: ["教育背景", "视觉传达设计", "2014–2018 · 江城大学。"],
  };
  const sequence: Record<typeof direction, (keyof typeof content)[]> = {
    recordSleeve: ["project", "method", "result", "work"],
    // 同一份样例按海报的主贴、对照校样、票根或节目幕次排序。
    stickerSheet: ["project", "result", "method", "decision", "work"], diagonalPress: ["context", "decision", "work"],
    playbill: ["project", "decision", "result", "work"], risoDuotone: ["context", "result", "decision", "work"],
    stubPoster: ["method", "project", "work"], steppedDeco: ["result", "method", "decision", "work"],
    staircase: ["study", "work", "project", "result"], triptych: ["context", "decision", "result", "work"],
    frontPage: ["project", "decision", "method", "work"], crossWeave: ["project", "result", "method", "work"],
    hourglass: ["work", "project", "result", "decision"], sideCaption: ["result", "project", "work"],
    fanFold: ["context", "decision", "result", "work", "method"], centralAxis: ["result", "method", "decision", "project"],
    ledgerStrip: ["context", "result", "work", "method", "decision", "study"], cantilever: ["project", "decision", "result", "work"],
  };
  const chapters = sequence[direction];
  const slots = getSpatialSlots(getSpatialComposition(direction)!, chapters.length, 794, 48);
  return `<div style="position:absolute;top:${start}px;left:48px;width:698px;display:grid;grid-template-columns:100%;row-gap:32px">${chapters.map((key, index) => {
    const { row, x, width, drop } = slots[index];
    const [label, title, detail] = content[key];
    return `<section class="resume-section" style="grid-area:${row + 1} / 1;align-self:start;margin:${drop}px 0 0 ${x - 48}px;width:${width}px"><h2 style="margin-top:0">${label}</h2><h3>${title}</h3><p style="font-size:16px;line-height:1.55">${detail}</p></section>`;
  }).join("")}</div>`;
}

/** 同一人物的履历用不同构图排版，缩略图取自同一张样纸。所有插值来自内置目录与静态文案。 */
function createSpecimen(direction: TemplateArtDirection, english: boolean, layout: TemplateGenerationRequest["layout"], cropped = false, continuation = false) {
  const style = templateArtDirections[direction];
  const composition = getTemplateComposition(direction);
  const selectedLayout = layout === "auto" ? composition.layout : layout;
  const curved = composition.kind === "curveTimeline" && selectedLayout === "free";
  const columns = selectedLayout !== "single";
  const sideFirst = composition.kind === "index";
  const graphic = createArtDirectionGraphic(direction, style.accent)?.replace("<svg ", "<svg class='edge' ");
  // SVG 图片模式禁止嵌套网络请求，在纸样中直接嵌入与正式 PNG 相同的透明印版。
  const print = getIllustratedPrint(direction);
  const headerArt = print ? `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 240 160" style="position:absolute;right:12px;top:50%;width:195px;max-height:100%;transform:translateY(-50%)">${print}</svg>` : "";
  const experience = `<section><h2>${english ? "Experience" : "工作经历"}</h2><h3>${english ? "Senior Product Designer" : "资深产品设计师"}</h3>
    <p class="detail">${english ? "Yuan Studio" : "原点设计工作室"} · 2022—2026</p>
    <p>${english ? "Led research and design for a collaborative workspace used by six product teams." : "负责协作工作台的研究与设计，为六个产品团队建立统一的组件规范。"}</p></section>`;
  const project = `<section><h2>${english ? "Selected project" : "代表项目"}</h2><h3>${english ? "Design system" : "设计系统升级"}</h3>
    <p class="detail">${english ? "Design lead" : "设计负责人"} · 2025</p><p>${english ? "Rebuilt the review flow and tested the changes with eight designers." : "梳理评审流程，与八位设计师完成两轮任务验证，重新设计反馈与交付环节。"}</p></section>`;
  const metric = composition.kind === "ledger"
    ? `<table><thead><tr><th>${english ? "Task completion" : "任务完成率"}</th><th>2024</th><th>2025</th></tr></thead><tbody><tr><td>${english ? "Design review" : "设计评审"}</td><td>60%</td><td>79%</td></tr></tbody></table>`
    : `<article><h4>+32%</h4><p>${english ? "Increase in task completion" : "关键任务完成率提升"}</p></article>`;
  const result = `<section><h2>${english ? "Impact" : "项目成效"}</h2>${metric}</section>`;
  const notes = `<section><h2>${english ? "Methods" : "工作方法"}</h2><p>${english ? "User interviews · Task analysis · Usability testing" : "用户访谈 · 任务分析 · 可用性测试"}</p>
    <h2>${english ? "Education" : "教育背景"}</h2><h3>${english ? "Visual Communication" : "视觉传达设计"}</h3><p class="detail">2014—2018</p></section>`;
  // 新构图沿用同一设计系统案例，通过可编辑的条目、表格或批注改变阅读顺序。
  const milestones = english
    ? [["2022", "Mapped the review workflow"], ["2024", "Piloted a shared review template"], ["2025", "Rolled it out across six teams"]]
    : [["2022", "梳理评审流程"], ["2024", "试点统一评审模板"], ["2025", "推广到六个产品团队"]];
  const timeline = `<section><h2>${english ? "Milestones" : "任职里程碑"}</h2>${milestones.map(([date, title]) =>
    `<h3>${date}</h3><p>${title}</p>`).join("")}</section>`;
  const frames = english
    ? [["01 · Observe", "Eight designers retrace the feedback loop."], ["02 · Revise", "Anchor each comment to a design version."], ["03 · Verify", "Repeat the task and compare completion rates."]]
    : [["01 · 观察", "请八位设计师重走评审流程，记录反馈断点。"], ["02 · 改稿", "让每条反馈直接关联设计版本，明确下一步动作。"], ["03 · 验证", "复测同一组任务，比较两轮完成率。"]];
  const storyboard = `<section><h2>${english ? "Project sequence" : "项目分镜"}</h2>${frames.map(([title, action]) =>
    `<h3>${title}</h3><p>${action}</p>`).join("")}</section>`;
  const beforeAfter = `<section><h2>${english ? "Review workflow" : "评审流程对照"}</h2><table><thead><tr><th>${english ? "Before" : "原流程"}</th><th>${english ? "After" : "改版后"}</th></tr></thead><tbody>
    <tr><td>${english ? "Feedback across chat threads" : "反馈散落在群聊"}</td><td>${english ? "Comments on each version" : "反馈关联具体版本"}</td></tr>
    <tr><td>${english ? "60% task completion" : "任务完成率 60%"}</td><td>${english ? "79% task completion" : "任务完成率 79%"}</td></tr></tbody></table></section>`;
  const matrix = `<section><h2>${english ? "Design decision" : "方案取舍"}</h2><table><thead><tr><th>${english ? "Criteria" : "比较维度"}</th><th>${english ? "Chat" : "群聊反馈"}</th><th>${english ? "Annotations" : "版本批注"}</th></tr></thead><tbody>
    <tr><td>${english ? "Traceability" : "回溯依据"}</td><td>${english ? "Search messages" : "搜索消息"}</td><td>${english ? "Linked draft" : "定位原稿"}</td></tr>
    <tr><td>${english ? "Setup" : "启动成本"}</td><td>${english ? "Existing tool" : "即开即用"}</td><td>${english ? "Import draft" : "导入原稿"}</td></tr></tbody></table></section>`;
  const note = `<blockquote>${english ? "The missing context was the draft version, not the number of comments." : "访谈中最难还原的是反馈所指的稿件版本。由此确定批注需要跟随原稿。"}</blockquote>`;
  const specialBodies: Partial<Record<typeof composition.kind, string>> = {
    curveTimeline: timeline + project + result, timeline: timeline + project + result, storyboard: storyboard + result + experience,
    diptych: beforeAfter + project + experience, matrix: matrix + project + result + experience,
    scorecard: result + beforeAfter + experience, marginalia: project + note + result + experience,
  };
  const main = specialBodies[composition.kind] ?? (composition.lead === "经历" ? experience + project + result
    : composition.lead === "成果" ? result + project + experience : project + result + experience);
  // 摘要双栏下直接接通栏经历和首个项目，续页样张接着展开验证过程。
  const coverEvidence = `<section><h2>${english ? "Profile" : "职业简介"}</h2><p>${english
    ? "Product designer working across research, interface systems and design operations for six teams."
    : "产品设计师，负责六个产品团队的协作工具与设计系统，专长是用户研究与评审流程设计。"}</p></section>`;
  const primary = selectedLayout === "splitCover" ? coverEvidence : main;
  // 样张与生成稿使用相同的顺序：字标气泡先排，姓名与职业信息随后出现。
  const motto = style.style === "motto" ? `<blockquote><p>${sampleTemplateMotto(english)}</p></blockquote>` : "";
  const groupedBody = columns
    ? `<div class="columns"><div>${sideFirst ? notes : primary}</div><div>${sideFirst ? primary : notes}</div></div>`
    : main + notes;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="sheet" viewBox="0 0 794 ${cropped ? 540 : 1123}"><foreignObject width="794" height="1123">
    <div xmlns="http://www.w3.org/1999/xhtml" class="sample-page">
    <style>
      * { box-sizing: border-box; }
      .sample-page { position: relative; height: 1123px; padding: 48px; font: 20px/1.6 system-ui,sans-serif; color: ${style.ink}; background: ${style.paper}; }
      .edge { position: absolute; inset: 0; width: 100%; height: 100%; }
      .resume-section { position: relative; }
      ${createArtDirectionStyles(direction, style.accent, false, english, true)}
      ${print ? ".sample-page .resume-section:has(h1) { background-image: none; }" : ""}
      .sample-page h2 { font-size: 18px; } .sample-page h3 { font-size: 21px; }
      .sample-page .detail { color: ${style.muted}; font: 15px/1.5 system-ui,sans-serif; }
      .sample-page .resume-section p strong { font-size: 21px; }
      .columns { display: grid; grid-template-columns: ${sideFirst ? "1fr 2.2fr" : "2.2fr 1fr"}; gap: 30px; }
      table { width: 100%; border-collapse: collapse; } .sample-page td, .sample-page th { font-size: 17px; }
    </style>${graphic ?? ""}
      ${continuation ? "" : `${direction === "mottoStripe" ? `<div class="resume-section">${motto}</div>` : ""}<div class="resume-section">${headerArt}<h1>${english ? "Yu Lin" : "林予"}</h1>
        <p><strong>${english ? "Product Designer" : "产品设计师"}</strong></p><p>Shanghai · yu.lin@example.com</p>
        ${direction === "mottoStripe" ? "" : motto}</div>`}
      ${continuation ? `<div class="resume-section">${beforeAfter + storyboard + result}</div>` : curved ? createTimelineSpecimen(english, style.contentTop, style.accent, style.paper)
        : selectedLayout === "free" && getSpatialComposition(direction) ? createSpatialSpecimen(direction as keyof typeof spatialCompositions, english, style.contentTop)
        : `<div class="resume-section">${groupedBody}${selectedLayout === "splitCover" ? experience + project : ""}</div>`}
    </div></foreignObject></svg>`;
}

/** 用同一纸样的上半页生成不执行脚本的独立缩略图，显示真实版头与首章。 */
export function createStyleThumbnail(direction: TemplateArtDirection) {
  return "data:image/svg+xml," + encodeURIComponent(createSpecimen(direction, false, "auto", true));
}

/** 以 A4 比例呈现所选方向的字体、版头和证据顺序，手选布局优先。 */
export const TemplateStyleSpecimen = memo(function TemplateStyleSpecimen({ direction, language, layout, continuation = false }: {
  direction: TemplateArtDirection;
  language: "zh-CN" | "en";
  layout: TemplateGenerationRequest["layout"];
  /** 双栏首页后的独立通栏案例页。 */
  continuation?: boolean;
}) {
  const sheet = createSpecimen(direction, language === "en", layout, false, continuation);
  const document = `<!doctype html><html lang="${language}"><meta charset="utf-8"><style>html,body,.sheet{width:100%;height:100%;margin:0;display:block;overflow:hidden}</style><body>${sheet}</body></html>`;
  return <iframe className="template-generation-sample" title="风格排版示意" sandbox="" srcDoc={document} inert tabIndex={-1} />;
});
