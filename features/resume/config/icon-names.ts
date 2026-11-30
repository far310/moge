/** Markdown `icon:` 支持的内置名称，浏览器和服务端使用同一份目录。 */
export const resumeIconNames = [
  "email", "phone", "location", "github", "linkedin", "website", "blog",
  "link", "earth", "wechat", "calendar", "briefcase", "education", "school",
  "code", "award", "trophy", "star", "heart", "user", "users", "file", "folder", "pin",
  "wallet", "sparkles",
] as const;

// 所有已登记名称同时用于 Markdown 解析、标题提取与图标库。
const iconNames: ReadonlySet<string> = new Set(resumeIconNames);

/** 判断名称是否可作为内置图标节点解析。 */
export function isResumeIconName(name: string) {
  return iconNames.has(name);
}
