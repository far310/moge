/** 局部字体与纸张默认字体共用固定映射；原稿只存标识，不接受任意 CSS。 */
export const resumeTextFonts = [
  { id: "sans", label: "无衬线", family: '"PingFang SC", "Microsoft YaHei", sans-serif' },
  { id: "serif", label: "衬线", family: 'Georgia, "Songti SC", serif' },
  { id: "mono", label: "等宽", family: '"SFMono-Regular", Consolas, monospace' },
] as const;

/** 从白名单读取字体；无匹配时继承正文默认字族。 */
export function readResumeFont(id: unknown) {
  return resumeTextFonts.find((font) => font.id === id);
}

/** 预览仅识别编辑器写出的局部字体起始标签。 */
export function readResumeFontTag(value: string) {
  return readResumeFont(/^<span data-resume-font="([a-z]+)">$/.exec(value)?.[1]);
}
