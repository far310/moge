"use client"

import { useContext } from "react"
import { OverlayContainerContext } from "../../hooks/use-overlay-container"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { cn } from "@/components/business/editor/v2/template/lib/tiptap-utils"
import "@/components/business/editor/v2/template/tiptap-ui-primitive/popover/popover.scss"

function Popover({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root {...props} />
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger {...props} />
}

/** 渲染工具栏浮层，优先挂载到编辑器容器以继承主题变量。 */
function PopoverContent({
  className,
  align = "center",
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  const container = useContext(OverlayContainerContext) ?? undefined
  return (
    <PopoverPrimitive.Portal container={container}>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn("tiptap-popover", className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

export { Popover, PopoverTrigger, PopoverContent }
