"use client";

import { normalizeResumeImageUrl, resumeMarkdownLimit } from "@/features/resume/markdown/image";
import { markdownHardBreak } from "@/features/resume/markdown/hard-break";
import { formatParallelLayout } from "@/features/resume/markdown/parallel-layout";
import { formatColumnBlock } from "@/features/resume/markdown/columns";
import { assignMarkdownToColumns, assignMarkdownToParallel, parallelSourceInsertion, splitMarkdownColumns } from "@/features/editor/content/markdown-layout-selection";
import { findInlineFormatEnd } from "@/features/editor/content/markdown-text-colors";
import { readResumeTextSizeTag } from "@/features/resume/markdown/text-size";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { useMemo, useState, type RefObject, type ReactNode } from "react";
import { Button, TextField, Label, Input, FieldError, ColorArea, ColorField, ColorPicker, ColorSlider, ColorSwatch, parseColor } from "@heroui/react";
import { Dialog } from "@/components/ui/overlay/dialog";
import type { MarkdownSourceHandle } from "./markdown-source";
import { SimpleToolbar } from "../v2/template/simple-toolbar";
import { FontSizeMenu, ToolbarChoiceMenu, MoreFormattingMenu, InsertMenu, TextAlignmentMenu, type ToolbarChoice } from "../v2/template/simple-toolbar-menus";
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
import { LinkIcon } from "../v2/template/tiptap-icons/link-icon";
import { SearchAndReplaceButton } from "../v2/template/tiptap-ui/search-and-replace/search-and-replace";
import { MoonStarIcon } from "../v2/template/tiptap-icons/moon-star-icon";
import { SunIcon } from "../v2/template/tiptap-icons/sun-icon";
import { ChevronDown } from "lucide-react";
import { normalizeResumeTextColor, resumeTextColors } from "@/features/resume/markdown/text-colors";
import { Popover, PopoverTrigger, PopoverContent } from "../v2/template/tiptap-ui-primitive/popover";
import { Card } from "../v2/template/tiptap-ui-primitive/card";
import { BanIcon } from "../v2/template/tiptap-icons/ban-icon";
import {
  formatAlignedMarkdown,
  isMarkdownAlignment,
  markdownAlignmentBlock,
  type MarkdownAlignment,
} from "@/features/resume/markdown/alignment";

import { defaultSkillProgress, formatSkillProgress } from "@/features/resume/markdown/skill-progress";

