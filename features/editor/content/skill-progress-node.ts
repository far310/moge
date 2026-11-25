import { Node, type Editor, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { resumeMarkdownLimit } from "@/features/resume/markdown/image";
import {
  defaultSkillProgress,
  formatSkillProgress,
  normalizeSkillProgress,
  readSkillProgress,
  skillProgressLanguage,
  skillProgressLevel,
  skillProgressStyle,
  skillProgressValueText,
  type SkillProgress,
} from "@/features/resume/markdown/skill-progress";

/** 普通行内文字，允许现有文字选区工具为名称设置标记。 */
export const SkillProgressLabel = Node.create({
  name: "skillProgressLabel",
  content: "text*",
  defining: true,
  parseHTML: () => [{ tag: "div[data-resume-skill-label]" }],
  renderHTML: () => ["div", { "data-resume-skill-label": "" }, 0],
  addKeyboardShortcuts() {
    return {
      // 名称是一行正文。回车移到下一段，避免拆分或复制技能条。
      Enter: () => {
        const { selection: { $from }, schema, tr } = this.editor.state;
        if ($from.parent.type.name !== this.name && $from.parent.type.name !== "skillProgressLevel") return false;
        const end = $from.after($from.depth - 1);
        const next = tr.doc.nodeAt(end);
        if (!next?.isTextblock) tr.insert(end, schema.nodes.paragraph.create());
        tr.setSelection(TextSelection.create(tr.doc, end + 1));
        this.editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
    };
  },
});

/** 等级说明沿用原生正文标记；空子节点表示用户移除了说明。 */
export const SkillProgressLevel = Node.create({
  name: "skillProgressLevel",
  content: "text*",
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: "div[data-resume-skill-level]" }],
  renderHTML: () => ["div", { "data-resume-skill-level": "" }, 0],
});

/** 读取技能正文，兼容只将名称和等级保存在属性中的旧协作原稿。 */
function readSkillNodes(attrs: Record<string, unknown> | undefined, name?: string, description?: string) {
  return normalizeSkillProgress({
    ...attrs,
    label: name?.replace(/[\r\n]+/g, " ").trim() || attrs?.label || defaultSkillProgress.label,
    level: description?.replace(/[\r\n]+/g, " ").trim() ?? attrs?.level ?? "",
    levelHidden: description !== undefined ? !description.trim() : attrs?.levelHidden,
  }) ?? defaultSkillProgress;
}

/** 获取条形及其两段独立正文，必要时回退到旧存储字段。 */
export function skillProgressFromNode(node: ProseMirrorNode) {
  const label = node.firstChild?.type.name === "skillProgressLabel" ? node.firstChild.textContent : undefined;
  const level = node.lastChild?.type.name === "skillProgressLevel" ? node.lastChild.textContent : undefined;
  return readSkillNodes(node.attrs, label, level);
}

/** 在仍有效的目标上修改一个技能属性，保留协作中其他字段的更新。 */
export function updateSkillProgressAttribute<K extends keyof SkillProgress>(
  editor: Editor, position: number | undefined, key: K, value: SkillProgress[K],
) {
  if (position === undefined || !editor.isEditable || !editor.markdown) return false;
  const live = editor.state.doc.nodeAt(position);
  if (live?.type.name !== "skillProgress") return false;
  if ((live.attrs[key] ?? null) === (value ?? null)) return true;
  const tr = editor.state.tr.setNodeAttribute(position, key, value ?? null);
  if (editor.markdown.serialize(tr.doc.toJSON()).length > resumeMarkdownLimit) return false;
  editor.view.dispatch(tr);
  return true;
}

