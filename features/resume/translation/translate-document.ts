import { Step, Transform } from "@tiptap/pm/transform";
import type { Node } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/core";
import {
  documentSchema,
  markdownManager,
} from "@/features/editor/collaboration/collaboration-schema";
import { api } from "@/lib/http/platform-client";
import { resumeMarkdownLimit } from "@/features/resume/markdown/image";
import {
  type TranslationBlocks,
  validateTranslation,
} from "./document-protocol";
import type { TranslationLanguage } from "./translation";

const editableBlocks = new Set([
  "paragraph",
  "heading",
  "skillProgressLabel",
  "skillProgressLevel",
]);
const cjk =
  "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}";
const cjkEnd = new RegExp(`[${cjk}]$`, "u");
const cjkStart = new RegExp(`^[${cjk}]`, "u");

/** 文本事务只依赖实时文档和 dispatch，可共用于两个协作入口。 */
type TranslationEditor = Pick<
  Editor,
  "isDestroyed" | "isEditable" | "state" | "schema"
> & {
  view: Pick<Editor["view"], "dispatch">;
};

/** 候选译稿用于比较预览，云端编辑器可以用原始文本事务写回。 */
export type DocumentTranslation = {
  markdown: string;
  matches: (editor: TranslationEditor | null) => boolean;
  applyToEditor: (editor: TranslationEditor | null) => boolean;
};

/** 记录原稿中可翻译文字的真实位置与样式；不发送布局、私有链接属性或图片。 */
export function prepareDocumentTranslation(source: string) {
  const manager = markdownManager();
  const schema = documentSchema();
  const parse = (value: string) => schema.nodeFromJSON(manager.parse(value));
  const doc = parse(source);
  const blocks: TranslationBlocks = [];
  const ranges: {
    node: Node;
    from: number;
    to: number;
    before: string;
    after: string;
  }[] = [];
  let inputLength = 0;

  doc.descendants((node, pos) => {
    if (!editableBlocks.has(node.type.name)) return;
    const block: TranslationBlocks[number] = [];
    node.forEach((child, offset) => {
      const raw = child.text ?? "";
      const text = raw.trim();
      const protectedText =
        child.marks.some(
          (mark) =>
            mark.type.name === "code" ||
            (mark.type.name === "link" &&
              /^(?:mailto:|tel:)/i.test(mark.attrs.href)),
        ) || /data:image\//i.test(text);
      if (!text || protectedText) return;
      const from = pos + 1 + offset;
      block.push({ id: ranges.length, text });
      ranges.push({
        node: child,
        from,
        to: from + child.nodeSize,
        before: raw.slice(0, raw.length - raw.trimStart().length),
        after: raw.slice(raw.trimEnd().length),
      });
      inputLength += text.length;
    });
    if (block.length) blocks.push(block);
    return false;
  });

  return {
    blocks,
    inputLength,
    /** 只更新原有文本节点，验证序列化后的译文能还原预期文档才交给预览。 */
    apply(output: unknown): DocumentTranslation {
      const translations = validateTranslation(blocks, output);
      if (!translations) throw new Error("译文片段不完整，请重新翻译。");

      const transaction = new Transform(doc);
      for (let id = ranges.length - 1; id >= 0; id--) {
        const { node, from, to, before, after } = ranges[id];
        const text = before + translations[id] + after;
        const previous = ranges[id - 1];
        // 中日韩原文常在 Mark 两端紧连。译成拉丁文字时在样式边界间补词间空格。
        const space =
          previous?.to === from &&
          cjkEnd.test(previous.node.text ?? "") &&
          cjkStart.test(node.text ?? "") &&
          /\p{Script=Latin}$/u.test(translations[id - 1]) &&
          /^\p{Script=Latin}/u.test(translations[id]);
        if (space) {
          const shared = node.marks.filter((mark) =>
            mark.isInSet(previous.node.marks),
          );
          transaction.replaceWith(from, to, [
            schema.text(" ", shared),
            schema.text(text, node.marks),
          ]);
        } else if (text !== node.text) {
          transaction.replaceWith(from, to, schema.text(text, node.marks));
        }
      }
      const result = transaction.docChanged
        ? manager.serialize(transaction.doc.toJSON())
        : source;
      if (result.length > resumeMarkdownLimit)
        throw new Error("译文超过简历内容上限，请缩短正文后再试。");
      if (!parse(result).eq(transaction.doc))
        throw new Error("译文会改变原稿的结构或样式，已保留原稿。");
      /** 比较实时可编辑原稿，防止备份期间收到的协同修改移位。 */
      function matches(editor: TranslationEditor | null) {
        return (
          !!editor &&
          !editor.isDestroyed &&
          editor.isEditable &&
          editor.state.doc.eq(editor.schema.nodeFromJSON(doc.toJSON()))
        );
      }

      return {
        markdown: result,
        matches,
        /** 以一次事务写回所有片段，保留未改动的 Yjs 节点。 */
        applyToEditor(editor) {
          if (!editor || !matches(editor)) return false;
          if (!transaction.docChanged) return true;
          const tr = editor.state.tr;
          for (const step of transaction.steps)
            tr.step(Step.fromJSON(editor.schema, step.toJSON()));
          editor.view.dispatch(tr);
          return true;
        },
      };
    },
  };
}

/** 请求一次整篇翻译并校验写回结果；每块按原位置和样式组装。 */
export async function translateDocument(
  prepared: ReturnType<typeof prepareDocumentTranslation>,
  language: TranslationLanguage,
  route: { revision: string; inputLimit: number },
) {
  if (!prepared.blocks.length) throw new Error("简历没有可翻译的正文。");
  if (prepared.inputLength > route.inputLimit)
    throw new Error(`可翻译正文超过 ${route.inputLimit} 字符限制。`);
  const response = await api<{ translations: unknown }>(
    "ai/translate-document",
    "POST",
    {
      blocks: prepared.blocks,
      targetLanguage: language,
      consent: true,
      revision: route.revision,
    },
  );
  return prepared.apply(response.translations);
}
