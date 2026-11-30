"use client";

import dynamic from "next/dynamic";
import { cn } from "cn";

/** CSS 原稿由调用方保存，长度上限与编辑权限沿用所在入口的规则。 */
export type CssSourceProps = {
  value: string;
  onChange: (value: string) => void;
  /** 回传主光标所在规则的选择器，离开规则时返回空字符串。 */
  onSelectorChange?: (selector: string) => void;
  maxLength: number;
  onLimit: () => void;
  readOnly?: boolean;
  /** 基础样式允许纸张根节点和额外的排版属性。 */
  styleKind?: "base" | "custom";
  /** 供辅助技术区分基础和自定义编辑区。 */
  label?: string;
  /** 在自定义编辑区提供追加规则的入口。 */
  showAddRule?: boolean;
  className?: string;
};

/** 打开编写区时才加载 CSS 语言包，并在等待时保留可编辑区的尺寸。 */
const CssSourceEditor = dynamic(
  () => import("./css-source-editor").then((module) => module.CssSourceEditor),
  {
    ssr: false,
    loading: () => <div className="h-full rounded-lg border border-border" aria-busy="true" />,
  },
);

/** 简历和模板共用的 CSS 编写区。className 可按抽屉或弹窗调整高度。 */
export function CssSource({ className, ...editorProps }: CssSourceProps) {
  return (
    <div className={cn("h-[min(15rem,38dvh)] min-w-0", className)}>
      <CssSourceEditor {...editorProps} />
    </div>
  );
}
