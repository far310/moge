import { getRenderedAttributes, mergeAttributes } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import Image from "@tiptap/extension-image";
import { readImageAlignment, readImageLayout, readImageOffset, readImageWidth, writeImageLayout } from "@/features/resume/markdown/image-layout";
import { imageDragFrame, imageFrameRotation, imageLocalDelta, imagePointerAngle, imageRotationCorners, imageTransformStyle, isQuarterTurn, quarterTurnFrame,
  readImageFrameAngle, readImageRotation, type ImageTransform } from "@/features/resume/rendering/image-transform";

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
      aboveText: {
        default: false,
        parseHTML: (element) => element.hasAttribute("data-image-above-text"),
        renderHTML: (attrs) => attrs.aboveText ? { "data-image-above-text": "" } : {},
      },
      rotation: { default: 0, parseHTML: (element) => readImageRotation(Number(element.getAttribute("data-image-rotation"))),
        renderHTML: (attrs) => readImageRotation(attrs.rotation) ? { "data-image-rotation": attrs.rotation } : {} },
      frameAngle: {
        default: null,
        parseHTML: (element) => element.hasAttribute("data-image-frame-angle")
          ? readImageFrameAngle(Number(element.getAttribute("data-image-frame-angle"))) ?? null : null,
        renderHTML: (attrs) => readImageFrameAngle(attrs.frameAngle) != null ? { "data-image-frame-angle": attrs.frameAngle } : {},
      },
      ...Object.fromEntries((["offsetX", "offsetY"] as const).map((axis) => {
        const attribute = axis === "offsetX" ? "data-image-offset-x" : "data-image-offset-y";
        return [axis, {
          default: 0,
          parseHTML: (element: HTMLElement) => readImageOffset(Number(element.getAttribute(attribute))),
          renderHTML: (attrs: Record<string, unknown>) => readImageOffset(attrs[axis]) ? { [attribute]: attrs[axis] } : {},
        }];
      })),
      flipX: { default: false, parseHTML: (element) => element.hasAttribute("data-image-flip-x"),
        renderHTML: (attrs) => attrs.flipX ? { "data-image-flip-x": "" } : {} },
      flipY: { default: false, parseHTML: (element) => element.hasAttribute("data-image-flip-y"),
        renderHTML: (attrs) => attrs.flipY ? { "data-image-flip-y": "" } : {} },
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
  /** 保存图片布局和变换，转义标题内的引号和反斜杠。 */
  renderMarkdown(node, helpers, context) {
    const attrs = node.attrs ?? {};
    const title = typeof attrs.title === "string" ? attrs.title : null;
    const layoutTitle = writeImageLayout(title, attrs.alignment, attrs.width, attrs.caption, attrs.captionVisible, attrs);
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
      let composing = false;
      let drag: {
        id: number;
        node: typeof node;
        next?: Record<string, unknown>;
      } | null = null;

      /** 读取当前图片方向和可选的外框基准角度。 */
      function orientation(): ImageTransform {
        return {
          rotation: readImageRotation(current.attrs.rotation),
          flipX: current.attrs.flipX === true,
          flipY: current.attrs.flipY === true,
          frameAngle: readImageFrameAngle(current.attrs.frameAngle),
        };
      }

      /** 宽度始终对应屏幕上的选择框，侧转时由媒体框预留旋转后的空间。 */
      function sizeMedia(width: number | null) {
        if (isQuarterTurn(orientation())) {
          const frame = quarterTurnFrame(image.naturalWidth, image.naturalHeight, width);
          media.dataset.quarterTurn = "";
          media.style.setProperty("--image-source-ratio", String(frame.sourceRatio));
          wrapper.style.width = `${frame.width}px`;
          image.style.width = "";
        } else {
          delete media.dataset.quarterTurn;
          media.style.removeProperty("--image-source-ratio");
          wrapper.style.width = "";
          image.style.width = width ? `${width}px` : "";
        }
      }

      /** 外框和缩放柄跟随角度，图片额外应用基准角度和翻转。 */
      function drawOrientation(value: ImageTransform) {
        const frame = imageFrameRotation(value);
        const transform = imageTransformStyle(value, frame);
        media.style.rotate = frame ? `${frame}deg` : "";
        image.style.rotate = transform.rotate ?? "";
        image.style.scale = transform.scale ?? "";
      }

      /** 位移作用于图片和图注，段落锚点则留在原位。 */
      function drawPosition(x: number, y: number) {
        wrapper.style.translate = current.attrs.aboveText === true ? `${x}px ${y}px` : "";
      }

      /** 重读节点属性，包括撤销与协作同步，指针操作中保留本地预览。 */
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
        dom.toggleAttribute("data-image-above-text", current.attrs.aboveText === true);
        if (!drag) {
          drawOrientation(orientation());
          drawPosition(readImageOffset(current.attrs.offsetX), readImageOffset(current.attrs.offsetY));
          sizeMedia(readImageWidth(current.attrs.width));
        }
        caption.hidden = !current.attrs.captionVisible;
        caption.readOnly = !editor.isEditable;
        if (!composing && caption.value !== current.attrs.caption) caption.value = current.attrs.caption ?? "";
      }
      image.addEventListener("load", sync);

      /** 手势松手只提交一次，协作更新期间避免覆盖别人的修改。 */
      function updateImage(attrs: Record<string, unknown>, expected = current) {
        const pos = getPos();
        if (!editor.isEditable || current !== expected || typeof pos !== "number" || editor.state.doc.nodeAt(pos) !== current) return;
        const transaction = editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, ...attrs });
        editor.view.dispatch(transaction.setSelection(NodeSelection.create(transaction.doc, pos)));
      }

      /** 安装鼠标或触屏手势，丢失指针时恢复原图。 */
      function bindDrag(
        target: HTMLElement,
        prepare: (event: PointerEvent) => ((event: PointerEvent) => Record<string, unknown> | undefined) | undefined,
      ) {
        let preview: ReturnType<typeof prepare>;
        target.addEventListener("pointerdown", (event) => {
          if (drag || !editor.isEditable || !event.isPrimary || event.button !== 0 || !image.naturalWidth) return;
          preview = prepare(event);
          if (!preview) return;
          event.preventDefault();
          event.stopPropagation();
          const pos = getPos();
          if (typeof pos !== "number") return;
          if (!(editor.state.selection instanceof NodeSelection) || editor.state.selection.from !== pos) {
            editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
          }
          if (target === image) editor.view.dom.focus({ preventScroll: true });
          else if (target instanceof HTMLButtonElement) target.focus({ preventScroll: true });
          target.setPointerCapture(event.pointerId);
          drag = { id: event.pointerId, node: current };
          dom.dataset.resizeState = "true";
        });
        target.addEventListener("pointermove", (event) => {
          if (drag?.id === event.pointerId && drag.node === current) drag.next = preview?.(event);
        });
        /** 同一个捕获目标结束手势，取消或无法提交时恢复已保存外观。 */
        function finish(event: PointerEvent, commit: boolean) {
          if (drag?.id !== event.pointerId) return;
          const previous = drag;
          drag = null;
          preview = undefined;
          delete dom.dataset.resizeState;
          if (commit && previous.next) updateImage(previous.next, previous.node);
          sync();
        }
        target.addEventListener("pointerup", (event) => finish(event, true));
        target.addEventListener("pointercancel", (event) => finish(event, false));
        target.addEventListener("lostpointercapture", (event) => finish(event, false));
      }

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
        bindDrag(handle, (event) => {
          const width = media.offsetWidth;
          const side = direction.includes("left") ? -1 : 1;
          const factor = readImageAlignment(current.attrs.alignment) === "center" ? 2 : 1;
          const screenScale = dom.getBoundingClientRect().width / (dom.offsetWidth || 1) || 1;
          const angle = imageFrameRotation(orientation());
          return (pointer) => {
            const max = Math.min(4096, dom.clientWidth);
            const min = Math.min(resize.minWidth ?? 32, max);
            const delta = imageLocalDelta(pointer.clientX - event.clientX, pointer.clientY - event.clientY, angle);
            sizeMedia(Math.max(min, Math.min(max, width + delta.x * side * factor / screenScale)));
            const next = readImageWidth(media.offsetWidth);
            return next && next !== width ? { width: next, height: null } : undefined;
          };
        });
        media.append(handle);
      }
      // 浮层移动以段落当下的位置为基准，画布滚动时图片仍追随指针。
      bindDrag(image, (event) => {
        if (current.attrs.aboveText !== true) return;
        const anchor = dom.getBoundingClientRect();
        const scale = anchor.width / (dom.offsetWidth || 1) || 1;
        const x = readImageOffset(current.attrs.offsetX);
        const y = readImageOffset(current.attrs.offsetY);
        return (pointer) => {
          const live = dom.getBoundingClientRect();
          const offsetX = readImageOffset(x + (pointer.clientX - event.clientX - (live.left - anchor.left)) / scale);
          const offsetY = readImageOffset(y + (pointer.clientY - event.clientY - (live.top - anchor.top)) / scale);
          drawPosition(offsetX, offsetY);
          return offsetX !== x || offsetY !== y ? { offsetX, offsetY } : undefined;
        };
      });
      // 两个折角均绕同一个图片中心旋转，并保持已有的方向键微调。
      for (const { corner, label } of imageRotationCorners) {
        const rotate = document.createElement("button");
        rotate.type = "button";
        rotate.className = "paper-image-rotate-handle";
        rotate.dataset.rotateCorner = corner;
        rotate.setAttribute("aria-label", `从${label}自由旋转图片`);
        rotate.title = "拖动旋转图片 · 方向键微调";
        bindDrag(rotate, (event) => {
          const value = orientation();
          const start = imagePointerAngle(event, media.getBoundingClientRect());
          const frameAngle = imageDragFrame(value);
          return (pointer) => {
            const rotation = readImageRotation(value.rotation + imagePointerAngle(pointer, media.getBoundingClientRect()) - start);
            drawOrientation(rotation === value.rotation ? value : { ...value, rotation, frameAngle });
            return rotation !== value.rotation ? { rotation, frameAngle } : undefined;
          };
        });
        rotate.addEventListener("keydown", (event) => {
          const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
          if (!direction) return;
          event.preventDefault();
          const value = orientation();
          updateImage({
            rotation: readImageRotation(value.rotation + direction * (event.shiftKey ? 10 : 1)),
            frameAngle: imageDragFrame(value),
          });
        });
        media.append(rotate);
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
        /** 把手和浮层接管自己的指针事件，行内图片沿用编辑器排版拖放。 */
        stopEvent(event) {
          return event.target === caption
            || (event.target === image && current.attrs.aboveText === true)
            || (event.target instanceof HTMLElement && event.target.matches("[data-resize-handle], [data-rotate-corner]"));
        },
        /** 缩放时的 CSS 变化不是用户直接编辑了文档。 */
        ignoreMutation() { return true; },
      };
    };
  },
});
