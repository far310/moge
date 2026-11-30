"use client";

import { AlignLeft, AudioLines, ChevronRight, Languages, ListEnd, MessageCircle, SmilePlus, Sparkles, SpellCheck, Text, WrapText } from "lucide-react";
import { inlineImprovements, inlineTones } from "@/features/editor/ai/inline-actions";
import { translationLanguages } from "@/features/resume/translation/translation";
import type { SelectionAction } from "./simple-inline-ai-target";
import { DropdownMenuItem, DropdownMenuPortal, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "./tiptap-ui-primitive/dropdown-menu";
import { useContext } from "react";
import { OverlayContainerContext } from "./hooks/use-overlay-container";

/** 选区浮条与右键共用改进命令，语气和目标语言交由菜单原语处理键盘导航及翻转。 */
export function SimpleImproveItems({ onSelect }: { onSelect: (action: SelectionAction) => void }) {
  const container = useContext(OverlayContainerContext) ?? undefined;
  const submenuClass = "simple-selection-dropdown simple-editor-context-menu simple-improve-submenu";
  return <>
    {/* 选区菜单优先提供直接调整现有文字的常用操作。 */}
    {([["polish", Sparkles], ["grammar", SpellCheck], ["shorten", AlignLeft]] as const)
      .map(([improvement, Icon]) => <DropdownMenuItem key={improvement} onSelect={() => onSelect({ improvement })}>
        <Icon />{inlineImprovements[improvement].label}
      </DropdownMenuItem>)}
    <DropdownMenuSub>
      <DropdownMenuSubTrigger><AudioLines />调整语气<ChevronRight className="simple-improve-chevron" /></DropdownMenuSubTrigger>
      <DropdownMenuPortal container={container}>
        <DropdownMenuSubContent className={submenuClass} sideOffset={4}>
          {(Object.keys(inlineTones) as (keyof typeof inlineTones)[]).map((tone) => <DropdownMenuItem key={tone}
            onSelect={() => onSelect({ improvement: "tone", tone })}>{inlineTones[tone]}</DropdownMenuItem>)}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
    {([
      ["expand", WrapText], ["simplify", Text], ["emoji", SmilePlus],
      ["custom", MessageCircle], ["complete", ListEnd], ["summarize", Text],
    ] as const).map(([improvement, Icon]) => <div key={improvement} role="presentation">
      {improvement === "custom" && <DropdownMenuSeparator />}
      <DropdownMenuItem onSelect={() => onSelect({ improvement })}><Icon />{inlineImprovements[improvement].label}</DropdownMenuItem>
    </div>)}
    <DropdownMenuSub>
      <DropdownMenuSubTrigger><Languages />翻译<ChevronRight className="simple-improve-chevron" /></DropdownMenuSubTrigger>
      <DropdownMenuPortal container={container}>
        <DropdownMenuSubContent className={submenuClass} sideOffset={4}>
          {translationLanguages.map((language) => <DropdownMenuItem key={language} onSelect={() => onSelect({ language })}>{language}</DropdownMenuItem>)}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  </>;
}
