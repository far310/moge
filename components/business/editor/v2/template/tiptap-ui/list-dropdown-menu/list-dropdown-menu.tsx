"use client"

import { forwardRef, useCallback, useState, type ForwardedRef } from "react"
import { type Editor } from "@tiptap/react"

// --- Hooks ---
import { useTiptapEditor } from "@/components/business/editor/v2/template/hooks/use-tiptap-editor"

// --- Icons ---
import { ChevronDownIcon } from "@/components/business/editor/v2/template/tiptap-icons/chevron-down-icon"

// --- Tiptap UI ---
import { canToggleList, toggleList, type ListType } from "@/components/business/editor/v2/template/tiptap-ui/list-button"

import { useListDropdownMenu } from "@/components/business/editor/v2/template/tiptap-ui/list-dropdown-menu/use-list-dropdown-menu"

// --- UI Primitives ---
import type { ButtonProps } from "@/components/business/editor/v2/template/tiptap-ui-primitive/button"
import { Button } from "@/components/business/editor/v2/template/tiptap-ui-primitive/button"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuGroup,
} from "@/components/business/editor/v2/template/tiptap-ui-primitive/dropdown-menu"

export interface ListDropdownMenuProps extends Omit<ButtonProps, "type"> {
  /**
   * The Tiptap editor instance.
   */
  editor?: Editor
  /**
   * The list types to display in the dropdown.
   */
  types?: ListType[]
  /**
   * Whether the dropdown should be hidden when no list types are available
   * @default false
   */
  hideWhenUnavailable?: boolean
  /**
   * Callback for when the dropdown opens or closes
   */
  onOpenChange?: (isOpen: boolean) => void
  /**
   * Whether the dropdown should use a modal
   */
  modal?: boolean
}

/** 使用菜单项的选择事件切换列表，鼠标、键盘和触屏共用同一入口。 */
function ListDropdownMenuImpl(
  {
    editor: providedEditor,
    types = ["bulletList", "orderedList", "taskList"],
    hideWhenUnavailable = false,
    onOpenChange,
    modal = true,
    ...props
  }: ListDropdownMenuProps,
  ref: ForwardedRef<HTMLButtonElement>
) {
  const { editor } = useTiptapEditor(providedEditor)
  const [isOpen, setIsOpen] = useState(false)

  const { filteredLists, canToggle, activeType, isActive, isVisible, Icon } =
    useListDropdownMenu({
      editor,
      types,
      hideWhenUnavailable,
    })

  const handleOnOpenChange = useCallback(
    (open: boolean) => {
      setIsOpen(open)
      onOpenChange?.(open)
    },
    [onOpenChange]
  )

  if (!isVisible) {
    return null
  }

  return (
    <DropdownMenu modal={modal} open={isOpen} onOpenChange={handleOnOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          data-active-state={isActive ? "on" : "off"}
          role="button"
          tabIndex={-1}
          disabled={!canToggle}
          data-disabled={!canToggle}
          aria-label="列表类型"
          tooltip="列表"
          {...props}
          ref={ref}
        >
          <Icon className="tiptap-button-icon" />
          <ChevronDownIcon className="tiptap-button-dropdown-small" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start">
        <DropdownMenuGroup>
          {filteredLists.map(({ type, label, icon: ItemIcon }) => (
            <DropdownMenuItem
              key={type}
              disabled={!canToggleList(editor, type)}
              data-active-state={activeType === type ? "on" : "off"}
              onSelect={() => toggleList(editor, type)}
            >
              <ItemIcon className="tiptap-button-icon" />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export const ListDropdownMenu = forwardRef(ListDropdownMenuImpl)

ListDropdownMenu.displayName = "ListDropdownMenu"

export default ListDropdownMenu
