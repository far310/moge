import { defaultAppearance } from "@/features/resume/model/model";
import { themes } from "@/features/resume/config/themes";
import type { Appearance } from "@/types/business/resume/model";
import type { ResumeTemplate } from "@/types/business/templates/catalog";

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

/** 应用版式时保留原稿的素材和依赖正文位置的布局记录，不复制模板的示例数据。 */
export function applyPublishedTemplateAppearance(current: Appearance, template: ResumeTemplate): Appearance {
  const design = publishedTemplateAppearance(template);
  return {
    ...design,
    // 云端逐字段写入，缺省的样式字段也须提交，才能清掉上一个模板的声明。
    baseCss: design.baseCss,
    layout: design.layout,
    paperVariant: design.paperVariant,
    sidebarWidth: design.sidebarWidth,
    templateBaseStyle: design.templateBaseStyle,
    // 应用另一份模板后，下一次切换应从新纸面暂存自定义样式。
    customBaseAppearance: undefined,
    collectionId: current.collectionId,
    collectionPrimary: current.collectionPrimary,
    collectionPhotos: current.collectionPhotos,
    columnWidths: current.columnWidths,
    sectionPositions: current.sectionPositions,
    photo: current.photo,
    photoPosition: current.photoPosition,
    photoScale: current.photoScale,
    photoScaleY: current.photoScaleY,
    photoTransform: current.photoTransform,
    photoLocked: current.photoLocked,
    paperBackground: current.paperBackground ?? design.paperBackground,
    paperBackgroundStyle: current.paperBackground ? current.paperBackgroundStyle : design.paperBackgroundStyle,
    paperDecorations: current.paperDecorations?.length ? current.paperDecorations : design.paperDecorations,
  };
}
