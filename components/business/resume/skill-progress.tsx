import type { CSSProperties, ReactNode } from "react";
import {
  skillProgressLevel,
  skillProgressStyle,
  skillProgressValueText,
  type SkillProgress,
} from "@/features/resume/markdown/skill-progress";

/** 在纸面、分享和导出排版中呈现技能名称、轨道和可选的等级说明。 */
export function ResumeSkillProgress({ skill, label, level }: {
  skill: SkillProgress;
  label?: ReactNode;
  level?: ReactNode;
}) {
  const description = skillProgressLevel(skill);
  const name = <div className="resume-skill-progress-label">{label ?? skill.label}</div>;
  return (
    <div className="resume-skill-progress" data-label-position={skill.labelPosition ?? "below"}
      style={skillProgressStyle(skill) as CSSProperties}>
      {name}
      <div className="resume-skill-progress-summary" data-has-level={!!description || undefined}>
          <span className="resume-skill-progress-track" role="meter" aria-label={skill.label}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={skill.value} aria-valuetext={skillProgressValueText(skill)}>
            <span className="resume-skill-progress-fill" style={{ width: `${skill.value}%` }} />
          </span>
        {description && <div className="resume-skill-progress-level">{level ?? description}</div>}
      </div>
    </div>
  );
}
