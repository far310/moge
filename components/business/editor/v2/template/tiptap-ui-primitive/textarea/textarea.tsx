"use client"

import { cn } from "@/components/business/editor/v2/template/lib/tiptap-utils"
import "./textarea.scss"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="tiptap-textarea"
      className={cn("tiptap-textarea", className)}
      {...props}
    />
  )
}

export { Textarea }
