"use client"

import { cn } from "@/components/business/editor/v2/template/lib/tiptap-utils"
import "@/components/business/editor/v2/template/tiptap-ui-primitive/input/input.scss"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="tiptap-input"
      className={cn("tiptap-input", className)}
      {...props}
    />
  )
}

export { Input }
