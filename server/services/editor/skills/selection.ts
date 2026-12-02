import type { InlineImprovement } from "@/features/editor/ai/inline-actions";
import { polishSkill } from "./polish";
import { grammarSkill } from "./grammar";
import { expandSkill } from "./expand";
import { shortenSkill } from "./shorten";
import { simplifySkill } from "./simplify";
import { emojiSkill } from "./emoji";
import { completeSkill } from "./complete";
import { summarizeSkill } from "./summarize";
import { toneSkill } from "./tone";
import { customSkill } from "./custom";

/** 选区操作与服务端 Skill 的一一映射，新增操作时必须提供对应规则。 */
export const selectionSkills = {
  polish: polishSkill,
  grammar: grammarSkill,
  expand: expandSkill,
  shorten: shortenSkill,
  simplify: simplifySkill,
  emoji: emojiSkill,
  complete: completeSkill,
  summarize: summarizeSkill,
  tone: toneSkill,
  custom: customSkill,
} satisfies Record<InlineImprovement, readonly string[]>;
