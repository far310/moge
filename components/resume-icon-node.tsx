"use client";

import { ResumeIconNode as BaseResumeIconNode } from "../lib/resume-icon-node";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { ResumeIcon, resumeIconMap } from "../lib/resume-icons";

function ResumeIconView({ node }: NodeViewProps) {
  const definition =
    resumeIconMap[node.attrs.name as keyof typeof resumeIconMap];
  return (
    <NodeViewWrapper
      as="span"
      className="rich-resume-icon"
      contentEditable={false}
    >
      <ResumeIcon name={node.attrs.name} size={15} />
      <span>{definition?.label || node.attrs.name}</span>
    </NodeViewWrapper>
  );
}

export const ResumeIconNode = BaseResumeIconNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ResumeIconView);
  },
});
