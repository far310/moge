import { defaultAppearance } from "@/features/resume/model/model";
import { themes } from "@/features/resume/config/themes";
import { findColumnBlocks } from "@/features/resume/markdown/columns";
import { layoutRowFallbackKey } from "@/features/resume/markdown/section-column";
import { getSectionPlacementKeys } from "@/features/resume/rendering/section-position";
import { getResumeOutline } from "@/features/resume/model/resume-sections";
import type { Appearance } from "@/types/business/resume/model";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import type { GeneratedResumeTemplate } from "./generation";

/** 读取已发布纸面，旧模板在缺少外观快照时仍可按关联主题还原。 */
export function publishedTemplateAppearance(template: ResumeTemplate): Appearance {
  return template.publishedAppearance ?? {
    ...defaultAppearance,
    theme: template.theme,
    layout: template.publishedTheme?.style ?? themes.find(({ id }) => id === template.theme)?.style,
    sidebarWidth: template.sidebarWidth,
    css: template.publishedTheme?.css ?? "",
    color: template.color,
    fit: template.style === "一页纸",
  };
}

/** 仅整页双栏样例定义侧栏，页眉或正文中的局部双栏不参与自动布局。 */
function publishedTemplateSidebar(template: ResumeTemplate, design: Appearance): "left" | "right" | null {
  if (design.templateSidebar !== undefined) return design.templateSidebar;
  if (design.sidebarWidth === undefined) return null;
  const [columns] = findColumnBlocks(template.markdown);
  if (columns?.kind !== "two" || template.markdown.slice(0, columns.start).trim()
    || template.markdown.slice(columns.end).trim()) return null;
  return design.sidebarWidth >= 50 ? "left" : "right";
}

/** 按已保存的模板来源恢复标记，旧稿只在纸面特征唯一匹配时识别。 */
export function findAppliedTemplate(appearance: Appearance, catalog: readonly ResumeTemplate[]) {
  if (appearance.appliedTemplate !== undefined) return appearance.appliedTemplate;
  if (!appearance.layout && !appearance.paperVariant && !appearance.baseCss && !appearance.css) return null;
  const matches = catalog.filter((template) => {
    const design = publishedTemplateAppearance(template);
    if (appearance.paperVariant) return appearance.paperVariant === design.paperVariant;
    if (design.paperVariant) return false;
    if (appearance.baseCss || appearance.css) {
      return (appearance.baseCss || "") === (design.baseCss || "") && appearance.css === design.css;
    }
    return appearance.layout === design.layout && appearance.theme === design.theme
      && appearance.color === design.color && !design.baseCss && !design.css;
  });
  return matches.length === 1 ? { id: matches[0].id, name: matches[0].name } : null;
}

/** 应用新纸面并保留原稿素材，旧章节的绝对位置随旧版式留在历史版本里。 */
export function applyPublishedTemplateAppearance(current: Appearance, template: ResumeTemplate): Appearance {
  const design = publishedTemplateAppearance(template);
  return applyTemplatePaper(current, {
    ...design,
    templateSidebar: publishedTemplateSidebar(template, design),
    appliedTemplate: { id: template.id, name: template.name },
  });
}

/** 将生成的纸面映射到当前正文，按章节次序复用自由摆位并保留原稿照片。 */
export function applyGeneratedTemplateAppearance(current: Appearance, markdown: string, template: GeneratedResumeTemplate): Appearance {
  const design = template.appearance;
  const columns = findColumnBlocks(template.markdown).find(({ kind }) => kind === "two");
  // 分栏后仍有通栏正文的样例只应用纸面样式，保留原稿的章节流排。
  const wholeBodyColumns = columns && !template.markdown.slice(columns.end).trim();
  const next = applyTemplatePaper(current, {
    ...design,
    // 手动分栏仍由正文负责。普通章节可使用生成稿的宽窄栏配置。
    templateSidebar: wholeBodyColumns ? ((design.sidebarWidth ?? 50) >= 50 ? "left" : "right") : null,
    appliedTemplate: { id: "ai:" + template.name, name: template.name },
  });
  return {
    ...next,
    sectionPositions: remapGeneratedPositions(markdown, template),
    paperBackground: design.paperBackground ?? current.paperBackground,
    paperBackgroundStyle: design.paperBackground ? design.paperBackgroundStyle : current.paperBackgroundStyle,
    paperDecorations: design.paperDecorations?.length ? design.paperDecorations : current.paperDecorations,
  };
}

/** 将完整自由布局的坐标按章迁移。原稿有独立栏位或超出槽位时整稿自然流排，避免部分章节悬浮压住正文。 */
function remapGeneratedPositions(markdown: string, template: GeneratedResumeTemplate): Appearance["sectionPositions"] {
  const positions = template.appearance.sectionPositions;
  if (!positions || findColumnBlocks(markdown).length) return;
  const original = getResumeOutline(markdown).filter(({ level }) => level === 2);
  const generated = getResumeOutline(template.markdown).filter(({ level }) => level === 2);
  if (!original.length || original.length > generated.length || original.some(({ sidebar }) => sidebar)) return;
  const originalKeys = getSectionPlacementKeys(markdown);
  const generatedKeys = getSectionPlacementKeys(template.markdown);
  const mapped: NonNullable<Appearance["sectionPositions"]> = {};
  for (const [index, { start }] of original.entries()) {
    const key = originalKeys.get(start);
    const slot = generatedKeys.get(generated[index].start);
    if (key === undefined || slot === undefined || !positions[slot]) return;
    mapped[key] = positions[slot];
  }
  return mapped;
}

/** 同步可切换的纸面字段，保留原稿照片和局部左右布局的比例。 */
function applyTemplatePaper(current: Appearance, design: Appearance): Appearance {
  const previousLeft = 100 - (current.sidebarWidth ?? 50);
  // 模板栏宽负责整页，未独立调宽的局部左右布局继续使用原来的比例。
  const columnWidths = current.sidebarWidth === design.sidebarWidth
    ? current.columnWidths
    : { [layoutRowFallbackKey]: previousLeft, ...current.columnWidths };
  return {
    ...design,
    // 云端逐字段写入，缺省的样式字段也须提交，才能清掉上一个模板的声明。
    baseCss: design.baseCss,
    layout: design.layout,
    paperVariant: design.paperVariant,
    sidebarWidth: design.sidebarWidth,
    breakAfterOpeningColumns: design.breakAfterOpeningColumns,
    templateBaseStyle: design.templateBaseStyle,
    // 应用另一份模板后，下一次切换应从新纸面暂存自定义样式。
    customBaseAppearance: undefined,
    collectionId: current.collectionId,
    collectionPrimary: current.collectionPrimary,
    collectionPhotos: current.collectionPhotos,
    columnWidths,
    sectionPositions: undefined,
    photo: current.photo,
    // 证件照换到新模板预留的位置，避免使用旧纸张坐标盖住正文。
    photoPosition: design.photoPosition,
    photoScale: design.photoScale,
    photoScaleY: design.photoScaleY,
    photoTransform: current.photoTransform,
    photoLocked: current.photoLocked,
    paperBackground: current.paperBackground ?? design.paperBackground,
    paperBackgroundStyle: current.paperBackground ? current.paperBackgroundStyle : design.paperBackgroundStyle,
    paperDecorations: current.paperDecorations?.length ? current.paperDecorations : design.paperDecorations,
  };
}
