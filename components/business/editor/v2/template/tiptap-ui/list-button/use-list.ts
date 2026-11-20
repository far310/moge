"use client"

import { useCallback, useEffect, useState } from "react"
import { type Editor } from "@tiptap/react"
import { NodeSelection, TextSelection } from "@tiptap/pm/state"

// --- Hooks ---
import { useTiptapEditor } from "@/components/business/editor/v2/template/hooks/use-tiptap-editor"

// --- Icons ---
import { ListIcon } from "@/components/business/editor/v2/template/tiptap-icons/list-icon"
import { ListOrderedIcon } from "@/components/business/editor/v2/template/tiptap-icons/list-ordered-icon"
import { ListTodoIcon } from "@/components/business/editor/v2/template/tiptap-icons/list-todo-icon"

// --- Lib ---
import {
  isNodeInSchema,
  selectionWithinConvertibleTypes,
} from "@/components/business/editor/v2/template/lib/tiptap-utils"

export type ListType = "bulletList" | "orderedList" | "taskList"

/**
 * Configuration for the list functionality
 */
export interface UseListConfig {
  /**
   * The Tiptap editor instance.
   */
  editor?: Editor | null
  /**
   * The type of list to toggle.
   */
  type: ListType
  /**
   * Whether the button should hide when list is not available.
   * @default false
   */
  hideWhenUnavailable?: boolean
  /**
   * Callback function called after a successful toggle.
   */
  onToggled?: () => void
}

export const listIcons = {
  bulletList: ListIcon,
  orderedList: ListOrderedIcon,
  taskList: ListTodoIcon,
}

export const listLabels: Record<ListType, string> = {
  bulletList: "无序列表",
  orderedList: "有序列表",
  taskList: "任务列表",
}

export const LIST_SHORTCUT_KEYS: Record<ListType, string> = {
  bulletList: "mod+shift+8",
  orderedList: "mod+shift+7",
  taskList: "mod+shift+9",
}

/** 三种列表共用原生命令，由 Tiptap 负责互转、取消和嵌套层级。 */
const toggleListCommands = {
  bulletList: "toggleBulletList",
  orderedList: "toggleOrderedList",
  taskList: "toggleTaskList",
} as const satisfies Record<ListType, string>

/** 块选区转换成节点内部的文字范围，普通光标和多行选区保持原位。 */
function getListTextSelection(editor: Editor) {
  const { selection, doc } = editor.state
  if (!(selection instanceof NodeSelection) || selection.node.isLeaf) return null

  const inner = TextSelection.between(doc.resolve(selection.from + 1), doc.resolve(selection.to - 1))
  return inner instanceof TextSelection && inner.from > selection.from && inner.to < selection.to
    ? inner
    : null
}

/** 检查选区是否支持列表命令，同时保留原生的标题及代码块转段落能力。 */
export function canToggleList(editor: Editor | null, type: ListType): boolean {
  if (!editor?.isEditable || editor.isDestroyed || !isNodeInSchema(type, editor)) return false
  if (!selectionWithinConvertibleTypes(editor, [
    "paragraph", "heading", "bulletList", "orderedList", "taskList", "blockquote", "codeBlock",
  ])) return false

  const selection = getListTextSelection(editor)
  if (editor.state.selection instanceof NodeSelection && !selection) return false

  const chain = editor.can().chain()
  if (selection) {
    chain.command(({ tr }) => {
      tr.setSelection(selection)
      return true
    })
  }
  if (chain[toggleListCommands[type]]().run()) return true

  // can() 不会执行原生命令内部的 clearNodes；仅为可能需要先转段落的选区保留入口。
  const { doc, selection: { from, to } } = editor.state
  let needsParagraph = false
  doc.nodesBetween(from, to, (node) => {
    if (node.type.name === "heading" || node.type.name === "codeBlock") needsParagraph = true
    return !needsParagraph
  })
  return needsParagraph
}

/** 返回当前文字选区或直接选中的块是否已经是指定类型。 */
export function isListActive(editor: Editor | null, type: ListType): boolean {
  return !!editor?.isEditable && editor.isActive(type)
}

/** 在同一事务内切换列表，命令失败时保留原文和选区。 */
export function toggleList(editor: Editor | null, type: ListType): boolean {
  if (!editor || !canToggleList(editor, type)) return false

  const selection = getListTextSelection(editor)
  const changed = editor.commands.command(({ tr, commands }) => {
    if (selection) tr.setSelection(selection)
    const success = commands[toggleListCommands[type]]()
    // 原生命令可能先尝试转段落再包裹列表，失败时丢弃这次局部修改。
    if (!success) tr.setMeta("preventDispatch", true)
    return success
  })
  if (changed) editor.commands.focus()
  return changed
}

/**
 * Determines if the list button should be shown
 */
export function shouldShowButton(props: {
  editor: Editor | null
  type: ListType
  hideWhenUnavailable: boolean
}): boolean {
  const { editor, type, hideWhenUnavailable } = props

  if (!editor) return false

  if (!hideWhenUnavailable) {
    return true
  }

  if (!editor.isEditable) return false

  if (!isNodeInSchema(type, editor)) return false

  if (!editor.isActive("code")) {
    return canToggleList(editor, type)
  }

  return true
}

/**
 * Custom hook that provides list functionality for Tiptap editor
 *
 * @example
 * ```tsx
 * // Simple usage
 * function MySimpleListButton() {
 *   const { isVisible, handleToggle, isActive } = useList({ type: "bulletList" })
 *
 *   if (!isVisible) return null
 *
 *   return <button onClick={handleToggle}>Bullet List</button>
 * }
 *
 * // Advanced usage with configuration
 * function MyAdvancedListButton() {
 *   const { isVisible, handleToggle, label, isActive } = useList({
 *     type: "orderedList",
 *     editor: myEditor,
 *     hideWhenUnavailable: true,
 *     onToggled: () => console.log('List toggled!')
 *   })
 *
 *   if (!isVisible) return null
 *
 *   return (
 *     <MyButton
 *       onClick={handleToggle}
 *       aria-label={label}
 *       aria-pressed={isActive}
 *     >
 *       Toggle List
 *     </MyButton>
 *   )
 * }
 * ```
 */
export function useList(config: UseListConfig) {
  const {
    editor: providedEditor,
    type,
    hideWhenUnavailable = false,
    onToggled,
  } = config

  const { editor } = useTiptapEditor(providedEditor)
  const [isVisible, setIsVisible] = useState<boolean>(true)
  const canToggle = canToggleList(editor, type)
  const isActive = isListActive(editor, type)

  useEffect(() => {
    if (!editor) return

    const handleSelectionUpdate = () => {
      setIsVisible(shouldShowButton({ editor, type, hideWhenUnavailable }))
    }

    handleSelectionUpdate()

    editor.on("selectionUpdate", handleSelectionUpdate)

    return () => {
      editor.off("selectionUpdate", handleSelectionUpdate)
    }
  }, [editor, type, hideWhenUnavailable])

  const handleToggle = useCallback(() => {
    if (!editor) return false

    const success = toggleList(editor, type)
    if (success) {
      onToggled?.()
    }
    return success
  }, [editor, type, onToggled])

  return {
    isVisible,
    isActive,
    handleToggle,
    canToggle,
    label: listLabels[type],
    shortcutKeys: LIST_SHORTCUT_KEYS[type],
    Icon: listIcons[type],
  }
}
