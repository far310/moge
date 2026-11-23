"use client";

import { normalizeResumeImageUrl, resumeMarkdownLimit } from "@/features/resume/markdown/image";
import { markdownHardBreak } from "@/features/resume/markdown/hard-break";
import { splitMarkdownColumns } from "@/features/editor/content/markdown-layout-selection";
import { useMemo, useState, type RefObject, type ReactNode } from "react";
import { Button, TextField, Label, Input, FieldError } from "@heroui/react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { EditorToolbar, type EditorToolActions } from "./editor-toolbar";
import type { MarkdownSourceHandle } from "./markdown-source";
import { SimpleToolbar } from "../v2/template/simple-toolbar";
import { ToolbarChoiceMenu, MoreFormattingMenu, InsertMenu, TextAlignmentMenu, type ToolbarChoice } from "../v2/template/simple-toolbar-menus";
import { Button as TemplateButton } from "../v2/template/tiptap-ui-primitive/button";
import { BoldIcon } from "../v2/template/tiptap-icons/bold-icon";
import { ItalicIcon } from "../v2/template/tiptap-icons/italic-icon";
import { UnderlineIcon } from "../v2/template/tiptap-icons/underline-icon";
import { HeadingOneIcon } from "../v2/template/tiptap-icons/heading-one-icon";
import { HeadingTwoIcon } from "../v2/template/tiptap-icons/heading-two-icon";
import { HeadingThreeIcon } from "../v2/template/tiptap-icons/heading-three-icon";
import { HeadingFourIcon } from "../v2/template/tiptap-icons/heading-four-icon";
import { ListIcon } from "../v2/template/tiptap-icons/list-icon";
import { ListOrderedIcon } from "../v2/template/tiptap-icons/list-ordered-icon";
import { ListTodoIcon } from "../v2/template/tiptap-icons/list-todo-icon";
import { StrikeIcon } from "../v2/template/tiptap-icons/strike-icon";
import { Code2Icon } from "../v2/template/tiptap-icons/code2-icon";
import { CodeBlockIcon } from "../v2/template/tiptap-icons/code-block-icon";
import { BlockquoteIcon } from "../v2/template/tiptap-icons/blockquote-icon";
import { Undo2Icon } from "../v2/template/tiptap-icons/undo2-icon";
import { Redo2Icon } from "../v2/template/tiptap-icons/redo2-icon";
import { HighlighterIcon } from "../v2/template/tiptap-icons/highlighter-icon";
import { LinkIcon } from "../v2/template/tiptap-icons/link-icon";
import {
  formatAlignedMarkdown,
  isMarkdownAlignment,
  markdownAlignmentBlock,
  type MarkdownAlignment,
} from "@/features/resume/markdown/alignment";

