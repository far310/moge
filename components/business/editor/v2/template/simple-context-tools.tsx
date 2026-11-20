"use client";

import { autoUpdate, flip, hide, offset, shift, useFloating, type Placement, type VirtualElement } from "@floating-ui/react";
import { NodeSelection } from "@tiptap/pm/state";
import { useEditorState, type Editor } from "@tiptap/react";
import { Download, Trash2 } from "lucide-react";
import { useLayoutEffect, type ReactNode } from "react";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { downloadResumeImage, getDownloadSource } from "./simple-image-download";
import { Button } from "./tiptap-ui-primitive/button";

/** 浮层定位所需的可编辑正文实例及其滚动边界。 */
type SurfaceToolsProps = { editor: Editor; surface: HTMLElement };

/** 将工具浮在选中对象旁边；滚出正文或被粘性工具栏遮住时不截获点击。 */
export function ContextToolPosition({ surface, reference, placement, children }: {
  surface: HTMLElement;
  reference: Element | VirtualElement;
  placement: Placement;
  children: ReactNode;
}) {
  const boundary = surface.closest<HTMLElement>(".rich-scroll") ?? undefined;
  const { refs, floatingStyles, middlewareData, isPositioned } = useFloating({
    placement,
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(3),
      flip({ boundary, padding: { top: 48, bottom: 4, left: 4, right: 4 } }),
      shift({ boundary, crossAxis: true, padding: { top: 48, bottom: 4, left: 4, right: 4 } }),
      hide({ boundary, padding: { top: 42 } }),
    ],
  });

  useLayoutEffect(() => {
    refs.setPositionReference(reference);
    return () => refs.setPositionReference(null);
  }, [reference, refs]);

  return (
    <div ref={refs.setFloating} className="simple-context-tools" style={{
      ...floatingStyles,
      visibility: !isPositioned || middlewareData.hide?.referenceHidden ? "hidden" : undefined,
    }}>
      {children}
    </div>
  );
}

/** 图形以同一张矩形图片与定位线表达贴左、居中、贴右。 */
const imageAlignmentChoices = [
  { value: "left", label: "图片左对齐", path: "M3 3v18 M9 6h11v12H9z" },
  { value: "center", label: "图片居中", path: "M12 2v20 M8 6H4v12h4 M16 6h4v12h-4" },
  { value: "right", label: "图片右对齐", path: "M21 3v18 M4 6h11v12H4z" },
] as const;

/** 图片操作只更新当前选中的正文节点，不影响证件照或全局预览设置。 */
export function SimpleImageTools({ editor, surface }: SurfaceToolsProps) {
  const notice = useNotice();
  const selection = useEditorState({ editor, selector: ({ editor }) => editor.state.selection });
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== "image") return null;
  const element = editor.view.nodeDOM(selection.from);
  if (!(element instanceof HTMLElement)) return null;

  const selectedNode = selection.node;

  /** 核对当前节点身份，工具栏点击期间发生协作更新时忽略旧操作。 */
  function liveImage() {
    const live = editor.state.selection;
    return editor.isEditable && live instanceof NodeSelection && live.eq(selection) && live.node === selectedNode ? live : null;
  }

  /** 在派发前核对目标，避免协作更新后修改另一张图片。 */
  function updateImage(attrs: Record<string, unknown>) {
    const live = liveImage();
    if (!live) return;
    const transaction = editor.state.tr.setNodeMarkup(live.from, undefined, { ...live.node.attrs, ...attrs });
    editor.view.dispatch(transaction.setSelection(NodeSelection.create(transaction.doc, live.from)));
    editor.view.focus();
  }

  const image = element.querySelector("img") ?? element;
  return (
    <ContextToolPosition surface={surface} reference={image} placement="top">
      <div className="simple-context-tool-group simple-image-toolbar" role="group" aria-label="正文图片操作">
        {imageAlignmentChoices.map(({ value, label, path }) => {
          const active = (selection.node.attrs.alignment ?? "left") === value;
          return <Button key={value} type="button" variant="ghost" aria-label={label} tooltip={label} aria-pressed={active} data-active-state={active ? "on" : "off"} onMouseDown={(event) => event.preventDefault()} onClick={() => updateImage({ alignment: value })}><svg className="tiptap-button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={path} /></svg></Button>;
        })}
        <span className="simple-image-divider" aria-hidden="true" />
        <Button type="button" variant="ghost" aria-label="图片说明" tooltip="图片说明" aria-pressed={!!selectedNode.attrs.captionVisible}
          onMouseDown={event => event.preventDefault()} onClick={() => {
            const visible = !selectedNode.attrs.captionVisible;
            updateImage({ captionVisible: visible });
            if (visible) element.querySelector<HTMLInputElement>("[data-image-caption]")?.focus();
          }}><svg className="tiptap-button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="11" rx="2" /><path d="M4 18h16m-12 3h8" strokeLinecap="round" /></svg></Button>
        <span className="simple-image-divider" aria-hidden="true" />
        <Button type="button" variant="ghost" aria-label="下载图片" tooltip="下载图片" disabled={!getDownloadSource(selectedNode)} onMouseDown={(event) => event.preventDefault()} onClick={() => {
          const live = liveImage();
          const src = live && getDownloadSource(live.node);
          if (src) void downloadResumeImage(src, surface.ownerDocument, notice);
        }}><Download className="tiptap-button-icon" /></Button>
        <Button type="button" variant="ghost" aria-label="删除图片" tooltip="删除图片" data-destructive onMouseDown={(event) => event.preventDefault()} onClick={() => {
          if (liveImage()) editor.chain().focus().deleteSelection().run();
        }}><Trash2 className="tiptap-button-icon" /></Button>
      </div>
    </ContextToolPosition>
  );
}
