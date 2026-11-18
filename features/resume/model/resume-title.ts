/** Creation-time fallback only; body edits never rename an existing resume. */
export function resumeTitle(markdown: string, title?: string): string {
  if (title?.trim()) return title.trim().slice(0, 80);
  let fence = "",
    fenceLength = 0,
    previous = "",
    frontmatter = false;
  const lines = markdown.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && line.trim() === "---") {
      frontmatter = true;
      continue;
    }
    if (frontmatter) {
      if (/^(---|\.\.\.)\s*$/.test(line)) frontmatter = false;
      continue;
    }
    const delimiter = /^ {0,3}(\x60{3,}|~{3,})/.exec(line);
    if (delimiter) {
      if (!fence) {
        fence = delimiter[1][0];
        fenceLength = delimiter[1].length;
      } else if (
        delimiter[1][0] === fence &&
        delimiter[1].length >= fenceLength &&
        line.slice(delimiter[0].length).trim() === ""
      )
        fence = "";
      previous = "";
      continue;
    }
    if (fence) continue;
    const heading = /^ {0,3}#(?:[ \t]+|$)(.*?)(?:[ \t]+#+[ \t]*)?$/.exec(line);
    const raw = heading?.[1] || (/^ {0,3}=+\s*$/.test(line) ? previous : "");
    if (raw) {
      const text = raw
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/<[^>]*>/g, "")
        .replace(/[*_\x60~]/g, "")
        .replace(/\\([\\#*_\[\]])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
      if (text) return text.slice(0, 80);
    }
    previous = line.trim();
  }
  return "未命名简历";
}
