export interface Issue {
  text: string;
  suggestion: string;
  reason: string;
  index: number;
}
const rules = [
  ["熟练撑握", "熟练掌握", "常见错别字"],
  ["负者", "负责", "常见错别字"],
  ["参与了了", "参与了", "重复用词"],
  ["Javascript", "JavaScript", "技术名词大小写"],
  ["Typescript", "TypeScript", "技术名词大小写"],
  ["Github", "GitHub", "技术名词大小写"],
  ["Mysql", "MySQL", "技术名词大小写"],
  ["Reactjs", "React", "技术名词写法"],
  ["的的", "的", "重复用词"],
];
export function checkMarkdown(markdown: string): Issue[] {
  const issues: Issue[] = [];
  for (const [text, suggestion, reason] of rules) {
    let start = 0;
    while ((start = markdown.indexOf(text, start)) !== -1) {
      issues.push({ text, suggestion, reason, index: start });
      start += text.length;
    }
  }
  return issues.sort((a, b) => a.index - b.index);
}
export function fixIssues(markdown: string) {
  return checkMarkdown(markdown)
    .sort((a, b) => b.index - a.index)
    .reduce(
      (value, issue) =>
        value.slice(0, issue.index) +
        issue.suggestion +
        value.slice(issue.index + issue.text.length),
      markdown,
    );
}
export function writingHints(markdown: string) {
  const hints: string[] = [];
  if (!/^## .*教育/m.test(markdown))
    hints.push("建议补充教育背景，帮助招聘者快速了解你。");
  if (!/\d+\s*[%％+]|\d+\s*(万|个|次|人)/.test(markdown))
    hints.push("试着用具体数字描述工作成果，例如「加载时间降低 42%」。");
  if (/xxxx|待补充|TODO/i.test(markdown))
    hints.push("还有占位内容，投递前记得替换。");
  return hints;
}