/** 共享技能进度条节点。编辑器、协作和 Markdown 转换使用相同的属性。 */
export const SkillProgressNode = Node.create({
  name: "skillProgress",
  group: "block",
  // 旧 Yjs 节点没有子内容，仍可通过 schema 校验；用户编辑时再补齐名称。
  content: "skillProgressLabel? skillProgressLevel?",
  isolating: true,
  addAttributes() {
    return {
      label: { default: null },
      level: { default: defaultSkillProgress.level },
      levelHidden: { default: null },
      value: { default: defaultSkillProgress.value },
      // 可选属性使用 null 兼容已有文档，Markdown 仅保存实际设置。
      labelPosition: { default: null },
      labelAlign: { default: null },
      font: { default: null },
      fontSize: { default: null },
      textColor: { default: null },
      fillColor: { default: null },
      width: { default: null },
      height: { default: null },
    };
  },
  parseHTML() {
    return [{
      tag: "div[data-resume-skill-progress]",
      // 旧剪贴板 HTML 用 strong 承载名称，不能把整个旧条形解析为名称。
      contentElement: (element) => element.querySelector<HTMLElement>("[data-resume-skill-label-content], :scope > strong") ?? element,
      getAttrs: (element) => readSkillProgress(element.getAttribute("data-resume-skill-progress") ?? "") ?? false,
    }];
  },
  renderHTML({ node }) {
    const skill = skillProgressFromNode(node);
    const style = Object.entries(skillProgressStyle(skill))
      .flatMap(([key, value]) => value ? [`${key}: ${value}`] : []).join("; ");
    // 剪贴板保留真实子节点和行内标记；轨道及自动说明不属于可编辑正文。
    const level = skillProgressLevel(skill);
    return [
      "div",
      {
        class: "resume-skill-progress",
        "data-resume-skill-progress": JSON.stringify(skill),
        "data-label-position": skill.labelPosition ?? "below",
        style,
      },
      ["div", { "data-resume-skill-label-content": "" }, 0],
      ["div", { class: "resume-skill-progress-summary" },
        ["span", {
          class: "resume-skill-progress-track",
          role: "meter",
          "aria-label": skill.label,
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": skill.value,
          "aria-valuetext": skillProgressValueText(skill),
        }, ["span", { class: "resume-skill-progress-fill", style: `width: ${skill.value}%` }]],
        ...(level ? [["span", { class: "resume-skill-progress-level" }, level]] : []),
      ],
    ];
  },
  markdownTokenizer: {
    name: "skillProgress",
    level: "block",
    start: (source) => source.indexOf(`\`\`\`${skillProgressLanguage}`),
    tokenize(source) {
      // 无效数据交还给普通代码块，保留用户可修正的原文。
      const match = /^```moge-skill-v1[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?\n|$)/.exec(source);
      const skill = match && readSkillProgress(match[1]);
      return match && skill ? { type: "skillProgress", raw: match[0], skill } : undefined;
    },
  },
  parseMarkdown(token, helpers) {
    const { label, labelMarkdown, level, levelMarkdown, levelHidden, ...attrs }: SkillProgress = token.skill;
    // 名称和说明只接受正文文字及其标记，其他行内节点回退为纯文字。
    function child(type: string, text: string, markdown?: string) {
      const inline = markdown && helpers.tokenizeInline ? helpers.parseInline(helpers.tokenizeInline(markdown))
        .filter((part) => part.type === "text" && part.text) : [];
      return helpers.createNode(type, undefined, inline.length ? inline : text ? [helpers.createTextNode(text)] : []);
    }
    return helpers.createNode("skillProgress", { level: "", ...attrs }, [
      child("skillProgressLabel", label, labelMarkdown),
      ...(level || levelHidden ? [child("skillProgressLevel", levelHidden ? "" : level, levelHidden ? undefined : levelMarkdown)] : []),
    ]);
  },
  renderMarkdown(node, helpers) {
    const label = node.content?.find((part) => part.type === "skillProgressLabel");
    const level = node.content?.find((part) => part.type === "skillProgressLevel");
    /** 将单行正文转成纯文字，另外记录确实包含 Mark 的格式。 */
    function text(part?: JSONContent) {
      return part?.content?.map((inline) => inline.text ?? "").join("") ?? (part ? "" : undefined);
    }
    /** 只为带格式的正文保存 Markdown，兼容旧稿的纯文字字段。 */
    function formatted(part?: JSONContent) {
      return part?.content?.some((inline) => inline.marks?.length)
        ? helpers.renderChildren(part.content).replace(/[\r\n]+/g, " ") : undefined;
    }
    return formatSkillProgress({
      ...readSkillNodes(node.attrs, text(label), text(level)),
      labelMarkdown: formatted(label),
      levelMarkdown: formatted(level),
    });
  },
});
