import { getRenderedAttributes, mergeAttributes } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import Image from "@tiptap/extension-image";
import { readImageAlignment, readImageLayout, readImageWidth, writeImageLayout } from "@/features/resume/markdown/image-layout";

/** 扩展官方图片节点，统一正文图片的 HTML、Markdown 和协作属性。 */
export const MarkdownImage = Image.extend({
  /** 注册布局属性，保证粘贴 HTML 和协作快照共用同一份 schema。 */
  addAttributes() {
    return {
      ...this.parent?.(),
      // 说明文字与显示开关分开保存，关闭后重新打开仍可继续编辑。
      caption: { default: "", parseHTML: el => el.getAttribute("data-caption") ?? "",
        renderHTML: attrs => attrs.caption ? { "data-caption": attrs.caption } : {} },
      captionVisible: { default: false, parseHTML: el => el.hasAttribute("data-show-caption"),
        renderHTML: attrs => attrs.captionVisible ? { "data-show-caption": "" } : {} },
      alignment: {
        default: null,
        parseHTML: (element) => readImageAlignment(element.getAttribute("data-resume-image-align")),
        renderHTML: (attrs) => {
          const alignment = readImageAlignment(attrs.alignment);
          return alignment ? { "data-resume-image-align": alignment } : {};
        },
      },
    };
  },
  /** 从标准 Markdown 图片标题中还原布局和原始标题。 */
  parseMarkdown(token, helpers) {
    const layout = readImageLayout(token.title);
    return helpers.createNode("image", { src: token.href, alt: token.text, ...layout });
  },
  /** 保存布局时只写宽度；转义标题内的引号和反斜杠，避免切换模式丢图。 */
  renderMarkdown(node, helpers, context) {
    const attrs = node.attrs ?? {};
    const title = typeof attrs.title === "string" ? attrs.title : null;
    const layoutTitle = writeImageLayout(title, attrs.alignment, attrs.width, attrs.caption, attrs.captionVisible);
    return this.parent?.({ ...node, attrs: { ...attrs, title: layoutTitle?.replace(/["\\]/g, "\\$&") } }, helpers, context) ?? "";
  },
  /**
   * 沿用官方 Image 节点，只给可视化模板装配指针把手。
   * 当前安装版缩放视图没有完整的触摸结束处理，也不在 update 时重读宽度。
   */
  addNodeView() {
    const resize = this.options.resize;
    if (!resize || !resize.enabled) return this.parent?.() ?? null;
    const { HTMLAttributes: imageAttributes } = this.options;
    return ({ node, getPos, editor }) => {
      const dom = document.createElement("div");
      const wrapper = document.createElement("div");
      const image = document.createElement("img");
      dom.dataset.resizeContainer = "";
      dom.dataset.node = "image";
      dom.contentEditable = "false";
      wrapper.dataset.resizeWrapper = "";
      image.draggable = false;
      const media = document.createElement("div");
      media.dataset.resizeMedia = "";
      media.append(image);
      const caption = document.createElement("input");
      caption.dataset.imageCaption = "";
      caption.setAttribute("aria-label", "图片说明");
      caption.placeholder = "添加图片说明…";
      wrapper.append(media, caption);
      dom.append(wrapper);
      let current = node;
      let attributeNames = new Set<string>();
      let drag: {
        id: number;
        start: number;
        width: number;
        direction: number;
        scale: number;
        node: typeof node;
      } | null = null;

      /** 重读节点大小，包括撤销、恢复原尺寸和协作同步；缩放中不覆盖未提交的宽度。 */
      function sync() {
        const attributes = mergeAttributes(
          imageAttributes,
          getRenderedAttributes(current, editor.extensionManager.attributes),
        );
        const nextNames = new Set<string>();
        for (const [key, value] of Object.entries(attributes)) {
          if (key === "width" || key === "height" || value == null) continue;
          nextNames.add(key);
          if (image.getAttribute(key) !== String(value)) image.setAttribute(key, String(value));
        }
        for (const key of attributeNames) if (!nextNames.has(key)) image.removeAttribute(key);
        attributeNames = nextNames;
        const alignment = readImageAlignment(current.attrs.alignment);
        if (alignment) dom.dataset.resumeImageAlign = alignment;
        else delete dom.dataset.resumeImageAlign;
        caption.hidden = !current.attrs.captionVisible;
        caption.readOnly = !editor.isEditable;
        if (!composing && caption.value !== current.attrs.caption) caption.value = current.attrs.caption ?? "";
        if (!drag) {
          const width = readImageWidth(current.attrs.width);
          image.style.width = width ? `${width}px` : "";
        }
      }

      /** 提交前重新读取节点位置，拖动期间若图片被协作者修改则只恢复视图。 */
      function finish(event: PointerEvent, commit: boolean) {
        if (drag?.id !== event.pointerId) return;
        const previous = drag;
        const width = readImageWidth(image.offsetWidth);
        drag = null;
        delete dom.dataset.resizeState;
        const pos = getPos();
        if (
          commit && editor.isEditable && width && width !== previous.width &&
          current === previous.node && typeof pos === "number" && editor.state.doc.nodeAt(pos) === current
        ) {
          const transaction = editor.state.tr.setNodeMarkup(pos, undefined, {
            ...current.attrs,
            width,
            height: null,
          });
          editor.view.dispatch(transaction.setSelection(NodeSelection.create(transaction.doc, pos)));
        }
        sync();
      }

      let composing = false;
      /** 写回当前图片节点，保留输入焦点与输入法组合文字。 */
      function saveCaption() {
        const pos = getPos();
        if (composing || !editor.isEditable || typeof pos !== "number" || editor.state.doc.nodeAt(pos) !== current || caption.value === current.attrs.caption) return;
        const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, caption: caption.value });
        editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
      }
      caption.addEventListener("compositionstart", () => { composing = true; });
      caption.addEventListener("compositionend", () => { composing = false; saveCaption(); });
      caption.addEventListener("input", saveCaption);
      caption.addEventListener("keydown", event => {
        if (!event.isComposing && (event.key === "Enter" || event.key === "Escape")) {
          event.preventDefault();
          editor.view.focus();
        }
      });
      for (const direction of resize.directions ?? ["bottom-left", "bottom-right"]) {
        const handle = document.createElement("span");
        handle.dataset.resizeHandle = direction;
        handle.setAttribute("aria-hidden", "true");
        // 指针捕获同时支持触屏和鼠标；取消拖动时不写入原稿。
        handle.addEventListener("pointerdown", (event) => {
          if (!editor.isEditable || !event.isPrimary || event.button !== 0 || !image.naturalWidth) return;
          event.preventDefault();
          const width = image.offsetWidth;
          const side = direction.includes("left") ? -1 : 1;
          const factor = readImageAlignment(current.attrs.alignment) === "center" ? 2 : 1;
          const screenScale = width ? image.getBoundingClientRect().width / width : 1;
          drag = { id: event.pointerId, start: event.clientX, width, direction: side, scale: factor / (screenScale || 1), node: current };
          handle.setPointerCapture(event.pointerId);
          dom.dataset.resizeState = "true";
        });
        handle.addEventListener("pointermove", (event) => {
          if (drag?.id !== event.pointerId) return;
          const max = Math.min(4096, dom.clientWidth);
          const min = Math.min(resize.minWidth ?? 32, max);
          const width = drag.width + (event.clientX - drag.start) * drag.direction * drag.scale;
          image.style.width = `${Math.max(min, Math.min(max, width))}px`;
        });
        handle.addEventListener("pointerup", (event) => finish(event, true));
        handle.addEventListener("pointercancel", (event) => finish(event, false));
        handle.addEventListener("lostpointercapture", (event) => finish(event, false));
        media.append(handle);
      }
      sync();
      return {
        dom,
        /** 不重建图片 DOM，保证节点更新期间源地址和其他属性同步。 */
        update(updated) {
          if (updated.type !== current.type) return false;
          current = updated;
          sync();
          return true;
        },
        /** 缩放把手处理自己的指针事件，图片本体仍交给编辑器选中。 */
        stopEvent(event) {
          return event.target === caption || (event.target instanceof HTMLElement && event.target.hasAttribute("data-resize-handle"));
        },
        /** 缩放时的 CSS 变化不是用户直接编辑了文档。 */
        ignoreMutation() { return true; },
      };
    };
  },
});
