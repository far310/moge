/** 读取扩写 Skill 的新增句子。流式预览只解析已经闭合的字符串，写回仍要求完整数组。 */
export function readExpansion(raw: string, partial = false): string[] | null {
  try {
    const source = partial ? raw.match(/^\s*\[\s*("(?:[^"\\]|\\.)*"(?:\s*,\s*"(?:[^"\\]|\\.)*"){0,2})/)?.[1] : undefined;
    const items: unknown = JSON.parse(source === undefined ? raw : "[" + source + "]");
    if (!Array.isArray(items) || items.length < 1 || items.length > 3) return null;
    const result: string[] = [];
    for (const item of items) {
      if (typeof item !== "string" || !item.trim() || item.length > 400 || /[\r\n]/.test(item)) return null;
      result.push(item.trim());
    }
    return new Set(result).size === result.length ? result : null;
  } catch {
    return null;
  }
}