/** 为源码模式复用 V2 工具栏，并将格式命令写回 CodeMirror 文档。 */
export function MarkdownToolbar({
  markdown,
  sourceRef,
  undo,
  redo,
  canUndo,
  canRedo,
  editable = true,
  variant = "default",
  leading,
  tools,
  end,
  cursor = 0,
  onInsertIcon,
}: {
  markdown: string;
  sourceRef: RefObject<MarkdownSourceHandle | null>;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  editable?: boolean;
  variant?: "default" | "simple";
  leading?: ReactNode;
  tools?: ReactNode;
  end?: ReactNode;
  cursor?: number;
  onInsertIcon?: () => void;
}) {
  const [insert, setInsert] = useState<{
    type: "link" | "image";
    start: number;
    end: number;
  } | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  function selection() {
    return (
      sourceRef.current?.selection() ?? {
        start: markdown.length,
        end: markdown.length,
      }
    );
  }
  function replace(
    start: number,
    end: number,
    value: string,
    from = start + value.length,
    to = from,
  ) {
    if (!editable) return;
    sourceRef.current?.replace(start, end, value, from, to);
  }
  function mark(delimiter: string, fallback: string) {
    const { start, end } = selection();
    const selected = markdown.slice(start, end) || fallback;
    const adjacent =
      start >= delimiter.length &&
      markdown.slice(start - delimiter.length, start) === delimiter &&
      markdown.slice(end, end + delimiter.length) === delimiter;
    const italicInBold =
      delimiter === "*" &&
      ((markdown.slice(0, start).match(/\*+$/)?.[0].length ?? 0) % 2 === 0 ||
        (markdown.slice(end).match(/^\*+/)?.[0].length ?? 0) % 2 === 0);
    if (adjacent && !italicInBold) {
      replace(
        start - delimiter.length,
        end + delimiter.length,
        selected,
        start - delimiter.length,
        end - delimiter.length,
      );
    } else {
      replace(
        start,
        end,
        delimiter + selected + delimiter,
        start + delimiter.length,
        start + delimiter.length + selected.length,
      );
    }
  }
  function block(
    kind: "heading1" | "heading2" | "heading3" | "heading4" | "bulletList" | "orderedList" | "taskList" | "blockquote",
  ) {
    const selected = selection();
    const start =
      selected.start === 0
        ? 0
        : markdown.lastIndexOf("\n", selected.start - 1) + 1;
    // A selection ending at the next line's start only formats the selected lines.
    const last =
      selected.end > selected.start && markdown[selected.end - 1] === "\n"
        ? selected.end - 1
        : selected.end;
    const newline = markdown.indexOf("\n", last);
    const end = newline < 0 ? markdown.length : newline;
    const lines = markdown.slice(start, end).split("\n");
    const pattern = {
      heading1: /^# /,
      heading2: /^## /,
      heading3: /^### /,
      heading4: /^#### /,
      bulletList: /^[-+*] /,
      orderedList: /^\d+\. /,
      taskList: /^[-+*] \[[ xX]\] /,
      blockquote: /^> /,
    }[kind];
    const remove = lines.every((line) => pattern.test(line));
    const text = lines
      .map((line, index) => {
        if (remove) return line.replace(pattern, "");
        const prefix = {
          heading1: "# ",
          heading2: "## ",
            heading3: "### ",
            heading4: "#### ",
          bulletList: "- ",
          orderedList: `${index + 1}. `,
            taskList: "- [ ] ",
          blockquote: "> ",
        }[kind];
        const content = kind.startsWith("heading")
          ? line.replace(/^#{1,6} /, "")
          : kind.endsWith("List")
            ? line.replace(/^(?:[-+*]|\d+\.) (?:\[[ xX]\] )?/, "")
            : line.replace(/^> /, "");
        return prefix + content;
      })
      .join("\n");
    replace(start, end, text, start, start + text.length);
  }
  function snippet(value: string, block = false) {
    const { start, end } = selection();
    const before =
      block && start > 0
        ? markdown.slice(0, start).endsWith("\n\n")
          ? ""
          : markdown[start - 1] === "\n"
            ? "\n"
            : "\n\n"
        : "";
    replace(start, end, before + value + (block ? "\n\n" : ""));
  }
  // 光标移动只读取命中的围栏，文档变更时才扫描源码。
  const alignmentBlocks = useMemo(() => Array.from(
    markdown.matchAll(new RegExp(markdownAlignmentBlock, "gm")),
    (match) => ({
      start: match.index,
      end: match.index + match[0].length,
      content: match[2],
      contentStart: match.index + match[0].indexOf("\n\n") + 2,
      alignment: match[1],
    }),
  ), [markdown]);

  /** 为选区命中的标题和段落写入对齐围栏，共用一次 CodeMirror 撤销记录。 */
  function align(value: MarkdownAlignment) {
    const targets = sourceRef.current?.alignmentTargets() ?? [];
    const current = selection();
    const changes = new Map<number, { end: number; text: string; oldContentStart: number; offset: number; length: number }>();
    for (const target of targets) {
      const existing = alignmentBlocks.find((block) => target.start < block.end && target.end > block.start);
      if (existing) {
        // 围栏行本身不是正文，只有正文命中时才更新相应的对齐块。
        if (target.start >= existing.contentStart + existing.content.length || target.end <= existing.contentStart) continue;
        if (existing.alignment === value) continue;
        const text = formatAlignedMarkdown(existing.content, value);
        changes.set(existing.start, {
          end: existing.end,
          text,
          oldContentStart: existing.contentStart,
          offset: text.indexOf("\n\n") + 2,
          length: existing.content.length,
        });
      } else {
        const content = markdown.slice(target.start, target.end);
        // 紧挨下一段时补空行，让预览解析器把围栏识别为独立段落。
        const before = markdown.slice(0, target.start);
        const after = markdown.slice(target.end);
        const prefix = before && !/\n[ \t]*\n$/.test(before) ? "\n" : "";
        const suffix = after && !/^\n[ \t]*\n/.test(after) ? "\n" : "";
        const text = formatAlignedMarkdown(content, value);
        changes.set(target.start, {
          end: target.end,
          text: prefix + text + suffix,
          oldContentStart: target.start,
          offset: prefix.length + text.indexOf("\n\n") + 2,
          length: content.length,
        });
      }
    }
    const entries = Array.from(changes).sort(([a], [b]) => a - b);
    if (!entries.length) return;
    const start = entries[0][0];
    let end = start;
    let result = "";
    for (const [position, change] of entries) {
      result += markdown.slice(end, position) + change.text;
      end = change.end;
    }
    // 对齐只改块格式，光标与选区继续指向原来的正文。
    function mapPosition(position: number) {
      let delta = 0;
      for (const [start, change] of entries) {
        if (position < start) break;
        if (position <= change.end) {
          const contentOffset = Math.max(0, Math.min(change.length, position - change.oldContentStart));
          return start + delta + change.offset + contentOffset;
        }
        delta += change.text.length - (change.end - start);
      }
      return position + delta;
    }
    replace(start, end, result, mapPosition(current.start), mapPosition(current.end));
  }
  /** 打开地址对话框，普通链接保留打开前的选区。 */
  function openUrl(type: "link" | "image") {
    setInsert({ type, ...selection() });
    setUrl("");
    setError("");
  }
  const actions: EditorToolActions = {
    undo,
    redo,
    heading1: () => block("heading1"),
    heading2: () => block("heading2"),
    bold: () => mark("**", "重点内容"),
    italic: () => mark("*", "斜体内容"),
    underline: () => mark("++", "下划线内容"),
    strike: () => mark("~~", "删除线内容"),
    highlight: () => mark("==", "高亮内容"),
    code: () => mark("`", "代码"),
    bulletList: () => block("bulletList"),
    orderedList: () => block("orderedList"),
    blockquote: () => block("blockquote"),
    rule: () => snippet("---", true),
    // 与可视化模式写入相同的标记，连续插入也不会少换行。
    break: () => snippet(markdownHardBreak),
    link: () => openUrl("link"),
    image: () => openUrl("image"),
    table: () =>
      snippet(
        "| 标题 1 | 标题 2 |\n| --- | --- |\n| 内容 | 内容 |\n| 内容 | 内容 |",
        true,
      ),
    /** 将选中的 Markdown 按实际换行分栏，复用块插入的换行与撤销行为。 */
    layout: () => {
      const { start, end } = selection();
      const [left, right] = start === end ? ["左侧内容", "右侧内容"] : splitMarkdownColumns(markdown.slice(start, end));
      snippet(`::: left\n${left}\n:::\n::: right\n${right}\n:::`, true);
    },
  };
  /** 根据 CodeMirror 光标行解析 Markdown 格式，源码命令仍由 CodeMirror 执行。 */
  const line = markdown.slice(0, cursor).split("\n").at(-1) ?? "";
  const heading = /^(#{1,4})\s/.exec(line)?.[1].length ?? 0;
  const list = /^\s*(?:[-+*]\s|\d+\.\s|[-+*]\s+\[[ xX]\]\s)/.test(line)
    ? (/^\s*\d+\.\s/.test(line) ? "ordered" : /^\s*[-+*]\s+\[[ xX]\]/.test(line) ? "task" : "bullet")
    : undefined;
  const blockChoices: ToolbarChoice[] = [1, 2, 3, 4].map((level) => {
    const Icon = [HeadingOneIcon, HeadingTwoIcon, HeadingThreeIcon, HeadingFourIcon][level - 1];
    return { label: `标题 ${level}`, Icon, active: heading === level, run: () => block((`heading${level}`) as "heading1" | "heading2" | "heading3" | "heading4") };
  });
  const listChoices: ToolbarChoice[] = [
    { label: "无序列表", Icon: ListIcon, active: list === "bullet", run: () => block("bulletList") },
    { label: "有序列表", Icon: ListOrderedIcon, active: list === "ordered", run: () => block("orderedList") },
    { label: "任务列表", Icon: ListTodoIcon, active: list === "task", run: () => block("taskList") },
  ];
  const lineText = line.replace(/^#{1,6}\s+/, "");
  // 多块选区只有同为一种对齐时才显示选中态，与可视化工具栏一致。
  const targets = variant === "simple" ? sourceRef.current?.alignmentTargets() ?? [] : [];
  const selectedAlignments = new Set(targets.flatMap((target) => {
    const block = alignmentBlocks.find((block) => target.start < block.end && target.end > block.start);
    if (!block) return [undefined];
    return target.start >= block.contentStart && target.end <= block.contentStart + block.content.length
      ? [block.alignment]
      : [];
  }));
  const currentAlignment = selectedAlignments.size === 1 ? selectedAlignments.values().next().value : undefined;
  const markChoices: ToolbarChoice[] = [
    { label: "删除线", Icon: StrikeIcon, active: /~~[^~]+~~/.test(lineText), run: actions.strike },
    { label: "行内代码", Icon: Code2Icon, active: /`[^`]+`/.test(lineText), run: actions.code },
    { label: "引用", Icon: BlockquoteIcon, active: /^>\s/.test(line), run: actions.blockquote },
    { label: "代码块", Icon: CodeBlockIcon, active: /^```/.test(line), run: () => snippet("```\n代码\n```", true) },
  ];
  const HeadingIcon = heading
    ? [HeadingOneIcon, HeadingTwoIcon, HeadingThreeIcon, HeadingFourIcon][heading - 1]
    : HeadingOneIcon;
  const ListTypeIcon = list === "ordered" ? ListOrderedIcon : list === "task" ? ListTodoIcon : ListIcon;
  const formatStatus = useMemo(() => ({
    bold: /\*\*[^*]+\*\*/.test(lineText), italic: /(?<!\*)\*[^*]+\*(?!\*)/.test(lineText),
    underline: /\+\+[^+]+\+\+/.test(lineText), highlight: /==[^=]+==/.test(lineText),
  }), [lineText]);
  return (
    <>
      {variant === "simple" ? <SimpleToolbar
        label="Markdown 格式工具栏" end={end}
        history={<><TemplateButton variant="ghost" aria-label="撤销" tooltip="撤销" disabled={!canUndo} onClick={undo}><Undo2Icon className="tiptap-button-icon" /></TemplateButton><TemplateButton variant="ghost" aria-label="重做" tooltip="重做" disabled={!canRedo} onClick={redo}><Redo2Icon className="tiptap-button-icon" /></TemplateButton></>}
        blocks={<><ToolbarChoiceMenu label="标题" icon={<HeadingIcon className="tiptap-button-icon" />} choices={blockChoices} /><ToolbarChoiceMenu label="列表" icon={<ListTypeIcon className="tiptap-button-icon" />} choices={listChoices} /><TextAlignmentMenu selected={isMarkdownAlignment(currentAlignment) ? currentAlignment : undefined} disabled={!editable || !selectedAlignments.size} onAlign={align} /></>}
        marks={(
          <>
            {/* 与可视化工具栏一致，默认无底色，格式生效时仍显示选中态。 */}
            <TemplateButton variant="ghost" aria-label="粗体" tooltip="粗体" data-active-state={formatStatus.bold ? "on" : "off"} onClick={actions.bold}><BoldIcon className="tiptap-button-icon" /></TemplateButton>
            <TemplateButton variant="ghost" aria-label="斜体" tooltip="斜体" data-active-state={formatStatus.italic ? "on" : "off"} onClick={actions.italic}><ItalicIcon className="tiptap-button-icon" /></TemplateButton>
            <TemplateButton variant="ghost" aria-label="下划线" tooltip="下划线" data-active-state={formatStatus.underline ? "on" : "off"} onClick={actions.underline}><UnderlineIcon className="tiptap-button-icon" /></TemplateButton>
            <TemplateButton variant="ghost" aria-label="高亮" tooltip="高亮" data-active-state={formatStatus.highlight ? "on" : "off"} onClick={actions.highlight}><HighlighterIcon className="tiptap-button-icon" /></TemplateButton>
            <TemplateButton variant="ghost" aria-label="链接" tooltip="链接" onClick={actions.link}><LinkIcon className="tiptap-button-icon" /></TemplateButton>
          </>
        )}
        menus={<><MoreFormattingMenu choices={markChoices} /><InsertMenu actions={{ layout: actions.layout, rule: actions.rule, break: actions.break }} onImage={actions.image} onInsertIcon={onInsertIcon} onInsertTable={(rows, cols) => snippet(`| ${Array.from({ length: cols }, (_, i) => `标题 ${i + 1}`).join(" | ")} |\n| ${Array.from({ length: cols }, () => "---").join(" | ")} |\n${Array.from({ length: rows - 1 }, () => `| ${Array.from({ length: cols }, () => "内容").join(" | ")} |`).join("\n")}`, true)} disabled={!editable} /></>}
      /> : <EditorToolbar
        mode="source"
        variant={variant}
        actions={actions}
        disabled={{ undo: !canUndo, redo: !canRedo }}
        editable={editable}
        leading={leading}
        tools={tools}
        end={end}
      />}
      <Dialog
        open={!!insert}
        onClose={() => setInsert(null)}
        title={insert?.type === "image" ? "插入图片" : "插入链接"}
        description={
          insert?.type === "image"
            ? "填写图片的 HTTP 或 HTTPS 地址。"
            : undefined
        }
      >
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (!insert) return;
            try {
              const target = insert.type === "image" ? normalizeResumeImageUrl(url) : url.trim();
              if (insert.type === "link" && !["http:", "https:", "mailto:", "tel:"].includes(new URL(target).protocol)) {
                throw Error();
              }
              const label =
                markdown.slice(insert.start, insert.end) ||
                (insert.type === "image" ? "简历图片" : "链接文字");
              const text = `${insert.type === "image" ? "!" : ""}[${label.replace(/[\[\]\\]/g, "\\$&")}](${target.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29")})`;
              // 图片独占一个 Markdown 块，可视化编辑器会将它还原成图片节点。
              if (insert.type === "image" && variant === "simple") {
                // 使用当前块的末尾，协作更新后也能跟随 CodeMirror 映射后的选区。
                const blockEnd = sourceRef.current?.blockEnd() ?? markdown.length;
                const aligned = alignmentBlocks.find((block) => block.start <= blockEnd && blockEnd < block.end);
                const position = aligned?.end ?? blockEnd;
                const before = markdown.slice(0, position);
                const after = markdown.slice(position);
                const prefix = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
                const suffix = !after || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
                const image = `${prefix}![简历图片](${target})${suffix}`;
                if (markdown.length + image.length > resumeMarkdownLimit) {
                  setError("插入图片后会超过简历内容上限");
                  return;
                }
                replace(position, position, image);
              } else {
                replace(insert.start, insert.end, text);
              }
              setInsert(null);
            } catch {
              setError("请输入有效且安全的链接地址");
            }
          }}
        >
          <TextField
            value={url}
            onChange={(value) => {
              setUrl(value);
              setError("");
            }}
            isInvalid={!!error}
          >
            <Label>{insert?.type === "image" ? "图片地址" : "链接地址"}</Label>
            <Input autoFocus placeholder="https://…" />
            <FieldError>{error}</FieldError>
          </TextField>
          <Button type="submit" className="primary-btn">
            插入
          </Button>
        </form>
      </Dialog>
    </>
  );
}
