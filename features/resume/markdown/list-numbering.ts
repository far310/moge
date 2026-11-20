/** HTML 有序列表支持的编号，数字样式继续使用标准 Markdown。 */
export const resumeNumbering = [
  { value: "1", label: "1. 2. 3.", style: "decimal" },
  { value: "A", label: "A. B. C.", style: "upper-alpha" },
  { value: "a", label: "a. b. c.", style: "lower-alpha" },
  { value: "I", label: "I. II. III.", style: "upper-roman" },
  { value: "i", label: "i. ii. iii.", style: "lower-roman" },
] as const;

/** 只认项目在首个列表项中写出的样式提示，不启用原始 HTML。 */
export const resumeListHint = /^<span data-resume-list="([AaIi])">$/;
