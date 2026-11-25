"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { EditorContent, EditorContext } from "@tiptap/react";
import {
  RichEditor,
  type RichEditorProps,
  type VisualSurfaceProps,
} from "../../shared/rich-editor";
import { Button } from "./tiptap-ui-primitive/button";
import { SimpleToolbar } from "./simple-toolbar";
import { SimpleToc } from "./simple-toc";
import { SimpleBlockMenu } from "./simple-block-menu";
import { SimpleLayoutResizers, type SimpleLayoutSizing } from "./simple-layout-resizers";
import { SimpleSlashMenu } from "./simple-slash-menu";
import { SimpleSlashTrigger } from "./simple-slash-trigger";
import { SimpleImageTools } from "./simple-context-tools";
import { SimpleTableResizeGuide, SimpleTableTools } from "./simple-table-tools";
import { SimpleSelectionToolbar } from "./simple-selection-toolbar";
import { SimpleInlineAI } from "./simple-inline-ai";
import type { InlineAIRequest } from "./simple-inline-ai-target";
import { SimpleNumberingMenu } from "./simple-numbering-menu";
import { HeadingDropdownMenu } from "./tiptap-ui/heading-dropdown-menu";
import { ListDropdownMenu } from "./tiptap-ui/list-dropdown-menu";
import { MarkButton } from "./tiptap-ui/mark-button";
import { UndoRedoButton } from "./tiptap-ui/undo-redo-button";
import { ColorHighlightPopover } from "./tiptap-ui/color-highlight-popover";
import { LinkPopover } from "./tiptap-ui/link-popover";
import {
  SearchAndReplace,
  SearchAndReplaceButton,
} from "./tiptap-ui/search-and-replace";
import { MoonStarIcon } from "./tiptap-icons/moon-star-icon";
import { SunIcon } from "./tiptap-icons/sun-icon";
import {
  AlignmentMenu,
  VisualInsertMenu,
  VisualMoreFormattingMenu,
  VisualFontSizeMenu,
} from "./simple-toolbar-menus";

/** 可视化工具栏复用页面上的图标选择入口。 */
const InsertIconContext = createContext<(() => void) | undefined>(undefined);

/** 栏宽仍由简历外观存储，布局工具读取和写入同一份设置。 */
const LayoutSizingContext = createContext<SimpleLayoutSizing | undefined>(undefined);

/** 官方模板右侧的搜索和主题按钮，主题只影响编辑器工具栏。 */
function TemplateUtilityButtons({
  searchOpen,
  searchButtonRef,
  onToggleSearch,
  dark,
  onToggleDark,
}: {
  searchOpen: boolean;
  searchButtonRef: React.Ref<HTMLButtonElement>;
  onToggleSearch: () => void;
  dark: boolean;
  onToggleDark: () => void;
}) {
  return (
    <>
      <SearchAndReplaceButton
        ref={searchButtonRef}
        aria-expanded={searchOpen}
        data-active-state={searchOpen ? "on" : "off"}
        onClick={onToggleSearch}
      />
      <Button
        type="button"
        variant="ghost"
        aria-label={dark ? "切换浅色主题" : "切换深色主题"}
        tooltip={dark ? "浅色主题" : "深色主题"}
        onClick={onToggleDark}
      >
        {dark ? (
          <SunIcon className="tiptap-button-icon" />
        ) : (
          <MoonStarIcon className="tiptap-button-icon" />
        )}
      </Button>
    </>
  );
}

