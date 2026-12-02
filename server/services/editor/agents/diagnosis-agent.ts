import { diagnoseSkill } from "../skills/diagnose";
import type { EditorAgentPlan } from "./types";

/** 诊断 Agent 只生成评审报告，报告由调用方展示。 */
export function planDiagnosis(): EditorAgentPlan {
  return { instructions: diagnoseSkill };
}
