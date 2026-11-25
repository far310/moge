"use client";

import { ResumeIconNode as BaseResumeIconNode } from "@/features/editor/content/resume-icon-node";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { ResumeIcon, resumeIconMap } from "./resume-icons";

function ResumeIconView({ node }: NodeViewProps) {
  const definition =
    resumeIconMap[node.attrs.name as keyof typeof resumeIconMap];
  return (
    <NodeViewWrapper
      as="span"
      className="rich-resume-icon"
      contentEditable={false}
      role="img"
      aria-label={definition?.label || node.attrs.name}
      title={definition?.label || node.attrs.name}
    >
      <ResumeIcon name={node.attrs.name} style={{ color: node.attrs.color ?? undefined }} />
    </NodeViewWrapper>
  );
}

export const ResumeIconNode = BaseResumeIconNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ResumeIconView);
  },
});
