"use client";

import { useState, type RefObject, type ReactNode } from "react";
import { Button, TextField, Label, Input, FieldError } from "@heroui/react";
import { Dialog } from "@/components/ui/overlay/dialog";
import { EditorToolbar, type EditorToolActions } from "./editor-toolbar";
import type { MarkdownSourceHandle } from "./markdown-source";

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
    kind: "heading1" | "heading2" | "bulletList" | "orderedList" | "blockquote",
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
      bulletList: /^[-+*] /,
      orderedList: /^\d+\. /,
      blockquote: /^> /,
    }[kind];
    const remove = lines.every((line) => pattern.test(line));
    const text = lines
      .map((line, index) => {
        if (remove) return line.replace(pattern, "");
        const prefix = {
          heading1: "# ",
          heading2: "## ",
          bulletList: "- ",
          orderedList: `${index + 1}. `,
          blockquote: "> ",
        }[kind];
        const content = kind.startsWith("heading")
          ? line.replace(/^#{1,6} /, "")
          : kind.endsWith("List")
            ? line.replace(/^(?:[-+*]|\d+\.) /, "")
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
    break: () => snippet("  \n"),
    link: () => openUrl("link"),
    image: () => openUrl("image"),
    table: () =>
      snippet(
        "| 标题 1 | 标题 2 |\n| --- | --- |\n| 内容 | 内容 |\n| 内容 | 内容 |",
        true,
      ),
    layout: () =>
      snippet("::: left\n左侧内容\n:::\n::: right\n右侧内容\n:::", true),
  };
  return (
    <>
      <EditorToolbar
        mode="source"
        variant={variant}
        actions={actions}
        disabled={{ undo: !canUndo, redo: !canRedo }}
        editable={editable}
        leading={leading}
        tools={tools}
        end={end}
      />
      <Dialog
        open={!!insert}
        onClose={() => setInsert(null)}
        title={insert?.type === "image" ? "插入图片" : "插入链接"}
        description={
          insert?.type === "image"
            ? "使用 HTTPS 图片地址；证件照可在右侧上传本地图片。"
            : undefined
        }
      >
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (!insert) return;
            try {
              const parsed = new URL(url);
              if (
                !(
                  insert.type === "image"
                    ? ["http:", "https:"]
                    : ["http:", "https:", "mailto:", "tel:"]
                ).includes(parsed.protocol)
              )
                throw Error();
              const label =
                markdown.slice(insert.start, insert.end) ||
                (insert.type === "image" ? "简历图片" : "链接文字");
              const text = `${insert.type === "image" ? "!" : ""}[${label.replace(/[\[\]\\]/g, "\\$&")}](${url.trim().replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29")})`;
              replace(insert.start, insert.end, text);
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
            <Label>链接地址</Label>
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
