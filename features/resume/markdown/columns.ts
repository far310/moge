/** 双栏正文片段及其在传入 Markdown 中的偏移。 */
type ColumnContent = { text: string; start: number };

/** 两种双栏围栏共享源码边界，独立双栏另外记录每个栏位的正文。 */
type ColumnBlock = { start: number; end: number } & (
  | { kind: "flow"; content: ColumnContent }
  | { kind: "two"; left: ColumnContent; right: ColumnContent }
);

/** 查找完整双栏，跳过 Markdown 代码围栏，并兼容早期只有左栏的格式。 */
function* scanColumnBlocks(markdown: string): Generator<ColumnBlock, void> {
  let fence: string | undefined;
  let comment = false;
  let opening: { kind: "two" | "flow"; start: number; content: number; left?: ColumnContent; rightStart?: number } | undefined;
  for (const { 0: line, index } of markdown.matchAll(/[^\n]*(?:\n|$)/g)) {
    if (!line) break;
    const text = line.replace(/\r?\n$/, "");
    const end = index + line.length;
    if (fence) {
      const closing = /^ {0,3}(`+|~+)[ \t]*$/.exec(text)?.[1];
      if (closing?.[0] === fence[0] && closing.length >= fence.length) fence = undefined;
      continue;
    }
    if (comment || /^ {0,3}<!--/.test(text)) {
      comment = !text.includes("-->");
      continue;
    }
    const code = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if (code && !(code[1][0] === "`" && code[2].includes("`"))) {
      fence = code[1];
      continue;
    }
    const marker = /^:::[ \t]*([\w-]*)[ \t]*$/.exec(text)?.[1];
    if (marker === "columns" || marker === "columns-flow") {
      opening = { kind: marker === "columns" ? "two" : "flow", start: index, content: end };
    } else if (opening?.kind === "flow" && marker === "end-columns-flow") {
      yield {
        kind: "flow", start: opening.start, end,
        content: { start: opening.content, text: markdown.slice(opening.content, index).replace(/\r?\n$/, "") },
      };
      opening = undefined;
    } else if (opening?.kind === "two") {
      if (marker === "column-left" && !opening.left) {
        opening.left = { start: end, text: "" };
      } else if (marker === "column-right" && opening.left && opening.rightStart === undefined) {
        opening.left.text = markdown.slice(opening.left.start, index).replace(/\r?\n$/, "");
        opening.rightStart = end;
      } else if (marker === "end-columns" && opening.left && opening.rightStart !== undefined) {
        const right = { start: opening.rightStart, text: markdown.slice(opening.rightStart, index).replace(/\r?\n$/, "") };
        yield { kind: "two", start: opening.start, end, left: opening.left, right };
        opening = undefined;
      } else if (!opening.left && marker === "") {
        const left = { start: opening.content, text: markdown.slice(opening.content, index).replace(/\r?\n$/, "") };
        yield { kind: "two", start: opening.start, end, left, right: { start: index, text: "" } };
        opening = undefined;
      }
    }
  }
}

/** 返回当前正文中的完整双栏，供章节切分、纸面渲染和纸面拖放共用。 */
export function findColumnBlocks(markdown: string) {
  return Array.from(scanColumnBlocks(markdown));
}

/** 统一纸面、源码工具栏和可视化编辑器写入的独立双栏围栏。 */
export function formatColumnBlock(left: string, right: string, eol = "\n") {
  return ["::: columns", "::: column-left", left, "::: column-right", right, "::: end-columns"].join(eol);
}

/** Tokenizer 只能消费当前前缀；位于后面行的围栏必须留给下一次读入。 */
export function readLeadingColumnBlock(markdown: string) {
  if (!/^:::[ \t]*columns(?:-flow)?[ \t]*\r?\n/.test(markdown)) return undefined;
  const block = scanColumnBlocks(markdown).next().value;
  return block?.start === 0 ? block : undefined;
}