/** 官方 Simple Editor 模板的正文及工具栏，文档实例由简历编辑器提供。 */
function SimpleSurface({ editor, actions, end, active }: VisualSurfaceProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const [insertPosition, setInsertPosition] = useState<number | null>(null);
  const [aiRequest, setAIRequest] = useState<InlineAIRequest | null>(null);
  const canShowBlockMenu = active && !!editor?.isEditable && !editor.isDestroyed;
  const pauseTools = searchOpen || !!aiRequest;

  /** 同一编辑面板仅允许一个 AI 任务；关闭或切换模式后终止等待。 */
  const closeAI = useCallback(() => setAIRequest(null), []);

  /** 关闭由块旁入口唤起的插入菜单，保留空段落供继续输入。 */
  const cancelBlockInsert = useCallback(() => setInsertPosition(null), []);

  useEffect(() => {
    if (!canShowBlockMenu || searchOpen) {
      setInsertPosition(null);
      closeAI();
    }
  }, [canShowBlockMenu, closeAI, searchOpen]);
  const searchButtonRef = useRef<HTMLButtonElement>(null);

  /** 关闭搜索后把键盘焦点交还给入口，维持当前正文位置。 */
  function closeSearch() {
    setSearchOpen(false);
    searchButtonRef.current?.focus({ preventScroll: true });
  }
  const [dark, setDark] = useState(false);
  const onInsertIcon = useContext(InsertIconContext);
  const columnSizing = useContext(LayoutSizingContext);
  return (
    <div ref={setSurface} className="simple-editor-wrapper" data-block-tools={canShowBlockMenu || undefined}>
      <EditorContext.Provider value={{ editor }}>
        <SimpleToolbar
          label="可视化格式工具栏"
          dark={dark}
          end={end}
          history={<><UndoRedoButton action="undo" /><UndoRedoButton action="redo" /></>}
          blocks={(
            <>
              <HeadingDropdownMenu aria-label="标题" tooltip="标题" modal={false} levels={[1, 2, 3, 4]} />
              <ListDropdownMenu modal={false} types={["bulletList", "orderedList", "taskList"]} />
              <SimpleNumberingMenu editor={editor} />
              <AlignmentMenu editor={editor} />
            </>
          )}
          marks={(
            <>
              <MarkButton type="bold" />
              <MarkButton type="italic" />
              <MarkButton type="underline" />
              <VisualFontSizeMenu editor={editor} />
              <ColorHighlightPopover />
              <LinkPopover />
            </>
          )}
          menus={(
            <>
              <VisualMoreFormattingMenu editor={editor} />
              <VisualInsertMenu editor={editor} actions={actions} onInsertIcon={onInsertIcon} />
            </>
          )}
          utilities={(
            <TemplateUtilityButtons searchOpen={searchOpen} searchButtonRef={searchButtonRef} onToggleSearch={() => setSearchOpen((value) => !value)} dark={dark} onToggleDark={() => setDark((value) => !value)} />
          )}
          overlay={editor && (
            <SearchAndReplace
              editor={editor}
              open={active && searchOpen}
              enableShortcut={active}
              onClose={closeSearch}
              onOpen={() => setSearchOpen(true)}
              className="simple-editor-search-panel"
            />
          )}
        />
        {/* 浮动目录只挂载在可视化模式，不影响保存内容或源码视图。 */}
        {active && editor && <SimpleToc editor={editor} />}
        <EditorContent
          editor={editor}
          role="presentation"
          className="simple-editor-content"
        />
        {/* 仅可编辑的可视化正文挂载浮层；查找面板展开期间暂停正文菜单。 */}
        {canShowBlockMenu && surface && editor && (
          <>
            {!!columnSizing && <SimpleLayoutResizers editor={editor} sizing={columnSizing} />}
            <SimpleBlockMenu editor={editor} surface={surface} paused={pauseTools} onInsert={setInsertPosition} />
            {/* 列宽参考线跟随表格插件，独立于操作菜单的显示状态。 */}
            <SimpleTableResizeGuide editor={editor} surface={surface} />
            {/* 图片、表格和选区工具就地出现，不增加常驻工具栏按钮。 */}
            {!pauseTools && (
              <>
                <SimpleImageTools editor={editor} surface={surface} />
                <SimpleTableTools editor={editor} surface={surface} />
              </>
            )}
            <SimpleSelectionToolbar editor={editor} surface={surface} paused={pauseTools || insertPosition !== null} onOpenAI={setAIRequest} />
            {!pauseTools && insertPosition === null && <SimpleSlashTrigger editor={editor} surface={surface} onOpen={setInsertPosition} />}
            <SimpleSlashMenu editor={editor} surface={surface} actions={actions} onInsertIcon={onInsertIcon} paused={pauseTools} insertPosition={insertPosition} onDismissInsert={cancelBlockInsert} onOpenAI={setAIRequest} />
            {!searchOpen && aiRequest && <SimpleInlineAI editor={editor} surface={surface} request={aiRequest} onClose={closeAI} />}
          </>
        )}
      </EditorContext.Provider>
    </div>
  );
}

/** 将本地、云端和模板草稿接入同一可视化界面，并保留跨栏拖放。 */
export function SimpleEditor({
  onInsertIcon,
  columnSizing,
  ...props
}: Omit<RichEditorProps, "Surface"> & { onInsertIcon?: () => void; columnSizing?: SimpleLayoutSizing }) {
  return (
    <InsertIconContext.Provider value={onInsertIcon}>
      <LayoutSizingContext.Provider value={columnSizing}>
        <RichEditor {...props} Surface={SimpleSurface} />
      </LayoutSizingContext.Provider>
    </InsertIconContext.Provider>
  );
}