/** 为源码模式复用 V2 工具栏，并将格式命令写回 CodeMirror 文档。 */
export function MarkdownToolbar({
  markdown,
  sourceRef,
  undo,
  redo,
  canUndo,
  canRedo,
  editable = true,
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
  end?: ReactNode;
  cursor?: number;
  onInsertIcon?: () => void;
}) {
  const notice = useNotice();
  const [insert, setInsert] = useState<{
    type: "link" | "image";
    start: number;
    end: number;
  } | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [searchError, setSearchError] = useState("");
  const [dark, setDark] = useState(false);
  const [colorPopoverOpen, setColorPopoverOpen] = useState(false);
  const [customColorKind, setCustomColorKind] = useState<"text" | "highlight" | null>(null);
  const [customColor, setCustomColor] = useState(() => parseColor("#4388d1"));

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
  /** 为当前选区写入白名单颜色标签；无选区时插入可直接替换的占位文字。 */
  function applyColor(kind: "text" | "highlight", color: string | null) {
    const { start, end } = selection();
    const selected = markdown.slice(start, end) || (kind === "text" ? "文字内容" : "高亮内容");
    const tag = kind === "text" ? "span" : "mark";
    const attribute = kind === "text" ? "data-resume-color" : "data-resume-background";
    const closingTag = `</${tag}>`;
    const openingPattern = new RegExp(`<${tag} ${attribute}="#[\\da-f]{6}">`, "gi");
    let enclosing: { start: number; end: number; contentStart: number; contentEnd: number } | null = null;
    for (const match of markdown.matchAll(openingPattern)) {
      const openingEnd = (match.index ?? 0) + match[0].length;
      if (openingEnd > start) break;
      const closingStart = markdown.indexOf(closingTag, Math.max(end, openingEnd));
      if (closingStart >= end) {
        enclosing = { start: match.index ?? 0, end: closingStart + closingTag.length, contentStart: openingEnd, contentEnd: closingStart };
      }
    }
    // 选区落在颜色标签内时，清除整层标签而不影响其中的粗体、链接等 Markdown 标记。
    if (!color && enclosing) {
      const content = markdown.slice(enclosing.contentStart, enclosing.contentEnd);
      const nextStart = Math.max(enclosing.start, start - (enclosing.contentStart - enclosing.start));
      const nextEnd = nextStart + Math.max(0, end - start);
      replace(enclosing.start, enclosing.end, content, nextStart, nextEnd);
      setColorPopoverOpen(false);
      return;
    }
    const opening = color ? `<${tag} ${attribute}="${color}">` : "";
    const closing = color ? `</${tag}>` : "";
    const wrapper = new RegExp(`<${tag} ${attribute}="#[\\da-f]{6}">([\\s\\S]*?)</${tag}>`, "gi");
    const content = color ? `${opening}${selected}${closing}` : selected.replace(wrapper, "$1");
    const selectionStart = start + opening.length;
    replace(start, end, content, selectionStart, selectionStart + selected.length);
    setColorPopoverOpen(false);
  }
  /** 源码模式写入字号，已有范围直接更新其标签并保留正文和其他格式。 */
  function applySize(size?: number) {
    const { start, end } = selection();
    const opening = size ? `<span data-resume-size="${size}">` : "";
    const closing = "</span>";
    const enclosing = [...markdown.matchAll(/<span data-resume-size="\d{1,2}">/g)].findLast((match) => {
      const contentStart = match.index + match[0].length;
      if (!readResumeTextSizeTag(match[0]) || contentStart > start) return false;
      const offset = findInlineFormatEnd(markdown.slice(contentStart), "span");
      return offset >= 0 && contentStart + offset >= end;
    });
    if (enclosing) {
      const contentStart = enclosing.index + enclosing[0].length;
      const contentEnd = contentStart + findInlineFormatEnd(markdown.slice(contentStart), "span");
      const prefix = enclosing.index + opening.length;
      const content = markdown.slice(contentStart, contentEnd);
      replace(enclosing.index, contentEnd + closing.length,
        size ? opening + content + closing : content, prefix + start - contentStart, prefix + end - contentStart);
    } else if (size) {
      const text = markdown.slice(start, end) || "文字";
      replace(start, end, opening + text + closing, start + opening.length, start + opening.length + text.length);
    }
  }

  /** 打开自定义取色器，并按文字或高亮用途提供合适的初始色。 */
  function openCustomColor(kind: "text" | "highlight") {
    setCustomColor(parseColor(kind === "text" ? "#4388d1" : "#dff6e7"));
    setCustomColorKind(kind);
  }
  /** 将 HeroUI 取色器的结果规范化后写入 Markdown，避免输出非白名单色值。 */
  function applyCustomColor() {
    if (!customColorKind) return;
    const color = normalizeResumeTextColor(customColor.toString("hex"));
    if (!color) return;
    applyColor(customColorKind, color);
    setCustomColorKind(null);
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

  /** 在 CodeMirror 当前完整块之后插入 Markdown，保留选中文字和对齐围栏。 */
  function insertAfterBlock(block: string, keepTrailingLine = false) {
    const blockEnd = sourceRef.current?.blockEnd() ?? markdown.length;
    const aligned = alignmentBlocks.find((item) => item.start <= blockEnd && blockEnd < item.end);
    const position = aligned?.end ?? blockEnd;
    const before = markdown.slice(0, position);
    const after = markdown.slice(position);
    const prefix = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    // 在文末插入围栏时留出正文行，后续输入不会接到围栏关闭标记上。
    const suffix = !after ? (keepTrailingLine ? "\n\n" : "")
      : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    const content = prefix + block + suffix;
    if (!editable || !sourceRef.current || markdown.length + content.length > resumeMarkdownLimit) return false;
    replace(position, position, content);
    return true;
  }

  /** 写入和可视化节点共用的技能条 Markdown。 */
  function insertSkillProgress() {
    if (!insertAfterBlock(formatSkillProgress(defaultSkillProgress), true)) notice("插入技能进度条后会超过简历内容上限");
  }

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
  // 格式操作直接更新 CodeMirror 文档及选区。
  const actions = {
    bold: () => mark("**", "重点内容"),
    italic: () => mark("*", "斜体内容"),
    underline: () => mark("++", "下划线内容"),
    strike: () => mark("~~", "删除线内容"),
    code: () => mark("`", "代码"),
    blockquote: () => block("blockquote"),
    rule: () => snippet("---", true),
    // 与可视化模式写入相同的标记，连续插入也不会少换行。
    break: () => snippet(markdownHardBreak),
    link: () => openUrl("link"),
    image: () => openUrl("image"),
    /** 将选中的 Markdown 按实际换行分栏，复用块插入的换行与撤销行为。 */
    layout: () => {
      const { start, end } = selection();
      const [left, right] = start === end ? ["左侧内容", "右侧内容"] : splitMarkdownColumns(markdown.slice(start, end));
      snippet(`::: left\n${left}\n:::\n::: right\n${right}\n:::`, true);
    },
    /** 用与可视化相同的围栏插入空格，或将选区中的完整正文块并排。 */
    parallel: () => {
      const { start, end } = selection();
      if (start === end) {
        const position = parallelSourceInsertion(markdown, start);
        const before = markdown.slice(0, position);
        const after = markdown.slice(position);
        const prefix = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
        const suffix = after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
        replace(position, position, prefix + formatParallelLayout(["", ""]) + suffix);
        return;
      }
      const result = assignMarkdownToParallel(markdown, start, end);
      if (!result) {
        notice("请选择连续的正文段落或技能进度条");
        return;
      }
      replace(result.start, result.end, formatParallelLayout(result.items));
    },
    /** 有选区时保留源码正文并保存栏位分配；空光标沿用双栏模板。 */
    columns: () => {
      const { start, end } = selection();
      if (start === end) {
        snippet(formatColumnBlock("左栏内容", "右栏内容"), true);
        return;
      }
      const result = assignMarkdownToColumns(markdown, start, end);
      if (!result) {
        notice("当前选区无法分栏，请在已有双栏之外选中完整正文");
        return;
      }
      const prefix = result.start > 0 && markdown[result.start - 1] !== "\n" ? "\n\n" : "";
      const suffix = result.end < markdown.length && markdown[result.end] !== "\n" ? "\n\n" : "";
      replace(result.start, result.end, prefix + formatColumnBlock(result.left, result.right) + suffix);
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
  const targets = sourceRef.current?.alignmentTargets() ?? [];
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
    underline: /\+\+[^+]+\+\+/.test(lineText), highlight: /==[^=]+==/.test(lineText) || /<mark data-resume-background="#[\da-f]{6}">/.test(lineText),
  }), [lineText]);
  return (
    <>
      <SimpleToolbar
        label="Markdown 格式工具栏" end={end} dark={dark}
        history={<><TemplateButton variant="ghost" aria-label="撤销" tooltip="撤销" disabled={!canUndo} onClick={undo}><Undo2Icon className="tiptap-button-icon" /></TemplateButton><TemplateButton variant="ghost" aria-label="重做" tooltip="重做" disabled={!canRedo} onClick={redo}><Redo2Icon className="tiptap-button-icon" /></TemplateButton></>}
        blocks={<><ToolbarChoiceMenu label="标题" icon={<HeadingIcon className="tiptap-button-icon" />} choices={blockChoices} /><ToolbarChoiceMenu label="列表" icon={<ListTypeIcon className="tiptap-button-icon" />} choices={listChoices} /><TextAlignmentMenu selected={isMarkdownAlignment(currentAlignment) ? currentAlignment : undefined} disabled={!editable || !selectedAlignments.size} onAlign={align} /></>}
        marks={(
          <>
            {/* 与可视化工具栏一致，默认无底色，格式生效时仍显示选中态。 */}
            <TemplateButton variant="ghost" aria-label="粗体" tooltip="粗体" data-active-state={formatStatus.bold ? "on" : "off"} onClick={actions.bold}><BoldIcon className="tiptap-button-icon" /></TemplateButton>
            <TemplateButton variant="ghost" aria-label="斜体" tooltip="斜体" data-active-state={formatStatus.italic ? "on" : "off"} onClick={actions.italic}><ItalicIcon className="tiptap-button-icon" /></TemplateButton>
            <TemplateButton variant="ghost" aria-label="下划线" tooltip="下划线" data-active-state={formatStatus.underline ? "on" : "off"} onClick={actions.underline}><UnderlineIcon className="tiptap-button-icon" /></TemplateButton>
            <FontSizeMenu disabled={!editable} onChange={applySize} />
            <Popover open={colorPopoverOpen} onOpenChange={setColorPopoverOpen}>
              <PopoverTrigger asChild>
                <TemplateButton variant="ghost" aria-label="文字颜色和高亮" tooltip="文字颜色和高亮" aria-expanded={colorPopoverOpen} className="simple-color-trigger" data-active-state={formatStatus.highlight ? "on" : "off"}>
                  <span className="simple-color-trigger-icon" aria-hidden="true">A</span>
                  <ChevronDown className="tiptap-button-dropdown-small" aria-hidden="true" />
                </TemplateButton>
              </PopoverTrigger>
              <PopoverContent aria-label="文字颜色和高亮" className="simple-color-popover-content">
                <Card className="simple-color-popover">
                  {(["text", "highlight"] as const).map((kind) => {
                    const title = kind === "text" ? "文字颜色" : "高亮颜色";
                    const isCustom = customColorKind === kind;
                    return (
                      <section key={kind} className="simple-color-section" aria-label={title}>
                        <div className="simple-color-section-header">
                          <h3 className="simple-color-section-title">{title}</h3>
                          <Button type="button" variant="ghost" size="sm" className="simple-color-custom-trigger" aria-label={isCustom ? `返回${title}色板` : `自定义${title}`} onPress={() => (isCustom ? setCustomColorKind(null) : openCustomColor(kind))}>
                            {isCustom ? "返回色板" : "自定义"}
                          </Button>
                        </div>
                        {isCustom ? (
                          <div className="simple-color-custom-picker">
                            <ColorPicker value={customColor} onChange={setCustomColor}>
                              <ColorArea aria-label="颜色区域" colorSpace="hsb" xChannel="saturation" yChannel="brightness" className="studio-theme-area"><ColorArea.Thumb /></ColorArea>
                              <ColorSlider aria-label="色相" channel="hue" colorSpace="hsb" className="studio-theme-slider"><ColorSlider.Track><ColorSlider.Thumb /></ColorSlider.Track></ColorSlider>
                              <ColorField aria-label="十六进制色值" className="studio-theme-field"><ColorField.Group variant="secondary"><ColorField.Prefix><ColorSwatch size="xs" /></ColorField.Prefix><ColorField.Input /></ColorField.Group></ColorField>
                            </ColorPicker>
                            <Button type="button" className="simple-color-apply" size="sm" variant="primary" onPress={applyCustomColor}>应用</Button>
                          </div>
                        ) : (
                          <div className="simple-color-grid">
                            {kind === "text" ? (
                              <TemplateButton variant="ghost" className="simple-color-swatch simple-color-swatch-clear" aria-label="默认文字颜色" tooltip="默认文字颜色" onClick={() => applyColor("text", null)}><span aria-hidden="true">A</span></TemplateButton>
                            ) : (
                              <TemplateButton variant="ghost" className="simple-color-swatch simple-color-swatch-clear" aria-label="清除高亮" tooltip="清除高亮" onClick={() => applyColor("highlight", null)}><BanIcon className="tiptap-button-icon" /></TemplateButton>
                            )}
                            {kind === "highlight" && <TemplateButton variant="ghost" className="simple-color-swatch" data-kind="highlight" aria-label="白色" tooltip="白色" onClick={() => applyColor("highlight", "#ffffff")} style={{ "--simple-color-value": "#ffffff" } as React.CSSProperties} />}
                            {resumeTextColors.map(({ key, label, text, background }) => {
                              const value = kind === "text" ? text : background;
                              return <TemplateButton key={key} variant="ghost" className="simple-color-swatch" data-kind={kind === "text" ? "text" : "highlight"} aria-label={label} tooltip={label} onClick={() => applyColor(kind, normalizeResumeTextColor(value))} style={{ "--simple-color-value": value } as React.CSSProperties}>{kind === "text" && <span aria-hidden="true">A</span>}</TemplateButton>;
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </Card>
              </PopoverContent>
            </Popover>
            <TemplateButton variant="ghost" aria-label="链接" tooltip="链接" onClick={actions.link}><LinkIcon className="tiptap-button-icon" /></TemplateButton>
          </>
        )}
        menus={<><MoreFormattingMenu choices={markChoices} /><InsertMenu actions={{ layout: actions.layout, columns: actions.columns, parallel: actions.parallel, rule: actions.rule, break: actions.break }} onImage={actions.image} onInsertIcon={onInsertIcon} onSkillProgress={insertSkillProgress} onInsertTable={(rows, cols) => snippet(`| ${Array.from({ length: cols }, (_, i) => `标题 ${i + 1}`).join(" | ")} |\n| ${Array.from({ length: cols }, () => "---").join(" | ")} |\n${Array.from({ length: rows - 1 }, () => `| ${Array.from({ length: cols }, () => "内容").join(" | ")} |`).join("\n")}`, true)} disabled={!editable} /></>}
        utilities={<><SearchAndReplaceButton aria-expanded={searchOpen} data-active-state={searchOpen ? "on" : "off"} onClick={() => setSearchOpen(true)} /><TemplateButton variant="ghost" aria-label={dark ? "切换浅色主题" : "切换深色主题"} tooltip={dark ? "浅色主题" : "深色主题"} onClick={() => setDark((value) => !value)}>{dark ? <SunIcon className="tiptap-button-icon" /> : <MoonStarIcon className="tiptap-button-icon" />}</TemplateButton></>}
      />
      <Dialog open={searchOpen} onClose={() => setSearchOpen(false)} title="查找和替换">
        <form className="form-stack" onSubmit={(event) => {
          event.preventDefault();
          if (!searchText) {
            setSearchError("请输入要查找的内容");
            return;
          }
          const escaped = searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const matches = markdown.match(new RegExp(escaped, "g"))?.length ?? 0;
          if (!matches) {
            setSearchError("没有找到匹配内容");
            return;
          }
          // 使用回调返回替换文本，避免用户输入的 `$&`、`$1` 被正则替换语义解释。
          const next = markdown.replace(new RegExp(escaped, "g"), () => replaceText);
          replace(0, markdown.length, next, Math.min(cursor, next.length));
          setSearchError(`已替换 ${matches} 处`);
        }}>
          <TextField value={searchText} onChange={(value) => { setSearchText(value); setSearchError(""); }}>
            <Label>查找</Label><Input autoFocus placeholder="输入要查找的内容" />
          </TextField>
          <TextField value={replaceText} onChange={setReplaceText}>
            <Label>替换为</Label><Input placeholder="输入替换内容" />
          </TextField>
          {searchError && <p role="status" className="muted">{searchError}</p>}
          <Button type="submit" className="primary-btn" isDisabled={!editable}>全部替换</Button>
        </form>
      </Dialog>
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
              if (insert.type === "image") {
                if (!insertAfterBlock(`![简历图片](${target})`)) {
                  setError("插入图片后会超过简历内容上限");
                  return;
                }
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
