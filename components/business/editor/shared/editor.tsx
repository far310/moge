"use client";
import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { cn } from "cn";
import { ThemeColorPicker } from "./appearance/theme-color-picker";
import { PaperCustomColor } from "./appearance/paper-custom-color";
import { PaperBackgroundControl, PaperDecorationDialog } from "./appearance/paper-image-controls";
import type { PaperDecorationActions } from "@/components/business/resume/paper-decorations";
import type { ResumePhotoProps } from "@/components/business/resume/resume-photo";
import { PreviewColumns } from "./appearance/preview-columns";
import { CollapsedPaneRail } from "./collapsed-pane-rail";
import { EditorPreviewHighlight } from "./editor-preview-highlight";
import { EditorPaperPages } from "./editor-paper-pages";
import { PaperViewToggle } from "./paper-view-toggle";
import { PaperTableTools } from "../v2/template/paper-table-tools";
import { ResumeTemplateDialog } from "./resume-template-dialog";
import { TemplateGenerationDialog } from "../assistant/template-generation-dialog";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Button,
  Dropdown,
  Drawer,
  Header,
  Label,
  Separator,
  Switch,
  Popover,
  Tooltip,
  RadioGroup,
  Radio,
  TextField,
  Input,
} from "@heroui/react";
import { StudioSelect } from "@/components/ui/selection/studio-select";
import { StudioSegments } from "@/components/ui/selection/studio-segments";
import { SettingSlider } from "@/components/ui/forms/setting-slider";
import { ToolButton } from "@/components/ui/actions/tool-button";
import { LibrarySearch } from "@/components/ui/forms/library-search";
import { PhotoUploadDialog } from "@/components/business/resume/photo-upload";
import { ResumeShare } from "@/components/business/sharing/resume-share";
import type { Editor as TiptapEditor } from "@tiptap/react";
import { pluginInfo, resumeFontOptions, densityPresets } from "@/features/editor/config/appearance";
import { readEditorPreference, writeEditorPreference } from "@/features/editor/preferences/storage";
import type { EditorCloudSession } from "@/types/business/editor/session";
import dayjs from "dayjs";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Code2,
  Eye,
  Download,
  History,
  Save,
  Palette,
  SlidersHorizontal,
  Puzzle,
  Plus,
  Upload,
  FileText,
  ShieldCheck,
  ImagePlus,
  Images,
  IdCard,
  Trash2,
  Undo2,
  Search,
  Copy,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  Printer,
  Maximize2,
  Type,
  FileCode2,
  ScanLine,
  RefreshCw,
  Minus,
  Focus,
  AlignLeft,
  Languages,
  SquareCode,
  CaseSensitive,
  LoaderCircle,
  LayoutTemplate,
} from "lucide-react";
import { Brand } from "@/components/common/layout/public-shell";
import { BrandLoading } from "@/components/common/loading/folded-paper-loader";
import { Dialog } from "@/components/ui/overlay/dialog";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import type { PaperDrop } from "@/components/business/resume/paper-design";
import { moveResumeColumnItem, moveResumeColumnItemOutside, moveResumeHeaderItem, moveResumeLayoutGroup, moveResumeLayoutItem, moveResumeRowItemIntoColumn, swapResumeLayout } from "@/features/resume/markdown/markdown";
import { columnWidthKey, layoutRowFallbackKey, sidebarWidth as sidebarWidthLimits } from "@/features/resume/markdown/section-column";
import { readPaperStyles } from "@/features/resume/rendering/paper-styles";
import { initialPhotoScale } from "@/features/resume/rendering/photo";
import { adjustSectionPosition, getSectionPlacementKeys, type FreeLayoutAdjustment, type SectionPosition } from "@/features/resume/rendering/section-position";
import { replaceParallelWidths } from "@/features/resume/markdown/parallel-layout";
import type { PaperParallelResize } from "@/components/business/resume/paper-parallel-grid";
import { applyMarkdownColumnStyle, remapColumnStyleWidths } from "@/features/editor/content/markdown-layout-selection";
import { resumeMarkdownLimit } from "@/features/resume/markdown/image";
import { MarkdownToolbar } from "./markdown-toolbar";
import { readEditorHeadings } from "@/features/editor/content/tiptap-extensions";
import { Selection as ProseMirrorSelection } from "@tiptap/pm/state";
import { syncMarkdown } from "@/features/editor/content/markdown-sync";
import { project } from "@/features/editor/collaboration/content";
import { applyCollaborativeTranslation, remapTranslationAppearance } from "@/features/resume/translation/translation-layout";
import { MarkdownSource, type MarkdownSourceHandle } from "./markdown-source";
import { EditorSections } from "./editor-sections";
import { ResumeTranslation } from "@/components/business/resume/resume-translation";
import { useLibrary, updateResume, saveVersion as saveLocalVersion, restoreVersion as restoreLocalVersion, exportBackup, editorStore } from "@/features/resume/library/store";
import { downloadFile } from "@/lib/browser/download-file";
import { defaultAppearance, fileName, pluginIds } from "@/features/resume/model/model";
import { templateBaseStyle } from "@/features/templates/config/template-workbench";
import { applyGeneratedTemplateAppearance, applyPublishedTemplateAppearance } from "@/features/templates/config/published-appearance";
import type { GeneratedResumeTemplate } from "@/features/templates/config/generation";
import type { Appearance, Resume, Snapshot } from "@/types/business/resume/model";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { themes } from "@/features/resume/config/themes";
import { checkMarkdown, fixIssues, writingHints } from "@/features/resume/markdown/checker";
import {
  resumeIconDefinitions,
} from "@/components/business/resume/resume-icons";
import type { ResumeIconCategory } from "@/types/business/resume/icons";
import { getPaperSize, paperSizes, paperColors } from "@/features/resume/rendering/paper";
import { getOutputPaperPages, getPaperPages, nextPaperFitScale } from "@/features/resume/rendering/paper-layout";
import type { PaperPage } from "@/features/resume/rendering/pagination";
import {
  getResumeOutline,
  moveResumeSection,
  placeResumeSection,
  placeResumeColumnSection,
  placeResumeSubsection,
  addResumeSection,
} from "@/features/resume/model/resume-sections";
import { useNotice } from "@/components/common/feedback/notice-provider";
import { CssSource } from "./css-source";
import { CssDesignDialog, resumeCssLimit } from "./css-design-dialog";
// 异步加载可视化编辑器，保持源码模式可先使用。
const SimpleEditor = dynamic(
  () => import("../v2/template/simple-editor").then((m) => m.SimpleEditor),
  { ssr: false },
);
type ModalName =
  | "export"
  | "history"
  | "icons"
  | "check"
  | "section"
  | "css"
  | "translate"
  | "template"
  | "generate-template"
  | null;

/** 双栏展开时沿用左栏占比的本地偏好，限制两栏的最小可用宽度。 */
const editorSplitLimits = { min: 30, max: 70, center: 50, snapDistance: 16 };
/** 分栏身份独立于左右位置，交换位置后仍保留相同的功能。 */
type EditorPane = "editor" | "preview";

/** 松手时至多在离边缘 224px 的范围内收进图标栏，窄屏按占比缩小该范围。 */
const paneRail = { width: 48, collapsePercent: 20, collapseMaxDistance: 224 };

/** 把左栏占比限制在桌面分栏支持的范围内。 */
function clampEditorSplit(value: number) {
  return Math.min(editorSplitLimits.max, Math.max(editorSplitLimits.min, value));
}

/** 将指针位移换算成左栏占比，拖动时允许两侧缩到图标栏宽度。 */
function getDraggedSplit(
  { x, width, startSplit }: {
    x: number;
    width: number;
    startSplit: number;
  },
  clientX: number,
) {
  const railPercent = ((paneRail.width + 0.5) / width) * 100;
  const split = startSplit + ((clientX - x) / width) * 100;
  return Math.min(100 - railPercent, Math.max(railPercent, split));
}

/** 基础样式切换时暂存的纸面字段，与外观校验共用类型。 */
type CustomTemplateAppearance = NonNullable<Appearance["customBaseAppearance"]>;

/** 模板草稿作为受控文档接入工作区，保存与发布由调用方负责。 */
export type TemplateEditorDocument = {
  resume: Resume;
  defaultAppearance: Appearance;
  customAppearance: CustomTemplateAppearance | null;
  update: (patch: Parameters<typeof updateResume>[1] & { customAppearance?: CustomTemplateAppearance | null }) => void;
  save: () => void;
  status: string;
  busy: boolean;
  /** 审核中仍可预览和切换视图，禁止写入草稿。 */
  readOnly?: boolean;
  /** 返回当前工作台所属的模板列表。 */
  backHref?: string;
  backLabel?: string;
  /** 从模板列表进入新稿件时直接打开生成弹窗。 */
  openGeneration?: boolean;
  actions: ReactNode;
};

/** 本地与云端简历沿用现有保存会话。 */
export function Editor({ id, cloud }: {
  id: string;
  cloud?: EditorCloudSession;
}) {
  const local = useLibrary();
  return <EditorWorkspace id={id} cloud={cloud} local={local} />;
}

/** 模板复用 V2 工作区，草稿状态由模板表单提供。 */
export function TemplateEditor({ document }: { document: TemplateEditorDocument }) {
  return (
    <>
      <template data-moge-style="editor" />
      <EditorWorkspace id={document.resume.id} template={document} />
    </>
  );
}

/** 共用正文、版式和分栏状态，连续和分页预览都能定位正在编辑的正文。 */
function EditorWorkspace({ id, cloud, local, template }: {
  id: string;
  cloud?: EditorCloudSession;
  local?: ReturnType<typeof useLibrary>;
  template?: TemplateEditorDocument;
}) {
  const ready = !!(template || cloud || local?.ready);
  const saveState = cloud?.saveState ?? local?.saveState;
  const resume = template?.resume ?? cloud?.resume ?? local?.library.resumes.find((r) => r.id === id);
  const editable = !cloud?.readOnly && !template?.busy && !template?.readOnly;
  const notice = useNotice();
  const [mode, setMode] = useState<"source" | "visual">(
    template || cloud ? "visual" : "source",
  );
  const [tab, setTab] = useState<"theme" | "style" | "plugins">("style");
  const [modal, setModal] = useState<ModalName>(
    template?.openGeneration && editable ? "generate-template" : null,
  );
  const [settings, setSettings] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState(false);
  const templateApplication = useRef(false);
  const [mobile, setMobile] = useState<"edit" | "preview">("edit");
  const [format, setFormat] = useState<"pdf" | "png" | "md">("pdf");
  const [busy, setBusy] = useState(false);
  const [editorSplit, setEditorSplit] = useState(editorSplitLimits.center);
  // 临时拖动宽度独立于已保存的展开宽度，收起后才能恢复原比例。
  const [draggedSplit, setDraggedSplit] = useState<number | null>(null);
  const [settlingSplit, setSettlingSplit] = useState(false);
  const [collapsedPane, setCollapsedPane] = useState<EditorPane | null>(null);
  const resizePhase = draggedSplit !== null
    ? "dragging"
    : settlingSplit ? "settling" : undefined;
  const [panesReversed, setPanesReversed] = useState(false);
  const leftPane: EditorPane = panesReversed ? "preview" : "editor";
  const rightPane: EditorPane = panesReversed ? "editor" : "preview";
  const collapsedSide = collapsedPane === null
    ? undefined
    : collapsedPane === leftPane ? "left" : "right";
  const [zoom, setZoom] = useState<number | null>(null);
  const [scale, setScale] = useState(0.65);
  const [paperHeight, setPaperHeight] = useState(getPaperSize().height);
  // 实际页数和换页边界源自同一张可编辑纸面。
  const [pages, setPages] = useState<PaperPage[]>([]);
  const [previewView, setPreviewView] = useState<"continuous" | "paged" | null>(null);
  const [editingFreeLayout, setEditingFreeLayout] = useState(false);
  const freeLayout = editable && editingFreeLayout;
  // 打印使用无编辑内边距的独立切片，结束后直接恢复预览页。
  const [printPages, setPrintPages] = useState<PaperPage[] | null>(null);
  const printing = printPages !== null;
  const visiblePages = printPages ?? pages;
  const pageCount = Math.max(1, pages.length);
  // 原模板入口允许单页手动查看纸张边界，默认仍随内容页数选择视图。
  const canSwitchPreview = pages.length > 0 && (Boolean(template) || pageCount > 1);
  const pagedPreview = canSwitchPreview && (previewView === "paged" || (previewView === null && pageCount > 1));
  const pagedPrint = printing && printPages.length > 1;
  const [fitScale, setFitScale] = useState(1);
  const [iconSearch, setIconSearch] = useState("");
  const [iconCategory, setIconCategory] = useState<"全部" | ResumeIconCategory>(
    "全部",
  );
  // 打开时提取一次内置规则，避免编辑过程中的预览改动反写基础源码。
  const [paperStyles, setPaperStyles] = useState<ReturnType<typeof readPaperStyles> | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    name: string;
    text: string;
  } | null>(null);
  const [resetStyle, setResetStyle] = useState(false);
  const [snapshotId, setSnapshotId] = useState("");
  const [sourceHistory, setSourceHistory] = useState({
    undo: false,
    redo: false,
  });
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [currentSection, setCurrentSection] = useState(0);
  const [sectionTitle, setSectionTitle] = useState("");
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1100px)");
    setNarrow(media.matches);
    const changed = () => {
      setNarrow(media.matches);
    };
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  const paperZone = useRef<HTMLDivElement>(null);
  // 换位时只测量当前节点的几何位置，保留已挂载的编辑器和预览。
  const contentEditor = useRef<HTMLElement>(null);
  const paneSwapAnimations = useRef<Animation[]>([]);
  const editorBody = useRef<HTMLDivElement>(null);
  const splitHandle = useRef<HTMLDivElement>(null);
  // 一次手势只测量一次分栏布局，移动事件合并到下一帧提交。
  const resizeDrag = useRef<{
    pointerId: number;
    x: number;
    width: number;
    startSplit: number;
    nextSplit: number;
    frame: number | null;
  } | null>(null);
  const sourceRef = useRef<MarkdownSourceHandle>(null);
  // 同步选区两端，区分同一光标位置下的单块与多块格式。
  const [sourceSelection, setSourceSelection] = useState({ head: 0, anchor: 0 });
  const previewRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  // 从工具栏管理全部装饰图，或通过纸面双击直接更换其中一张。
  const [decorationDialog, setDecorationDialog] = useState<{ id?: string } | null>(null);
  const rich = useRef<TiptapEditor | null>(null);
  const [visualReady, setVisualReady] = useState(false);
  useEffect(() => {
    const savedSplit = Number(readEditorPreference("moge-editor-split"));
    if (Number.isFinite(savedSplit) && savedSplit === clampEditorSplit(savedSplit)) {
      setEditorSplit(savedSplit);
    }
    setPanesReversed(readEditorPreference("moge-editor-reversed") === "true");
  }, []);
  /** 取消换位的视觉偏移，让拖拽和收起直接接手实际布局。 */
  const stopPaneSwap = useCallback(() => {
    for (const animation of paneSwapAnimations.current) animation.cancel();
    paneSwapAnimations.current = [];
  }, []);

  /** 提交换位并保存偏好，桌面上从两栏当前的可见位置滑到新位置。 */
  const togglePanesReversed = () => {
    if (resizeDrag.current) return;
    const animate = window.matchMedia(
      "screen and (min-width: 851px) and (prefers-reduced-motion: no-preference)",
    ).matches;
    const next = !panesReversed;
    const elements = [contentEditor.current, paperZone.current, splitHandle.current];
    // 先测量动画中的位置，连续换向时可从当前画面接着走。
    const before = animate ? elements.map((element) => element?.getBoundingClientRect()) : [];
    stopPaneSwap();
    /** 在同一帧提交新的网格区域，随后以 transform 衔接两次测量。 */
    const applySwap = () => {
      setSettlingSplit(false);
      setPanesReversed(next);
    };
    if (animate) {
      flushSync(applySwap);
      const after = elements.map((element) => element?.getBoundingClientRect());
      elements.forEach((element, index) => {
        const from = before[index];
        const to = after[index];
        if (!element || !from || !to?.width) return;
        const offset = from.left - to.left;
        const scale = from.width / to.width;
        if (offset === 0 && scale === 1) return;
        paneSwapAnimations.current.push(element.animate(
          [
            { transform: `translateX(${offset}px) scaleX(${scale})`, transformOrigin: "left center" },
            { transform: "none", transformOrigin: "left center" },
          ],
          { duration: 280, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
        ));
      });
    } else {
      applySwap();
    }
    writeEditorPreference("moge-editor-reversed", String(next));
  };
  // 离开编辑器时取消拖动帧和换位动画。
  useEffect(() => {
    return () => {
      const frame = resizeDrag.current?.frame;
      if (frame != null) cancelAnimationFrame(frame);
      stopPaneSwap();
    };
  }, [stopPaneSwap]);

  /** 从分隔条的实际位置开始拖动，允许按下时直接打断松手动画。 */
  const startEditorResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || resizeDrag.current) return;
    stopPaneSwap();
    const body = editorBody.current?.getBoundingClientRect();
    if (!body?.width) return;
    const handle = event.currentTarget.getBoundingClientRect();
    const split = ((handle.x + handle.width / 2 - body.x) / body.width) * 100;
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeDrag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      width: body.width,
      startSplit: split,
      nextSplit: split,
      frame: null,
    };
    setDraggedSplit(split);
  };

  /** 每帧用最新的指针坐标更新两栏宽度，拖动中不加过渡。 */
  const moveEditorResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = resizeDrag.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.nextSplit = getDraggedSplit(drag, event.clientX);
    if (drag.frame !== null) return;
    drag.frame = requestAnimationFrame(() => {
      drag.frame = null;
      setDraggedSplit(drag.nextSplit);
    });
  };

  /** 松手提交宽度或收起靠近边缘的一栏，取消手势时回到原布局。 */
  const endEditorResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = resizeDrag.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    resizeDrag.current = null;
    if (drag.frame !== null) cancelAnimationFrame(drag.frame);

    setDraggedSplit(null);
    if (event.type !== "pointerup" || event.clientX === drag.x) {
      setSettlingSplit(true);
      return;
    }

    const finalSplit = getDraggedSplit(drag, event.clientX);
    const collapseThreshold = Math.min(
      paneRail.collapsePercent,
      (paneRail.collapseMaxDistance / drag.width) * 100,
    );
    const pane = finalSplit <= collapseThreshold
      ? leftPane
      : 100 - finalSplit <= collapseThreshold ? rightPane : null;
    if (pane) {
      splitHandle.current?.focus({ preventScroll: true });
      setSettlingSplit(true);
      setCollapsedPane(pane);
      return;
    }

    // 越过正常双栏下限但未到收起阈值时，松手回到可用的双栏宽度。
    const distanceToCenter = (Math.abs(finalSplit - editorSplitLimits.center) * drag.width) / 100;
    const next = distanceToCenter <= editorSplitLimits.snapDistance
      ? editorSplitLimits.center
      : clampEditorSplit(finalSplit);
    setSettlingSplit(next !== finalSplit);
    setCollapsedPane(null);
    setEditorSplit(next);
    writeEditorPreference("moge-editor-split", String(next));
  };

  /** 专注写作、图标栏与键盘共用分栏状态，避免焦点留在即将隐藏的按钮上。 */
  const changeCollapsedPane = (pane: EditorPane | null, animate: boolean) => {
    if (resizeDrag.current) return;
    stopPaneSwap();
    splitHandle.current?.focus({ preventScroll: true });
    setSettlingSplit(animate);
    setCollapsedPane(pane);
  };

  /** 桌面专注写作就是收起预览；手机保留系统已有的单栏切换。 */
  const focusWriting = () => {
    if (window.matchMedia("(max-width: 850px)").matches) {
      setMobile("edit");
      return;
    }
    changeCollapsedPane("preview", true);
  };

  /** 方向键移动分隔条，Home / End 调整编辑区宽度，Alt + Enter 交换位置。 */
  const resizeEditorWithKeyboard = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (resizeDrag.current) return;
    const step = event.shiftKey ? 5 : 1;
    let next: number;
    switch (event.key) {
      case "Enter":
        event.preventDefault();
        if (event.altKey) {
          if (!event.repeat) togglePanesReversed();
          return;
        }
        changeCollapsedPane(
          collapsedPane ? null : event.shiftKey ? "editor" : "preview",
          false,
        );
        return;
      case "ArrowLeft":
        next = editorSplit - step;
        break;
      case "ArrowRight":
        next = editorSplit + step;
        break;
      case "Home":
        next = panesReversed ? editorSplitLimits.max : editorSplitLimits.min;
        break;
      case "End":
        next = panesReversed ? editorSplitLimits.min : editorSplitLimits.max;
        break;
      default:
        return;
    }
    event.preventDefault();
    next = clampEditorSplit(next);
    stopPaneSwap();
    setSettlingSplit(false);
    setCollapsedPane(null);
    setEditorSplit(next);
    writeEditorPreference("moge-editor-split", String(next));
  };
  // 偏好存储的是左栏宽度，无障碍读数始终描述编辑区。
  const visibleSplit = draggedSplit ?? editorSplit;
  const restingCollapsedPane = draggedSplit === null ? collapsedPane : null;
  const editorWidthPercent = Math.round(panesReversed ? 100 - visibleSplit : visibleSplit);
  const splitValue = restingCollapsedPane === "editor"
    ? 0
    : restingCollapsedPane === "preview" ? 100 : editorWidthPercent;
  const splitValueText = restingCollapsedPane === null
    ? `编辑区 ${editorWidthPercent}%，预览区 ${100 - editorWidthPercent}%`
    : `${restingCollapsedPane === "editor" ? "编辑区" : "预览"}已收起，按 Enter 展开`;
  // 用户切换后才聚焦，兼容正文已经挂载和首次异步载入两种时序。
  const focusSourceOnSwitch = useRef(false);
  const focusVisualOnSwitch = useRef(false);
  /** 正文挂载后恢复焦点，避免移动端聚焦时派发基于旧文档的事务。 */
  const focusPendingVisual = useCallback(() => {
    const editor = rich.current;
    if (!focusVisualOnSwitch.current || !editor?.isEditable || editor.isDestroyed) return;
    focusVisualOnSwitch.current = false;
    // 直接聚焦编辑视图，复用当前选区并保持正文滚动位置。
    editor.view.focus();
  }, []);
  useEffect(() => {
    if (mobile !== "edit") return;
    if (mode === "visual" && visualReady) focusPendingVisual();
    if (mode === "source" && focusSourceOnSwitch.current) {
      focusSourceOnSwitch.current = false;
      sourceRef.current?.focus();
    }
  }, [mode, mobile, visualReady, focusPendingVisual]);
  /** 记录实例是否就绪；等正文显示后再恢复用户切换时请求的焦点。 */
  const onRichReady = useCallback((editor: TiptapEditor | null) => {
    rich.current = editor;
    setVisualReady(editor !== null);
  }, []);
  const appearance = resume?.appearance || defaultAppearance;
  // 图片读取和滑块更新可能交错，写入时始终基于最新外观合并。
  const latestAppearance = useRef(appearance);
  useLayoutEffect(() => { latestAppearance.current = appearance; }, [appearance]);
  // 旧简历的自定义 CSS 可能没有基础样式标记，需要作为自定义样式暂存。
  const customBaseStyle = templateBaseStyle(appearance).id === "custom" ||
    (!template && !appearance.templateBaseStyle && Boolean(appearance.css || appearance.baseCss));
  const paper = getPaperSize(appearance.paperSize);
  const density = densityPresets.find(
    (preset) =>
      appearance.fontSize === preset.fontSize &&
      Math.abs(appearance.lineHeight - preset.lineHeight) < 0.001 &&
      appearance.pagePadding === preset.pagePadding,
  );
  const markdown =
    cloud && mode === "source" ? cloud.sourceDraft : resume?.markdown || "";
  const outline = useMemo(() => getResumeOutline(markdown), [markdown]);
  // 只有页眉的简历也可以开启自由布局。
  const hasFreeBlocks = useMemo(() => getSectionPlacementKeys(markdown).size > 0, [markdown]);
  const activeSection = Math.min(
    currentSection,
    Math.max(0, outline.length - 1),
  );
  const issues = useMemo(() => checkMarkdown(markdown), [markdown]);
  const hints = useMemo(() => writingHints(markdown), [markdown]);
  const history = cloud?.history ?? local?.library.history[id] ?? [];
  const persistResume = useCallback(
    (patch: Parameters<typeof updateResume>[1]) => {
      if (template) template.update(patch);
      else if (cloud) cloud.update(patch);
      else updateResume(id, patch);
    },
    [cloud, id, template],
  );
  const saveEditorVersion = useCallback(
    (label?: string) =>
      // 模板的表单保留当前编辑状态，只有显式保存才生成后台草稿。
      template ? Promise.resolve(true) : cloud ? cloud.saveVersion(label) : saveLocalVersion(id, label),
    [cloud, id, template],
  );
  // 等待备份时协作权限和插件仍可能变化，提交时读取当前简历状态。
  const templateTarget = useRef({ id, editable, markdown, plugins: resume?.plugins, persistResume });
  useLayoutEffect(() => {
    templateTarget.current = { id, editable, markdown, plugins: resume?.plugins, persistResume };
  }, [id, editable, markdown, resume?.plugins, persistResume]);
  const restoreEditorVersion = useCallback(
    (snapshot: Snapshot) =>
      cloud
        ? cloud.restoreVersion(snapshot)
        : restoreLocalVersion(id, snapshot),
    [cloud, id],
  );
  const iconCategories = ["全部", "联系", "经历", "社交", "成就"] as const;
  const filteredResumeIcons = useMemo(
    () =>
      resumeIconDefinitions.filter(
        ({ name, label, category }) =>
          (iconCategory === "全部" || category === iconCategory) &&
          `${name} ${label}`
            .toLowerCase()
            .includes(iconSearch.trim().toLowerCase()),
      ),
    [iconCategory, iconSearch],
  );
  const selectedSnapshot = history.find((s) => s.id === snapshotId);
  const change = useCallback(
    (text: string) => {
      if (text.length > 150000) {
        notice("简历内容最多 150,000 字符");
        return;
      }
      if (cloud) {
        if (cloud.readOnly) return;
        if (mode === "source") cloud.setSourceDraft(text);
        if (rich.current) syncMarkdown(rich.current, text);
        return;
      }
      if (editable) persistResume({ markdown: text });
    },
    [notice, cloud, mode, editable, persistResume],
  );
  function sourceChange(text: string) {
    if (sourceRef.current) sourceRef.current.setText(text);
    else change(text);
  }
  function undoSource() {
    sourceRef.current?.undo();
  }
  function redoSource() {
    sourceRef.current?.redo();
  }
  /** 使用光标更新目录高亮，同时将选区变化通知源码工具栏。 */
  function trackSourceSelection(position: number, anchor: number) {
    setSourceSelection({ head: position, anchor });
    const index = outline.findLastIndex((section) => section.start <= position);
    setCurrentSection(Math.max(0, index));
  }
  /** 根据章节索引定位顶层或栏内标题，保留页眉锚点和添加章节后的空段落入口。 */
  function selectSection(
    index: number,
    text = markdown,
    cursor?: number,
    focus = true,
  ) {
    const section = getResumeOutline(text)[index];
    if (!section) return;
    setCurrentSection(index);
    if (mode === "visual" && rich.current) {
      const editor = rich.current;
      const heading = readEditorHeadings(editor.state.doc)[index];
      if (heading) {
        const { node, position } = heading;
        const chain = editor.chain();
        if (focus) chain.focus();
        if (section.headerMarker) {
          const { doc } = editor.state;
          const afterAnchor = doc.resolve(position + node.nodeSize);
          const selection = ProseMirrorSelection.findFrom(afterAnchor, 1, true);
          if (selection) chain.setTextSelection(selection.from).scrollIntoView().run();
          return;
        }
        if (cursor !== undefined) {
          const paragraphPosition = position + node.nodeSize;
          chain
            .insertContentAt(paragraphPosition, { type: "paragraph" })
            .setTextSelection(paragraphPosition + 1)
            .scrollIntoView()
            .run();
          return;
        }
        chain
          .setTextSelection({
            from: position + 1,
            to: position + node.nodeSize - 1,
          })
          .scrollIntoView()
          .run();
      }
      return;
    }
    sourceRef.current?.select(
      cursor ?? section.start,
      cursor ?? section.headingEnd,
      focus,
    );
  }

  function commitSectionChange(text: string) {
    if (mode === "visual" && rich.current)
      rich.current.commands.setContent(text, { contentType: "markdown" });
    else sourceChange(text);
  }
  /** 用纸面落点更新简历或模板原稿，两种模式各自沿用原有事务与撤销历史。 */
  function applyPaperPlacement(source: PaperDrop, target: PaperDrop) {
    if (!editable || source.start === undefined) return;
    const outsideColumn = target.kind === "column-frame" || target.kind === "section" || target.kind === "header-lane";
    let text: string | null;
    switch (source.kind) {
      case "header-lane":
      case "column-lane":
      case "column-frame":
        return;
      case "layout-group":
        text = moveResumeLayoutGroup(markdown, source.group, target);
        break;
      case "column-item":
        // 纸面和可视化正文编辑同一组独立双栏，沿用下面的原稿同步事务。
        text = outsideColumn
          ? moveResumeColumnItemOutside(markdown, source.group, source.start, false, target)
          : moveResumeColumnItem(markdown, source.group, source.start, target.side, target.start, target.after);
        break;
      case "column-section":
        text = outsideColumn
          ? moveResumeColumnItemOutside(markdown, source.group, source.start, true, target)
          : placeResumeColumnSection(markdown, source.group, source.start, target.side, target.start, target.after);
        break;
      case "section":
        text = placeResumeSection(markdown, source.start, target.side, target.start, target.after);
        break;
      case "subsection":
        text = target.start === undefined ? null : placeResumeSubsection(markdown, source.start, target.start, target.after, target.intoChapter);
        break;
      case "row-item": {
        if (target.kind === "column-lane" || target.kind === "column-item" || target.kind === "column-section") {
          text = moveResumeRowItemIntoColumn(markdown, source.group, source.start, source.header, target);
          break;
        }
        const header = source.header === undefined ? undefined : outline.find((section) => section.level === 1 && section.start === source.header);
        if (header) {
          // 页眉内的落点用相对偏移，替换时保留同一份原稿中的后续章节。
          const updated = moveResumeHeaderItem(markdown.slice(header.start, header.end), source.start - header.start, {
            ...target,
            start: target.start === undefined ? undefined : target.start - header.start,
          });
          text = updated === null ? null : markdown.slice(0, header.start) + updated + markdown.slice(header.end);
        } else {
          text = source.header === undefined
            ? moveResumeLayoutItem(markdown, source.group, source.start, target.side, target.start, target.after)
            : null;
        }
        break;
      }
      case "row":
        text = swapResumeLayout(markdown, source.group, source.side === "right" ? source.start : target.start);
        break;
    }
    if (!text) return;
    if (text.length > 150000) {
      notice("简历内容最多 150,000 字符");
      return;
    }
    if (mode === "visual" && rich.current) syncMarkdown(rich.current, text);
    else sourceChange(text);
  }

  /** 纸面列宽写入对应原稿围栏，沿用两种正文模式的事务与保存。 */
  function applyPaperParallelResize(change: PaperParallelResize) {
    if (!editable) return;
    const text = replaceParallelWidths(markdown, change);
    if (!text || text === markdown) return;
    if (text.length > resumeMarkdownLimit) {
      notice("简历内容最多 150,000 字符");
      return;
    }
    if (mode === "visual" && rich.current) syncMarkdown(rich.current, text);
    else sourceChange(text);
  }

  /** 读取当前纸面的基础样式，交给独立的 CSS 工作台编辑和预览。 */
  function openCssEditor() {
    setPaperStyles(readPaperStyles(
      paperZone.current?.querySelector(".resume-paper"),
      appearance.baseCss,
    ));
    setModal("css");
  }

  /** 模板应用到草稿，普通简历先保留历史快照再写入排版设置。 */
  async function applyCssStyles(styles: Pick<Appearance, "css" | "baseCss">) {
    if (!editable || !resume) return;
    if (template) {
      setAppearance(styles);
    } else {
      if (!(await saveEditorVersion("应用 CSS 前备份"))) return;
      persistResume({
        appearance: { ...appearance, ...styles },
        plugins: [...new Set([...resume.plugins, "css" as const])],
      });
      notice("简历样式已应用");
    }
    setModal(null);
  }

  /** 为普通简历备份旧版式，再应用新模板，正文继续使用原稿。 */
  async function applyResumeTemplate(selected: ResumeTemplate | GeneratedResumeTemplate) {
    if (!editable || template || !resume || templateApplication.current) return;
    templateApplication.current = true;
    setApplyingTemplate(true);
    try {
      if (!(await saveEditorVersion("更换模板前备份"))) {
        if (!cloud) notice("保存原版式失败，请重试");
        return;
      }
      const target = templateTarget.current;
      if (target.id !== id || !target.editable || !target.plugins) return;
      // 等待历史备份期间可能收到协作修改，按最新章节顺序映射生成的纸面。
      const next = "id" in selected
        ? applyPublishedTemplateAppearance(latestAppearance.current, selected)
        : applyGeneratedTemplateAppearance(latestAppearance.current, target.markdown, selected);
      const enableCss = (next.css || next.baseCss) && !target.plugins.includes("css");
      latestAppearance.current = next;
      target.persistResume({
        appearance: next,
        ...(enableCss ? { plugins: [...target.plugins, "css"] } : {}),
      });
      // 旧纸面的自由布局坐标随备份保留，预览回到新模板的自然排版。
      setEditingFreeLayout(false);
      setModal(null);
      notice("模板版式已应用");
    } catch (cause) {
      notice((cause as Error).message || "应用模板失败，请重试");
    } finally {
      templateApplication.current = false;
      setApplyingTemplate(false);
    }
  }

  /** 移动后按真实源码位置重新定位章节，兼容顶层章节携带双栏一起移动。 */
  function moveSection(from: number, to: number) {
    const result = moveResumeSection(markdown, from, to);
    if (!result) return null;
    if (result.markdown.length > 150000) {
      notice("简历内容最多 150,000 字符");
      return null;
    }
    void saveEditorVersion("调整章节顺序前备份");
    commitSectionChange(result.markdown);
    const index = getResumeOutline(result.markdown).findIndex((section) => section.start === result.section.start);
    requestAnimationFrame(() => selectSection(index, result.markdown, undefined, false));
    return index;
  }
  /** 在当前章节的正文容器里添加标题，并恢复到新标题下方继续写作。 */
  function addSection(title: string) {
    const result = addResumeSection(markdown, title, activeSection);
    if (result.markdown.length > 150000) {
      notice("简历内容最多 150,000 字符");
      return;
    }
    void saveEditorVersion("添加章节前备份");
    commitSectionChange(result.markdown);
    setModal(null);
    const index = getResumeOutline(result.markdown).findIndex(
      (section) => section.start === result.start,
    );
    setCurrentSection(index);
    // Wait for the dialog to return focus before placing the writing cursor.
    setTimeout(() => selectSection(index, result.markdown, result.cursor), 0);
  }
  /** 合并并保存外观改动，函数补丁适用于依赖最新值的装饰图列表。 */
  function setAppearance(patch: Partial<Appearance> | ((current: Appearance) => Partial<Appearance>)) {
    if (!editable) return;
    const current = latestAppearance.current;
    const next = { ...current, ...(typeof patch === "function" ? patch(current) : patch) };
    latestAppearance.current = next;
    persistResume({ appearance: next });
  }
  /** 纸面只提交目标图片的几何变化，保留其他装饰图。 */
  const decorationActions: PaperDecorationActions | undefined = editable ? {
    onChange: (id, changes) => setAppearance((current) => ({
      paperDecorations: (current.paperDecorations ?? []).map((image) => image.id === id ? { ...image, ...changes } : image),
    })),
    onEdit: (id) => setDecorationDialog({ id }),
  } : undefined;
  /** 连续纸面和分页纸面共享证件照的编辑与保存动作。 */
  const photoActions: Pick<ResumePhotoProps,
    "onPositionChange" | "onScaleChange" | "onTransformChange" | "onLockChange" | "onEdit"
  > | undefined = editable ? {
    onPositionChange: (photoPosition) => setAppearance({ photoPosition }),
    onScaleChange: (photoScale, photoPosition, photoScaleY) => setAppearance({ photoScale, photoPosition, photoScaleY }),
    onTransformChange: (photoTransform) => setAppearance({ photoTransform }),
    onLockChange: (photoLocked) => setAppearance({ photoLocked }),
    onEdit: () => setPhotoOpen(true),
  } : undefined;
  const flowPhotoActions = pagedPreview ? undefined : photoActions;
  /** 原视图可直接开启自由布局，关闭时清除自定义位置、尺寸及固定状态。 */
  function toggleFreeLayout(enabled: boolean) {
    setEditingFreeLayout(enabled);
    if (!enabled && appearance.sectionPositions && Object.keys(appearance.sectionPositions).length > 0) {
      setAppearance({ sectionPositions: {} });
    }
  }
  /** 保存整章的纸面位置和宽高，清除后章节立即恢复默认排版。 */
  function changeSectionPosition(key: string, value: SectionPosition | null) {
    const sectionPositions = { ...appearance.sectionPositions };
    if (value) sectionPositions[key] = value;
    else delete sectionPositions[key];
    setAppearance({ sectionPositions });
  }
  /** 分页手柄仅修改本次操作涉及的坐标或尺寸，并尊重已固定的章节。 */
  function adjustPagedSection(key: string, change: FreeLayoutAdjustment) {
    const next = adjustSectionPosition(appearance.sectionPositions?.[key], change);
    if (next !== undefined) changeSectionPosition(key, next);
  }
  /** 纸面和可视化编辑区以相同的实例键更新、保存传统布局的比例。 */
  const resizeLayoutColumn = useCallback((key: string, left: number) => {
    if (!editable || appearance.columnWidths?.[key] === left) return;
    persistResume({ appearance: { ...appearance, columnWidths: { ...appearance.columnWidths, [key]: left } } });
  }, [appearance, editable, persistResume]);

  /** 应用基础样式预设，并按当前工作区暂存自定义外观。双栏与工具栏共用可编辑栏位。 */
  function applyTheme(theme: (typeof themes)[number]) {
    if (!editable) return;
    const next = theme.style === "columns" ? applyMarkdownColumnStyle(markdown) : markdown;
    if (next.length > resumeMarkdownLimit) {
      notice("分栏后会超过简历内容上限");
      return;
    }
    const patch: Partial<Appearance> = {
      theme: theme.id,
      layout: theme.style,
      // 模板专属规则会覆盖预设，切换期间将两份 CSS 随自定义外观暂存。
      templateBaseStyle: "preset",
      baseCss: "",
      css: "",
      paperVariant: null,
      templateSidebar: null,
      color: theme.color,
      font: theme.style === "serif" ? "serif" : appearance.font,
    };
    if (next !== markdown) {
      commitSectionChange(next);
      // 可视化模式以写入后的 Markdown 为准，比例键按实际围栏偏移保存。
      if (appearance.columnWidths) {
        const saved = mode === "visual" ? rich.current?.getMarkdown() ?? next : next;
        patch.columnWidths = remapColumnStyleWidths(markdown, saved, appearance.columnWidths);
      }
    }
    if (customBaseStyle) {
      const current = latestAppearance.current;
      const { theme, layout, paperVariant, templateSidebar, color, font, css, baseCss } = current;
      const customAppearance = { theme, layout, paperVariant, templateSidebar, color, font, css, baseCss };
      if (!template) {
        setAppearance({ ...patch, customBaseAppearance: customAppearance });
        return;
      }
      template.update({
        appearance: { ...current, ...patch },
        customAppearance,
      });
    } else {
      setAppearance(patch);
    }
  }

  /** 恢复切换预设前的自定义样式，缺少暂存的旧稿使用当前工作区默认外观。 */
  function restoreCustomBaseStyle() {
    if (!editable || customBaseStyle) return;
    const current = latestAppearance.current;
    const original = template
      ? template.customAppearance ?? template.defaultAppearance
      : current.customBaseAppearance ?? defaultAppearance;
    const { theme, layout, paperVariant, templateSidebar, color, font, css, baseCss } = original;
    const patch = { theme, layout, paperVariant, templateSidebar, color, font, css, baseCss, templateBaseStyle: "custom" as const };
    if (template) {
      template.update({ appearance: { ...current, ...patch }, customAppearance: null });
    } else {
      setAppearance({ ...patch, customBaseAppearance: undefined });
    }
  }
  /** 将比例应用到纸面双栏，移除覆盖这个值的双栏实例比例，保留局部左右布局。 */
  function setSidebarWidth(sidebarWidth: number) {
    const previous = appearance.sidebarWidth ?? sidebarWidthLimits.initial;
    const entries = Object.entries(appearance.columnWidths ?? {});
    const layoutWidths = entries.filter(([key]) => !key.startsWith(columnWidthKey.columns) && !key.startsWith(columnWidthKey.section));
    if (sidebarWidth === previous && layoutWidths.length === entries.length) return;
    // 首次改双栏比例时固定旧稿原先继承的左右布局比例，两个值一次保存。
    const columnWidths = Object.fromEntries(layoutWidths);
    setAppearance({
      sidebarWidth,
      columnWidths: { ...columnWidths, [layoutRowFallbackKey]: columnWidths[layoutRowFallbackKey] ?? 100 - previous },
    });
  }
  function setPluginEnabled(
    plugin: (typeof pluginIds)[number],
    enabled: boolean,
  ) {
    if (!resume || !editable) return;
    persistResume({
      plugins: enabled
        ? [...new Set([...resume.plugins, plugin])]
        : resume.plugins.filter((item) => item !== plugin),
    });
  }
  useEffect(() => {
    setFitScale(1);
  }, [
    markdown,
    appearance.fontSize,
    appearance.font,
    appearance.lineHeight,
    appearance.pagePadding,
    appearance.paperSize,
    appearance.theme,
    appearance.layout,
    appearance.sidebarWidth,
    appearance.fit,
    appearance.photo,
    appearance.css,
    appearance.baseCss,
  ]);
  useEffect(() => {
    const zone = paperZone.current;
    if (!zone) return;
    const resize = new ResizeObserver(() =>
      setScale(
        zoom ??
          Math.min(0.94, Math.max(0.2, (zone.clientWidth - 64) / paper.width)),
      ),
    );
    resize.observe(zone);
    return () => resize.disconnect();
  }, [ready, resume?.id, settings, mobile, zoom, paper.width]);
  useEffect(() => {
    const paperElement = document.getElementById("editor-paper");
    if (!paperElement) return;
    /** 正文、字体和图片变化后重新测量，包括纸张总高未变的重新排版。 */
    function measure() {
      if (!paperElement) return;
      const measured = getPaperPages(paperElement);
      const height = measured.at(-1)?.end ?? 0;
      setPaperHeight(height);
      setPages(measured);
      if (appearance.fit && height > paper.height + 1 && fitScale > 0.75) {
        // 编辑留白只影响屏幕上的纸页，智能一页按实际输出计算字号。
        const outputHeight = freeLayout ? getOutputPaperPages(paperElement).at(-1)?.end ?? 0 : height;
        if (outputHeight > paper.height + 1)
          setFitScale((s) => nextPaperFitScale(s, outputHeight, paper.height));
      }
    }
    const resize = new ResizeObserver(measure);
    resize.observe(paperElement);
    paperElement.addEventListener("load", measure, true);
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      resize.disconnect();
      paperElement.removeEventListener("load", measure, true);
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [ready, resume?.id, markdown, appearance, fitScale, paper.height, freeLayout]);
  useEffect(() => {
    /** 按原稿宽高准备打印切片，无论浏览器是否已切换到打印样式。 */
    function preparePrint() {
      const source = document.getElementById("editor-paper");
      if (!source) return;
      const outputPages = getOutputPaperPages(source);
      flushSync(() => setPrintPages(outputPages));
    }
    /** 继续使用打印前测量好的编辑切片。 */
    function finishPrint() {
      setPrintPages(null);
    }
    window.addEventListener("beforeprint", preparePrint);
    window.addEventListener("afterprint", finishPrint);
    return () => {
      window.removeEventListener("beforeprint", preparePrint);
      window.removeEventListener("afterprint", finishPrint);
    };
  }, []);
  useEffect(() => {
    if (!resume) return;
    if (cloud || template) return;
    const timer = setTimeout(() => saveLocalVersion(id, "自动快照"), 15000);
    return () => clearTimeout(timer);
  }, [id, markdown, appearance, resume?.id]);
  useEffect(() => {
    async function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        if (template) {
          template.save();
          return;
        }
        notice(
          (await saveEditorVersion())
            ? cloud
              ? "已保存云端版本"
              : "已保存到本地并创建历史版本"
            : "保存失败，请下载备份保护修改",
        );
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [id, notice, cloud, template, saveEditorVersion]);
  function switchMode(next: "source" | "visual") {
    if (mode === next) return;
    if (cloud?.readOnly) {
      notice("当前分享仅允许预览，不能编辑");
      return;
    }
    if (next === "source") {
      if (cloud)
        cloud.setSourceDraft(
          rich.current?.getMarkdown() ?? resume?.markdown ?? "",
        );
      rich.current?.commands.blur();
    } else if (rich.current) {
      syncMarkdown(rich.current, markdown, !!cloud);
    }
    focusSourceOnSwitch.current = next === "source";
    focusVisualOnSwitch.current = next === "visual";
    setMode(next);
  }
  function insertText(text: string) {
    if (mode === "visual" && rich.current) {
      rich.current
        .chain()
        .focus()
        .insertContent(text, { contentType: "markdown" })
        .run();
      return;
    }
    const source = sourceRef.current;
    if (!source) return;
    const { start, end } = source.selection();
    source.replace(start, end, text);
  }

  async function doExport() {
    if (!resume) return;
    if (format === "md") {
      downloadFile(markdown, `${fileName(resume.title)}.md`);
      notice("Markdown 已导出");
      return;
    }
    const paper = document.getElementById("editor-paper");
    if (!paper) return;
    setBusy(true);
    try {
      const { exportResume } = await import("@/features/resume/rendering/export");
      await exportResume(paper, resume.title, format);
      notice(format === "pdf" ? "PDF 已生成并下载" : "高清长图已生成并下载");
    } catch (error) {
      notice("导出失败。若含外部图片，请改用本地图片；也可使用浏览器打印。");
      console.error(error);
    } finally {
      setBusy(false);
    }
  }
  if (!ready) return <BrandLoading label="正在打开你的简历…" />;
  if (!resume)
    return (
      <div className="not-found">
        <Brand />
        <FileText size={48} />
        <h1>这份简历不在当前浏览器中</h1>
        <p>本地简历不会自动同步到其他设备，你可以在工作台导入 JSON 备份。</p>
        <Link href="/resumes" className="primary-btn">
          返回我的简历
        </Link>
      </div>
    );
  const settingsContent = (
    <div className="studio-settings">
      <StudioSegments
        label="简历设置"
        value={tab}
        onChange={setTab}
        className="settings-tabs"
        options={[
          { id: "theme", label: "基础样式", icon: <Palette size={16} /> },
          { id: "style", label: "排版", icon: <SlidersHorizontal size={16} /> },
          ...(!template ? [{ id: "plugins" as const, label: "偏好", icon: <Puzzle size={16} /> }] : []),
        ]}
      />
      <div className="settings-scroll" key={tab} inert={template?.busy}>
        {tab === "theme" ? (
          <>
            <div className="settings-section-title">
              <h3>选择基础样式</h3>
            </div>
            <div className="theme-options">
              {/* 简历和模板共用自定义与预设卡片及其选中状态。 */}
              <Button
                variant="ghost"
                aria-label="自定义"
                aria-pressed={customBaseStyle}
                className={cn("theme-option", { active: customBaseStyle })}
                onPress={restoreCustomBaseStyle}
              >
                <div className="theme-mini grid place-items-center text-muted" aria-hidden="true">
                  <Code2 size={22} />
                </div>
                <div className="studio-template-copy"><span>自定义</span></div>
                {customBaseStyle && <span className="theme-check" aria-hidden="true"><Check size={11} /></span>}
              </Button>
              {themes.map((t) => {
                const selected = appearance.theme === t.id && !customBaseStyle;
                return (
                  <Button
                    variant="ghost"
                    key={t.id}
                    aria-label={t.name}
                    aria-pressed={selected}
                    className={cn("theme-option", { active: selected })}
                    onPress={() => applyTheme(t)}
                  >
                    <div
                      className={`theme-mini theme-mini-${t.style}`}
                      style={{ "--mini-color": t.color } as React.CSSProperties}
                      aria-hidden="true"
                    >
                      <b />
                      <i />
                      <i />
                      <strong />
                      <i />
                      <i />
                    </div>
                    <div className="studio-template-copy">
                      <span>{t.name}</span>
                      <small className="theme-description">{t.subtitle}</small>
                    </div>
                    {selected && <span className="theme-check" aria-hidden="true"><Check size={11} /></span>}
                  </Button>
                );
              })}
            </div>
          </>
        ) : tab === "style" ? (
          <>
            <section className="studio-settings-group" aria-label="快速排版">
              <fieldset className="studio-density studio-setting-field">
                <legend>
                  排版密度
                  {!density && <small>自定义</small>}
                </legend>
                <div>
                  {densityPresets.map(({ name, ...preset }) => (
                    <Button
                      variant="outline"
                      key={name}
                      aria-pressed={density?.name === name}
                      onPress={() => {
                        if (density?.name === name) return;
                        void saveEditorVersion("调整密度前备份");
                        setAppearance(preset);
                      }}
                    >
                      <AlignLeft size={16} />
                      <span>{name}</span>
                    </Button>
                  ))}
                </div>
              </fieldset>
            </section>

            <section
              className="studio-settings-group studio-paper-settings"
              aria-label="纸张设置"
            >
              <div className="settings-section-title">
                <h3>纸张</h3>
              </div>
              <StudioSelect
                label="纸张大小"
                showLabel
                value={paper.id}
                options={paperSizes.map((size) => ({
                  id: size.id,
                  label: `${size.label} · ${size.widthMm} × ${size.heightMm} mm`,
                }))}
                onChange={(paperSize) => {
                  setZoom(null);
                  setAppearance({
                    paperSize: paperSize as Appearance["paperSize"],
                  });
                }}
              />
              <RadioGroup
                className="studio-paper-colors"
                value={appearance.paperColor.toLowerCase()}
                onChange={(paperColor) => setAppearance({ paperColor })}
              >
                <Label>纸张底色</Label>
                <div>
                  {paperColors.map(({ label, value }) => (
                    <Radio
                      key={value}
                      value={value}
                      aria-label={label}
                      className="studio-paper-color"
                    >
                      <Radio.Content>
                        <i style={{ backgroundColor: value }}>
                          {appearance.paperColor.toLowerCase() === value && (
                            <Check size={13} />
                          )}
                        </i>
                        <small>{label}</small>
                      </Radio.Content>
                    </Radio>
                  ))}
                </div>
              </RadioGroup>
              {/* 自定义底色与预设共用纸张色值，背景图作为独立图层。 */}
              {editable && (
                <>
                  <PaperCustomColor value={appearance.paperColor} onApply={(paperColor) => setAppearance({ paperColor })} />
                  <PaperBackgroundControl value={appearance.paperBackground}
                    config={appearance.paperBackgroundStyle}
                    paperColor={appearance.paperColor}
                    aspectRatio={paper.widthMm / paper.heightMm}
                    onChange={(paperBackground) => setAppearance({ paperBackground })}
                    onStyleChange={(paperBackgroundStyle) => setAppearance({ paperBackgroundStyle })} />
                </>
              )}
            </section>

            <section className="studio-settings-group" aria-label="文字设置">
              <div className="settings-section-title">
                <h3>文字与间距</h3>
              </div>
              <StudioSelect
                label="简历字体"
                showLabel
                value={appearance.font}
                options={resumeFontOptions}
                onChange={(font) =>
                  setAppearance({ font: font as Appearance["font"] })
                }
              />

              <SettingSlider
                label="正文大小"
                value={appearance.fontSize}
                min={9}
                max={18}
                step={0.5}
                unit=" px"
                onChange={(fontSize) => setAppearance({ fontSize })}
              />

              <SettingSlider
                label="行间距"
                value={appearance.lineHeight}
                min={1.2}
                max={2.4}
                step={0.05}
                onChange={(lineHeight) => setAppearance({ lineHeight })}
              />
              <SettingSlider
                label="页面留白"
                value={appearance.pagePadding}
                min={24}
                max={70}
                step={2}
                unit=" px"
                onChange={(pagePadding) => setAppearance({ pagePadding })}
              />
            </section>

            <section className="studio-settings-group" aria-label="主题配色">
              <div className="settings-section-title">
                <h3>主题配色</h3>
              </div>
              <div className="studio-setting-field">
                <label>
                  主题颜色<span>{appearance.color.toUpperCase()}</span>
                </label>
                <ThemeColorPicker
                  value={appearance.color}
                  onChange={(color) => setAppearance({ color })}
                />
                <small>用于标题、分隔线与重点信息。</small>
              </div>
            </section>

            <section
              className="studio-settings-group"
              aria-label="照片与高级样式"
            >
              <div className="studio-setting-field">
                <label>
                  证件照 <small>PNG / JPG / WebP · ≤ 1 MB</small>
                </label>
                {appearance.photo ? (
                  <div className="photo-preview">
                    <img src={appearance.photo} alt="当前证件照" />
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => setPhotoOpen(true)}
                    >
                      更换 / 裁剪
                    </Button>
                    {appearance.photoPosition && !appearance.photoLocked && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => setAppearance({ photoPosition: null })}
                      >
                        位置复原
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      isIconOnly
                      aria-label="移除证件照"
                      onPress={() =>
                        setAppearance({
                          photo: "",
                          photoPosition: null,
                          photoScale: 1,
                          photoScaleY: null,
                          photoTransform: undefined,
                          photoLocked: false,
                        })
                      }
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    className="upload-photo"
                    onPress={() => setPhotoOpen(true)}
                  >
                    <IdCard size={23} />
                    <span>添加你的照片</span>
                    <small>只保存在本地</small>
                  </Button>
                )}
              </div>

              {resume.plugins.includes("css") && (
                <div className="studio-setting-field">
                  <span className="text-sm font-medium">自定义 CSS</span>
                  {/* 排版抽屉将输入即时应用到纸面。 */}
                  <CssSource
                    className="mt-2 h-44"
                    value={appearance.css}
                    onChange={(css) => setAppearance({ css })}
                    readOnly={!editable}
                    maxLength={resumeCssLimit}
                    onLimit={() => notice("简历 CSS 最多 5,000 字符")}
                  />
                  <small>仅支持普通选择器和声明，自动限定在简历内容内。</small>
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            <div className="settings-section-title">
              <h3>适合你的工作方式</h3>
              <p>写作辅助与高级样式，按需开启。</p>
            </div>
            {pluginInfo
              .filter(([value]) =>
                ["check", "fit", "sync", "css"].includes(value),
              )
              .map(([value, name, description]) => (
                <Switch
                  className="studio-plugin"
                  key={value}
                  aria-label={name}
                  isSelected={resume.plugins.includes(value)}
                  onChange={(enabled) =>
                    persistResume({
                      plugins: enabled
                        ? [...resume.plugins, value]
                        : resume.plugins.filter((p) => p !== value),
                    })
                  }
                >
                  <Switch.Content>
                    <div>
                      <Label>{name}</Label>
                      <p>{description}</p>
                    </div>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                  </Switch.Content>
                </Switch>
              ))}
            <p className="settings-footnote">
              这里的纠错使用本地规则，不发送内容。需要 AI
              诊断、润色或翻译，可前往云端简历。
            </p>
          </>
        )}
      </div>
    </div>
  );
  /** 打开图标选择器，并清除上一次的搜索条件。 */
  const openIconPicker = () => {
    setIconSearch("");
    setIconCategory("全部");
    setModal("icons");
  };
  const modeControl = (
    <StudioSegments
      label="编辑模式"
      value={mode}
      onChange={switchMode}
      className="editor-mode-tabs"
      options={[
        {
          id: "source",
          label: "Markdown",
          icon: <Code2 size={14} />,
          iconOnly: narrow,
        },
        {
          id: "visual",
          label: "可视化",
          icon: <Type size={14} />,
          iconOnly: narrow,
        },
      ]}
    />
  );
  // 简历与模板原编辑在有可移动内容时显示自由布局开关。
  const freeLayoutControl = (editable || template) && hasFreeBlocks && (
    <Switch className="studio-fit" aria-label="自由布局" isSelected={editingFreeLayout}
      isDisabled={!editable} onChange={toggleFreeLayout}>
      <Switch.Content>
        <Switch.Control><Switch.Thumb /></Switch.Control>
        <Label>自由布局</Label>
      </Switch.Content>
    </Switch>
  );
  // 可操作的连续表格保留单元格选区，分页和自由布局使用整表高亮。
  const highlightPreview = editable && !printing && (
    <EditorPreviewHighlight
      markdown={markdown}
      sourceHead={mode === "source" ? sourceSelection.head : null}
      editor={mode === "visual" && visualReady ? rich.current : null}
      followScroll={resume.plugins.includes("sync")}
      tableOverlay={!pagedPreview && !freeLayout && mode === "visual" && visualReady}
      pagedSourceId={pagedPreview ? "editor-paper" : undefined}
    />
  );
  return (
    <div className={cn("editor-page settings-hidden", { "editor-page-embedded": template })}>
      <style media="print">
        {`@page resume-editor { size: ${paper.widthMm}mm ${paper.heightMm}mm; margin: 0; background: ${appearance.paperColor}; }`}
      </style>
      <header className="editor-header">
        {template ? (
          <Link href={template.backHref ?? "/admin/templates"} className="editor-back" aria-label={template.backLabel ?? "返回模板列表"}>
            <ArrowLeft size={19} />
          </Link>
        ) : (
          <>
            <Link href="/resumes" className="editor-back" aria-label="返回我的简历">
              <ArrowLeft size={19} />
            </Link>
            <Brand />
            <span className="editor-header-divider" />
          </>
        )}
        {template ? (
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-sm font-semibold" title={resume.title}>{resume.title}</span>
            <span role="status" className="truncate text-xs text-muted">{template.status}</span>
          </div>
        ) : (
          <>
            <div className="editor-title">
              <input
                aria-label="简历名称"
                value={titleDraft ?? resume.title}
                maxLength={80}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => {
                  const title = titleDraft?.trim();
                  if (title) persistResume({ title });
                  else if (titleDraft !== null)
                    notice("名称不能为空，已保留原名称");
                  setTitleDraft(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    setTitleDraft(null);
                    e.currentTarget.blur();
                  }
                }}
              />
              <span
                role="status"
                className={saveState === "error" ? "danger-text" : ""}
              >
                {saveState === "error" ? (
                  <AlertCircle size={11} />
                ) : (
                  <Check size={11} />
                )}
                {cloud
                  ? cloud.statusLabel
                  : saveState === "error"
                    ? "暂存失败"
                    : saveState === "saving"
                      ? "暂存中…"
                      : "已保存"}
              </span>
            </div>
            <div className="editor-header-tools">
              {editable && (
                <>
                  <Button size="sm" variant="ghost" aria-label="选择模板" onPress={() => setModal("template")}>
                    <LayoutTemplate size={15} />
                    <span>选择模板</span>
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="AI 生成模板" onPress={() => setModal("generate-template")}>
                    <Sparkles size={15} />
                    <span>AI 生成模板</span>
                  </Button>
                </>
              )}
              <Dropdown>
                <Button size="sm" variant="ghost" aria-label="文件">
                  <FileText size={15} />
                  <span>文件</span> <ChevronDown size={12} />
                </Button>
                <Dropdown.Popover className="studio-popover">
                  <Dropdown.Menu
                    aria-label="文件操作"
                    onAction={(key) => {
                      if (key === "import") importRef.current?.click();
                      if (key === "export")
                        downloadFile(markdown, fileName(resume.title) + ".md");
                      if (key === "backup") exportBackup();
                    }}
                  >
                    <Dropdown.Item id="import" textValue="导入 Markdown">
                      <Upload size={15} />
                      <Label>导入 Markdown</Label>
                    </Dropdown.Item>
                    <Dropdown.Item id="export" textValue="导出 Markdown">
                      <Download size={15} />
                      <Label>导出 Markdown</Label>
                    </Dropdown.Item>
                    {!cloud && (
                      <Dropdown.Item id="backup" textValue="下载完整备份">
                        <ShieldCheck size={15} />
                        <Label>下载完整备份</Label>
                      </Dropdown.Item>
                    )}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
              <Link href="/help" target="_blank" className="editor-help-link">
                Markdown 指南 <ArrowUpRight size={12} />
              </Link>
            </div>
          </>
        )}
        <div className="editor-header-actions">
          {template ? (
            <>
              <Button aria-label="AI 生成模板" variant="outline" isDisabled={!editable}
                onPress={() => setModal("generate-template")}>
                <Sparkles size={15} />
                <span>AI 生成模板</span>
              </Button>
              {template.actions}
            </>
          ) : (
            <>
              {(!cloud || cloud.owner) && (
                <ResumeShare
                  resume={resume}
                  cloudDocumentId={cloud ? id : undefined}
                  beforeShare={cloud?.flush}
                  onEditSharingChange={cloud?.refresh}
                />
              )}
              <Button
                aria-label="历史版本"
                variant="ghost"
                className="history-button"
                onPress={() => {
                  setSnapshotId("");
                  setModal("history");
                }}
              >
                <History size={16} />
                <span>历史版本</span>
              </Button>
              <Button
                aria-label="保存"
                variant="outline"
                isDisabled={cloud?.readOnly}
                onPress={async () => {
                  if (await saveEditorVersion())
                    notice(cloud ? "已保存云端版本" : "已保存");
                }}
              >
                <Save size={15} />
                <span>保存</span>
              </Button>
              <Button
                aria-label="导出简历"
                className="primary-btn studio-export-button"
                onPress={() => setModal("export")}
              >
                <Download size={16} />
                <span>导出简历</span>
                <ArrowUpRight size={15} />
              </Button>
            </>
          )}
        </div>
      </header>
      <div className="mobile-editor-switch">
        <StudioSegments
          label="编辑与预览"
          value={mobile}
          onChange={(view) => {
            // 恢复当前写作模式的原选区，等待编辑面板显示后再交还焦点。
            if (view === "edit" && editable) {
              focusVisualOnSwitch.current = mode === "visual";
              focusSourceOnSwitch.current = mode === "source";
            }
            setMobile(view);
          }}
          options={[
            { id: "edit", label: "编辑", icon: <Code2 size={14} /> },
            { id: "preview", label: "预览", icon: <Eye size={14} /> },
          ]}
        />
        {mobile === "edit" && (
          <Button
            size="sm"
            variant="ghost"
            aria-label="展开排版设置"
            onPress={() => setSettings(true)}
          >
            <SlidersHorizontal size={14} /> 样式
          </Button>
        )}
      </div>
      <div
        ref={editorBody}
        className={cn("editor-body", `mobile-${mobile}`, { "is-reversed": panesReversed })}
        data-resize-phase={resizePhase}
        data-collapsed-side={collapsedSide}
        style={{
          "--editor-split": `${visibleSplit}%`,
          "--editor-rail-width": `${paneRail.width}px`,
        } as React.CSSProperties}
      >
        <section
          className="content-editor"
          ref={contentEditor}
          data-collapsed={collapsedPane === "editor" || undefined}
        >
          {/* 只在折叠时挂载窄栏与角色，编辑实例和选区始终保留。 */}
          {collapsedPane === "editor" && (
            <CollapsedPaneRail
              label="展开编辑区"
              side={panesReversed ? "right" : "left"}
              onExpand={() => changeCollapsedPane(null, true)}
            />
          )}
          <EditorSections
            sections={outline}
            current={activeSection}
            onSelect={selectSection}
            onMove={moveSection}
            onAdd={() => {
              setSectionTitle("");
              setModal("section");
            }}
          />
          <div className="editor-source-pane" hidden={mode !== "source"}>
            <MarkdownToolbar
              markdown={markdown}
              sourceRef={sourceRef}
              undo={undoSource}
              redo={redoSource}
              canUndo={
                cloud ? !!rich.current?.can().undo() : sourceHistory.undo
              }
              canRedo={
                cloud ? !!rich.current?.can().redo() : sourceHistory.redo
              }
              editable={editable}
              end={modeControl}
              cursor={sourceSelection.head}
              onInsertIcon={openIconPicker}
            />
            <MarkdownSource
              editorRef={sourceRef}
              value={markdown}
              onChange={change}
              onSelection={trackSourceSelection}
              onHistory={setSourceHistory}
              onLimit={() => notice("简历内容最多 150,000 字符")}
              active={mode === "source"}
              editable={editable}
              sharedHistory={!!cloud}
              onUndo={() => {
                rich.current?.commands.undo();
              }}
              onRedo={() => {
                rich.current?.commands.redo();
              }}
              onScroll={(area) => {
                if (!resume.plugins.includes("sync") || !previewRef.current)
                  return;
                previewRef.current.scrollTop =
                  (area.scrollTop /
                    Math.max(1, area.scrollHeight - area.clientHeight)) *
                  (previewRef.current.scrollHeight -
                    previewRef.current.clientHeight);
              }}
            />
          </div>
          <div
            className="rich-scroll"
            hidden={mode !== "visual"}
            onScroll={(e) => {
              if (resume.plugins.includes("sync") && previewRef.current) {
                const area = e.currentTarget;
                previewRef.current.scrollTop =
                  (area.scrollTop /
                    Math.max(1, area.scrollHeight - area.clientHeight)) *
                  (previewRef.current.scrollHeight -
                    previewRef.current.clientHeight);
              }
            }}
          >
            {!visualReady && mode === "visual" && (
              <div className="flex min-h-full flex-col">
                <div className="editor-toolbar editor-toolbar-simple">
                  <div className="flex-1" aria-hidden="true" />
                  {modeControl}
                </div>
                <div role="status" className="flex flex-1 items-center justify-center gap-2 p-4 text-sm text-slate-500">
                  <LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />
                  正在准备可视化编辑器…
                </div>
              </div>
            )}
            {/* Markdown 模式下也预加载正文。就绪后移除占位，不重挂载现有实例。 */}
            <div className={visualReady ? "contents" : "hidden"}>
              <SimpleEditor
                markdown={markdown}
                onChange={change}
                onReady={onRichReady}
                onActiveSectionChange={setCurrentSection}
                columnSizing={editable ? { markdown, defaultLeft: 100 - (appearance.sidebarWidth ?? 50), widths: appearance.columnWidths, onResize: resizeLayoutColumn } : undefined}
                onInsertIcon={openIconPicker}
                toolbarEnd={modeControl}
                collaboration={cloud?.collaboration}
                editable={editable}
                active={mode === "visual"}
                onSourceSync={cloud?.setSourceDraft}
              />
            </div>
          </div>
          <div className="editor-pane-footer">
            <span>
              {markdown.length.toLocaleString()} 字符 ·{" "}
              {markdown.split("\n").length} 行
            </span>
            <span>
              {mode === "source" ? "⌘ / Ctrl S 保存版本" : "所见即所得"}
            </span>
          </div>
        </section>
        <div
          ref={splitHandle}
          className="editor-resize-handle"
          role="separator"
          aria-label="调整编辑区和预览区宽度"
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={splitValue}
          aria-valuetext={splitValueText}
          aria-keyshortcuts="Enter Shift+Enter Alt+Enter"
          aria-description="双击或按 Alt 加 Enter 交换编辑区和预览区"
          tabIndex={0}
          onPointerDown={startEditorResize}
          onPointerMove={moveEditorResize}
          onPointerUp={endEditorResize}
          onPointerCancel={endEditorResize}
          onLostPointerCapture={endEditorResize}
          onKeyDown={resizeEditorWithKeyboard}
          onDoubleClick={togglePanesReversed}
        >
          {/* 悬停提示不拦截指针，分隔条仍可直接拖动或双击。 */}
          <span className="editor-resize-hint" aria-hidden="true">
            双击交换编辑区和预览区
          </span>
        </div>
        <section
          className="preview-panel"
          ref={paperZone}
          data-collapsed={collapsedPane === "preview" || undefined}
        >
          {/* 预览侧共用窄栏；展开时卸载角色并停止跟随。 */}
          {collapsedPane === "preview" && (
            <CollapsedPaneRail
              label="展开预览"
              side={panesReversed ? "left" : "right"}
              onExpand={() => changeCollapsedPane(null, true)}
            />
          )}
          <div className="preview-tools" inert={template?.busy}>
            {/* 栏位菜单和纸面拖放共用原稿中的章节位置。 */}
            <PreviewColumns
              sections={outline.filter((section) => !section.column || section.column.side).map((section) =>
                section.column ? { ...section, sidebar: section.column.side === "right" ? true : undefined } : section)}
              width={appearance.sidebarWidth}
              disabled={!editable || freeLayout}
              onWidthChange={setSidebarWidth}
              onPlace={(start, side) => applyPaperPlacement({ kind: "section", group: 0, side, start }, { kind: "section", group: 0, side })}
            />
            {resume.plugins.includes("check") && (
              <Button
                aria-label="规则纠错"
                variant="ghost"
                size="sm"
                className={`preview-check ${issues.length ? "has-issues" : ""}`}
                onPress={() => setModal("check")}
              >
                <ScanLine size={14} />
                <span className="preview-check-label">规则纠错</span>
                {issues.length > 0 && (
                  <span className="preview-issue-count">{issues.length}</span>
                )}
              </Button>
            )}
            <Tooltip delay={450} closeDelay={80}>
              <Tooltip.Trigger<"button">
                render={(triggerProps) => (
                  <Button
                    {...(triggerProps as React.ComponentProps<typeof Button>)}
                    aria-label={appearance.photo ? "更换证件照" : "上传证件照"}
                    variant="ghost"
                    size="sm"
                    isIconOnly
                    className="preview-photo-trigger"
                    onPress={() => setPhotoOpen(true)}
                  >
                    <IdCard size={14} />
                  </Button>
                )}
              />
              <Tooltip.Content className="studio-tooltip">
                {appearance.photo ? "更换证件照" : "上传证件照"}
              </Tooltip.Content>
            </Tooltip>
            {editable && (
              <ToolButton label="装饰图片" className="preview-action-trigger" onPress={() => setDecorationDialog({})}>
                <Images size={16} aria-hidden="true" />
              </ToolButton>
            )}
            <ThemeColorPicker
              compact
              value={appearance.color}
              onChange={(color) => setAppearance({ color })}
            />
            {!template && editable && (
              <Tooltip delay={450} closeDelay={80}>
                <Button
                  aria-label="翻译简历"
                  variant="ghost"
                  size="sm"
                  isIconOnly
                  className="preview-action-trigger"
                  onPress={() => setModal("translate")}
                >
                  <Languages size={16} />
                </Button>
                <Tooltip.Content className="studio-tooltip">
                  翻译简历
                </Tooltip.Content>
              </Tooltip>
            )}
            {/* 两个工作区使用同一 CSS 编辑入口，保留各页面的操作名称。 */}
            <Tooltip delay={450} closeDelay={80}>
              <Button
                aria-label={template ? "模板 CSS" : "设置 CSS"}
                variant="ghost"
                size="sm"
                isIconOnly
                className="preview-action-trigger"
                onPress={openCssEditor}
              >
                <SquareCode size={16} aria-hidden="true" />
              </Button>
              <Tooltip.Content className="studio-tooltip">
                {template ? "模板 CSS" : "设置 CSS"}
              </Tooltip.Content>
            </Tooltip>
            <Popover>
              <Tooltip delay={450} closeDelay={80}>
                <Button
                  aria-label="设置字体"
                  variant="ghost"
                  size="sm"
                  isIconOnly
                  className="preview-action-trigger"
                >
                  <CaseSensitive size={16} />
                </Button>
                <Tooltip.Content className="studio-tooltip">
                  设置字体
                </Tooltip.Content>
              </Tooltip>
              <Popover.Content
                placement="bottom end"
                className="preview-font-popover"
              >
                <Popover.Dialog
                  aria-label="设置字体"
                  className="preview-font-settings"
                >
                  <StudioSelect
                    label="简历字体"
                    showLabel
                    value={appearance.font}
                    options={resumeFontOptions}
                    onChange={(font) =>
                      setAppearance({ font: font as Appearance["font"] })
                    }
                  />
                  <SettingSlider
                    label="正文大小"
                    value={appearance.fontSize}
                    min={9}
                    max={18}
                    step={0.5}
                    unit=" px"
                    onChange={(fontSize) => setAppearance({ fontSize })}
                  />
                  <SettingSlider
                    label="行间距"
                    value={appearance.lineHeight}
                    min={1.2}
                    max={2.4}
                    step={0.05}
                    onChange={(lineHeight) => setAppearance({ lineHeight })}
                  />
                  <SettingSlider
                    label="页面留白"
                    value={appearance.pagePadding}
                    min={24}
                    max={70}
                    step={2}
                    unit=" px"
                    onChange={(pagePadding) => setAppearance({ pagePadding })}
                  />
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
            <Tooltip delay={450} closeDelay={80}>
              <Button
                aria-label="专注写作"
                variant="ghost"
                size="sm"
                isIconOnly
                className="preview-action-trigger"
                onPress={focusWriting}
              >
                <Focus size={16} />
              </Button>
              <Tooltip.Content className="studio-tooltip">专注写作</Tooltip.Content>
            </Tooltip>
            <Dropdown>
              <Button
                aria-label="预览快捷设置"
                variant="ghost"
                size="sm"
                className="preview-quick-trigger"
              >
                <SlidersHorizontal size={14} />
                <span>快捷排版</span>
                <ChevronDown size={11} />
              </Button>
              <Dropdown.Popover
                placement="bottom start"
                className="studio-popover preview-quick-menu"
              >
                <Dropdown.Menu aria-label="预览快捷设置">
                  <Dropdown.Section
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={[`paper-${paper.id}`]}
                    onSelectionChange={(keys) => {
                      if (keys === "all") return;
                      const size = paperSizes.find((size) =>
                        keys.has(`paper-${size.id}`),
                      );
                      if (!size || size.id === paper.id) return;
                      setZoom(null);
                      setAppearance({ paperSize: size.id });
                    }}
                  >
                    <Header>纸张大小</Header>
                    {paperSizes.map((size) => (
                      <Dropdown.Item
                        key={size.id}
                        id={`paper-${size.id}`}
                        textValue={size.label}
                      >
                        <Label>{size.label}</Label>
                        <span className="preview-quick-detail">
                          {size.widthMm} × {size.heightMm} mm
                        </span>
                        <Dropdown.ItemIndicator />
                      </Dropdown.Item>
                    ))}
                  </Dropdown.Section>
                  <Separator />
                  <Dropdown.Section
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={[appearance.paperColor.toLowerCase()]}
                    onSelectionChange={(keys) => {
                      if (keys === "all") return;
                      const color = paperColors.find(({ value }) =>
                        keys.has(value),
                      );
                      if (color) setAppearance({ paperColor: color.value });
                    }}
                  >
                    <Header>纸张底色</Header>
                    {paperColors.map(({ label, value }) => (
                      <Dropdown.Item key={value} id={value} textValue={label}>
                        <i
                          className="preview-quick-swatch"
                          style={{ backgroundColor: value }}
                          aria-hidden="true"
                        />
                        <Label>{label}</Label>
                        <Dropdown.ItemIndicator />
                      </Dropdown.Item>
                    ))}
                  </Dropdown.Section>
                  <Separator />
                  <Dropdown.Section
                    selectionMode="single"
                    disallowEmptySelection
                    selectedKeys={density ? [density.name] : []}
                    onSelectionChange={(keys) => {
                      if (keys === "all") return;
                      const preset = densityPresets.find(({ name }) =>
                        keys.has(name),
                      );
                      if (!preset || preset.name === density?.name) return;
                      const { name, ...appearance } = preset;
                      void saveEditorVersion("调整密度前备份");
                      setAppearance(appearance);
                    }}
                  >
                    <Header>排版密度{!density && " · 自定义"}</Header>
                    {densityPresets.map(({ name }) => (
                      <Dropdown.Item key={name} id={name} textValue={name}>
                        <Label>{name}</Label>
                        <Dropdown.ItemIndicator />
                      </Dropdown.Item>
                    ))}
                  </Dropdown.Section>
                  <Separator />
                  <Dropdown.Item
                    id="all-settings"
                    textValue="更多排版设置"
                    onAction={() => {
                      setTab("style");
                      setSettings(true);
                    }}
                  >
                    <SlidersHorizontal size={14} />
                    <Label>更多排版设置</Label>
                    <ArrowUpRight size={13} />
                  </Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown>
            <div className="preview-zoom" aria-label="预览缩放">
              <ToolButton
                label="缩小预览"
                disabled={scale <= 0.3}
                onPress={() => setZoom(Math.max(0.3, scale - 0.1))}
              >
                <Minus size={14} />
              </ToolButton>
              <button
                type="button"
                className="zoom-label zoom-reset"
                aria-label="按 100% 显示"
                title="点击按 100% 显示"
                aria-pressed={zoom === 1}
                onClick={() => setZoom(1)}
              >
                {Math.round(scale * 100)}%
              </button>
              <ToolButton
                label="放大预览"
                disabled={scale >= 1.5}
                onPress={() => setZoom(Math.min(1.5, scale + 0.1))}
              >
                <Plus size={14} />
              </ToolButton>
              <button
                className="zoom-fit"
                aria-label="适应宽度"
                title="适应宽度"
                aria-pressed={zoom === null}
                onClick={() => setZoom(null)}
              >
                <Maximize2 size={14} />
                <span className="zoom-fit-label">适应宽度</span>
              </button>
              <ToolButton
                label="展开排版设置"
                className="preview-settings-trigger"
                onPress={() => setSettings(true)}
              >
                <SlidersHorizontal size={15} />
              </ToolButton>
            </div>
          </div>
          <div className="paper-scroll" ref={previewRef} data-paged={pagedPreview || undefined} data-print-pages={pagedPrint || undefined}>
            {appearance.fit &&
              paperHeight > paper.height + 1 &&
              fitScale <= 0.75 && (
                <div className="fit-message">
                  内容较多，已保留最小可读字号并自动分页。
                </div>
              )}
            {/* 分页的手柄映射到连续纸面，打印时只准备纸页内容。 */}
            {(printing ? pagedPrint : pagedPreview) && (
              <div className="paper-viewport paper-paged-viewport" style={{
                width: paper.width * scale,
                height: (((paper.width * paper.heightMm) / paper.widthMm) * visiblePages.length + 24 * (visiblePages.length - 1)) * scale,
              }}>
                <div className="paper-scaler" style={{
                  width: paper.width, transform: "scale(" + scale + ")", "--photo-control-scale": 1 / scale,
                } as React.CSSProperties}>
                  <EditorPaperPages paper={paper} pages={visiblePages} printing={printing}
                    designHandles={pagedPreview && !printing && editable && !freeLayout}
                    onFreeAdjust={pagedPreview && !printing && freeLayout ? adjustPagedSection : undefined}
                    decorations={appearance.paperDecorations}
                    decorationActions={decorationActions}
                    photo={appearance.photo && photoActions ? {
                      ...photoActions,
                      src: appearance.photo,
                      position: appearance.photoPosition,
                      photoScale: appearance.photoScale,
                      photoScaleY: appearance.photoScaleY,
                      orientation: appearance.photoTransform,
                      locked: appearance.photoLocked,
                    } : undefined}
                  />
                  {pagedPreview && highlightPreview}
                </div>
              </div>
            )}
            <div
              className="paper-viewport paper-flow-viewport"
              inert={pagedPreview}
              style={{
                width: paper.width * scale,
                height: paperHeight * scale,
              }}
            >
              <div
                className="paper-scaler"
                style={
                  {
                    width: paper.width,
                    transform: `scale(${scale})`,
                    "--photo-control-scale": 1 / scale,
                  } as React.CSSProperties
                }
              >
                <ResumePaper
                  id="editor-paper"
                  markdown={markdown}
                  appearance={{
                    ...appearance,
                    css: template || resume.plugins.includes("css") ? appearance.css : "",
                  }}
                  fitScale={fitScale}
                  trackSource={editable}
                  onPhotoPositionChange={flowPhotoActions?.onPositionChange}
                  onPhotoScaleChange={flowPhotoActions?.onScaleChange}
                  onPhotoEdit={flowPhotoActions?.onEdit}
                  onPhotoLockChange={flowPhotoActions?.onLockChange}
                  onPhotoTransformChange={flowPhotoActions?.onTransformChange}
                  decorationActions={pagedPreview ? undefined : decorationActions}
                  onColumnWidthChange={editable ? resizeLayoutColumn : undefined}
                  onDesignDrop={editable ? applyPaperPlacement : undefined}
                  onSectionPositionChange={freeLayout ? changeSectionPosition : undefined}
                  onParallelResize={editable ? applyPaperParallelResize : undefined}
                />
                {!pagedPreview && highlightPreview}
              </div>
            </div>
            {!template && <div className="paper-bottom-note">你的每一段经历，都值得被看见。</div>}
          </div>
          {/* 纸面表格的选区与命令直接使用当前可视化编辑器的文档。 */}
          {editable && !pagedPreview && !freeLayout && mode === "visual" && visualReady && rich.current && paperZone.current && previewRef.current && (
            <PaperTableTools editor={rich.current} surface={paperZone.current} scroller={previewRef.current} markdown={markdown} />
          )}
          <div className="editor-pane-footer preview-footer" inert={template?.busy}>
            <span>
              <ShieldCheck size={11} /> {template?.status ?? (cloud ? "云端自动保存" : "已保存")}
            </span>
            <div className="preview-status">
              {/* 预览模式和排版开关集中在纸面页脚，切换时沿用原有状态。 */}
              {resume.plugins.includes("fit") && (
                <Switch
                  className="studio-fit"
                  aria-label="智能一页"
                  isSelected={appearance.fit}
                  onChange={(fit) => setAppearance({ fit })}
                >
                  <Switch.Content>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                    <Label>智能一页</Label>
                  </Switch.Content>
                </Switch>
              )}
              <Switch
                className="studio-fit preview-sync"
                aria-label="滚动跟随"
                isSelected={resume.plugins.includes("sync")}
                onChange={(enabled) => setPluginEnabled("sync", enabled)}
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                  <Label>
                    <span className="preview-sync-label">滚动跟随</span>
                  </Label>
                </Switch.Content>
              </Switch>
              {freeLayoutControl}
              {canSwitchPreview && (
                <PaperViewToggle paged={pagedPreview} onToggle={() => {
                  setPreviewView(pagedPreview ? "continuous" : "paged");
                  if (previewRef.current) previewRef.current.scrollTop = 0;
                }} />
              )}
              <ToolButton
                label="浏览器打印 / 可选中文字的 PDF"
                onPress={() => window.print()}
              >
                <Printer size={14} />
              </ToolButton>
              <span
                className="page-size-label"
                title={`${paper.widthMm} × ${paper.heightMm} mm${appearance.fit && fitScale < 1 ? " · 已压缩排版" : ""}`}
              >
                {paper.label} · {!template && `${paper.widthMm} × ${paper.heightMm} mm · `}
                {pageCount} 页
                {!template && appearance.fit && fitScale < 1 ? " · 已压缩排版" : ""}
              </span>
            </div>
          </div>
        </section>
      </div>
      <Drawer.Backdrop
        isOpen={settings}
        onOpenChange={setSettings}
        variant="opaque"
      >
        <Drawer.Content placement="right">
          <Drawer.Dialog className="studio-settings-drawer">
            <Drawer.CloseTrigger aria-label={template ? "关闭模板排版" : "关闭简历设置"} />
            <Drawer.Header className="studio-settings-header">
              <Drawer.Heading>{template ? "模板排版" : "简历设置"}</Drawer.Heading>
            </Drawer.Header>
            <Drawer.Body className="studio-settings-body">
              {settingsContent}
            </Drawer.Body>
            <Drawer.Footer className="studio-settings-footer">
              <Button
                variant="ghost"
                size="sm"
                onPress={() => setResetStyle(true)}
              >
                <Undo2 size={14} /> 恢复默认排版
              </Button>
              <Button slot="close" size="sm" className="primary-btn">
                完成
              </Button>
            </Drawer.Footer>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
      {modal === "template" && !template && (
        <ResumeTemplateDialog
          appearance={appearance}
          pending={applyingTemplate}
          onClose={() => setModal(null)}
          onApply={(selected) => void applyResumeTemplate(selected)}
        />
      )}
      {modal === "generate-template" && (
        <TemplateGenerationDialog
          disabled={!editable || applyingTemplate}
          applying={applyingTemplate}
          onClose={() => { if (!applyingTemplate) setModal(null); }}
          previewForResume={template ? undefined : (draft) => ({
            ...draft,
            markdown,
            appearance: applyGeneratedTemplateAppearance(appearance, markdown, draft),
          })}
          onApply={(draft) => {
            if (!editable) return;
            if (!template) {
              void applyResumeTemplate(draft);
              return;
            }
            // 工作台仍以同一个表单保存，点击应用才一次写入全部生成字段。
            template.update({
              title: draft.name,
              markdown: draft.markdown,
              appearance: draft.appearance,
              customAppearance: null,
            });
            setEditingFreeLayout(false);
            setModal(null);
            notice("已应用生成模板，保存草稿后生效");
          }}
        />
      )}
      <Dialog
        open={modal === "section"}
        onClose={() => setModal(null)}
        title="添加章节"
        description={
          outline.length
            ? "将在“" +
              outline[activeSection].title +
              "”后添加，之后可拖动调整顺序。"
            : "选择常用章节，或输入自己的标题。"
        }
      >
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (sectionTitle.trim()) addSection(sectionTitle.trim());
          }}
        >
          <div
            className="editor-section-suggestions"
            role="group"
            aria-label="常用章节"
          >
            {[
              "个人简介",
              "工作经历",
              "项目经验",
              "教育背景",
              "专业技能",
              "荣誉奖项",
            ].map((title) => (
              <button
                type="button"
                key={title}
                onClick={() => addSection(title)}
              >
                <Plus size={13} />
                {title}
              </button>
            ))}
          </div>
          <TextField value={sectionTitle} onChange={setSectionTitle}>
            <Label>自定义章节标题</Label>
            <Input autoFocus maxLength={40} placeholder="例如：开源贡献" />
          </TextField>
          <div className="dialog-actions">
            <Button
              variant="outline"
              type="button"
              onPress={() => setModal(null)}
            >
              取消
            </Button>
            <Button
              type="submit"
              className="primary-btn"
              isDisabled={!sectionTitle.trim()}
            >
              添加并开始写
            </Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={!!pendingImport}
        onClose={() => setPendingImport(null)}
        title="替换当前简历正文？"
        description="只替换内容，保留当前排版。确认前不会修改简历，替换前会保存历史版本。"
      >
        <p className="delete-name">{pendingImport?.name}</p>
        <div className="dialog-actions">
          <Button variant="outline" onPress={() => setPendingImport(null)}>
            取消
          </Button>
          <Button
            className="primary-btn"
            onPress={async () => {
              if (!pendingImport) return;
              const saved = await saveEditorVersion("导入前备份");
              if (!saved) {
                notice("历史备份失败，已停止替换，请先下载完整备份");
                return;
              }
              sourceChange(pendingImport.text);
              setPendingImport(null);
              notice(template ? "已替换示例正文" : "已替换正文，原内容可从历史版本恢复");
            }}
          >
            确认替换正文
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={resetStyle}
        onClose={() => setResetStyle(false)}
        title="恢复默认排版？"
        description={template
          ? "将恢复此模板的默认基础样式、配色、字体、间距、纸张和 CSS，保留正文、章节栏位和照片。"
          : "将重置主题、配色、字体、间距、纸张和自定义 CSS，保留正文和照片。当前排版会先保存到历史版本。"}
      >
        <div className="dialog-actions">
          <Button variant="outline" onPress={() => setResetStyle(false)}>
            取消
          </Button>
          <Button
            className="primary-btn"
            onPress={async () => {
              const saved = await saveEditorVersion("恢复排版前备份");
              if (!saved) {
                notice("备份失败，已停止恢复排版");
                return;
              }
              // 模板回到独立的默认外观，正文与当前照片仍由草稿持有。
              if (template) {
                template.update({
                  appearance: { ...template.defaultAppearance, templateBaseStyle: "custom", photo: appearance.photo },
                  customAppearance: null,
                });
              } else {
                // 同时清除旧预设标记和自定义样式暂存，避免恢复已重置的样式。
                setAppearance({
                  ...defaultAppearance,
                  layout: defaultAppearance.layout,
                  templateBaseStyle: "custom",
                  customBaseAppearance: undefined,
                  baseCss: "",
                  paperVariant: null,
                  templateSidebar: null,
                  appliedTemplate: null,
                  photo: appearance.photo,
                });
              }
              setResetStyle(false);
              notice("已恢复默认排版");
            }}
          >
            恢复默认
          </Button>
        </div>
      </Dialog>
      <input
        ref={importRef}
        type="file"
        accept=".md,.markdown"
        hidden
        onChange={async (e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          try {
            if (file.size > 600000) throw Error("文件过大");
            const text = await file.text();
            if (text.length > 150000) throw Error("简历内容最多 150,000 字符");
            setPendingImport({ name: file.name, text });
          } catch (error) {
            notice(error instanceof Error ? error.message : "导入失败");
          }
          input.value = "";
        }}
      />
      {editable && decorationDialog && (
        <PaperDecorationDialog images={appearance.paperDecorations ?? []} initialSelection={decorationDialog.id}
          onClose={() => setDecorationDialog(null)}
          onConfirm={(update) => {
            setAppearance((current) => ({ paperDecorations: update(current.paperDecorations ?? []) }));
            setDecorationDialog(null);
          }}
        />
      )}
      {photoOpen && (
        <PhotoUploadDialog
          value={appearance.photo}
          onClose={() => setPhotoOpen(false)}
          onConfirm={(photo) => {
            if (photo !== appearance.photo) {
              // 保留模板或手动设置的布局；旧默认尺寸在换图时也更新。
              const keepLayout = photo && (appearance.photoPosition !== null ||
                appearance.photoScale !== defaultAppearance.photoScale || appearance.photoScaleY !== null);
              setAppearance({
                photo,
                photoScale: keepLayout ? appearance.photoScale : photo ? initialPhotoScale : defaultAppearance.photoScale,
                photoScaleY: keepLayout ? appearance.photoScaleY : null,
                photoPosition: keepLayout ? appearance.photoPosition : null,
                photoLocked: photo ? appearance.photoLocked : false,
                // 换图从新文件的原始方向开始，确认同一张图时保留方向。
                photoTransform: undefined,
              });
            }
            setPhotoOpen(false);
          }}
        />
      )}
      <Dialog
        open={modal === "export"}
        dismissible={!busy}
        onClose={() => {
          if (!busy) setModal(null);
        }}
        title="准备好，出发。"
        description="选择一种格式，把你的下一步交到对的人手中。"
      >
        <fieldset
          className="studio-export-options"
          aria-label="导出格式"
          disabled={busy}
        >
          <div className="export-format-grid">
            {[
              {
                id: "pdf",
                label: "PDF 文档",
                Icon: FileText,
                description: "适合正式投递",
              },
              {
                id: "png",
                label: "高清长图",
                Icon: ImagePlus,
                description: "适合快速预览",
              },
              {
                id: "md",
                label: "Markdown",
                Icon: FileCode2,
                description: "保留完整源码",
              },
            ].map(({ id, label, Icon, description }) => (
              <label className="studio-export-card" key={id}>
                <input
                  type="radio"
                  name="resume-export-format"
                  value={id}
                  checked={format === id}
                  onChange={() => setFormat(id as typeof format)}
                />
                <span>
                  <Icon size={24} />
                  <b>{label}</b>
                  <small>{description}</small>
                  <i>{format === id && <Check size={11} />}</i>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="export-summary">
          <span>文件名称</span>
          <b>
            {resume.title}.{format}
          </b>
          <span>页面规格</span>
          <b>
            {paper.label} · {pageCount} 页
          </b>
          <span>纸张底色</span>
          <b>
            {paperColors.find(
              (color) => color.value === appearance.paperColor.toLowerCase(),
            )?.label || appearance.paperColor}
          </b>
        </div>
        <p className="export-note">
          PDF 使用高清图片保留版式。需要可选中文字的
          PDF，请使用浏览器打印并选择“另存为
          PDF”。外部图片需允许跨域才能生成图片与 PDF。
        </p>
        <div className="dialog-actions">
          <Button
            variant="outline"
            isDisabled={busy}
            onPress={() => window.print()}
          >
            <Printer size={15} /> 浏览器打印
          </Button>
          <Button isPending={busy} className="primary-btn" onPress={doExport}>
            <Download size={16} />
            {busy ? "正在生成…" : "导出并下载"}
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={modal === "history"}
        onClose={() => setModal(null)}
        title="每一次修改，都有迹可循。"
        description="保留最近 30 个版本；恢复前会备份当前内容。"
        wide
      >
        <div className="history-layout">
          <div className="history-list">
            <Button
              variant="outline"
              onPress={async () => {
                notice(
                  (await saveEditorVersion())
                    ? "当前版本已保存"
                    : "版本保存失败，请下载备份",
                );
              }}
            >
              <Plus size={14} /> 保存当前版本
            </Button>
            {!history.length && (
              <p className="muted">还没有历史版本。保存一次，留下这个起点。</p>
            )}
            {history.map((s) => (
              <button
                className={s.id === snapshotId ? "active" : ""}
                key={s.id}
                onClick={() => setSnapshotId(s.id)}
              >
                <History size={15} />
                <span>
                  <b>{s.label}</b>
                  <small>{dayjs(s.savedAt).format("MM.DD HH:mm:ss")}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="history-preview">
            {selectedSnapshot ? (
              <>
                <h4>{selectedSnapshot.resume.title}</h4>
                <pre>{selectedSnapshot.resume.markdown}</pre>
                <Button
                  className="primary-btn"
                  onPress={async () => {
                    if (await restoreEditorVersion(selectedSnapshot)) {
                      setModal(null);
                      notice("历史版本已恢复，原内容已备份");
                    } else notice("恢复尚未保存，请下载备份");
                  }}
                >
                  恢复此版本
                </Button>
              </>
            ) : (
              <div className="empty-state">
                <History size={28} />
                <p>选择一个版本查看内容</p>
              </div>
            )}
          </div>
        </div>
      </Dialog>
      <Dialog
        open={modal === "check"}
        onClose={() => setModal(null)}
        title="投递前，再检查一遍。"
        description="本地规则检查常见错字与技术名词，不等同于全面校对。"
      >
        <div className="check-result">
          {issues.length ? (
            <>
              <div className="check-result-title">
                <AlertCircle size={21} />
                <b>发现 {issues.length} 处可以改进的表达</b>
              </div>
              {issues.map((issue) => (
                <div className="issue-row" key={issue.index}>
                  <span>
                    <del>{issue.text}</del>
                    <ArrowUpRight size={13} />
                    <b>{issue.suggestion}</b>
                    <small>{issue.reason}</small>
                  </span>
                </div>
              ))}
              <Button
                className="primary-btn"
                onPress={async () => {
                  if (!(await saveEditorVersion("纠错前备份"))) return;
                  change(fixIssues(markdown));
                  notice("已修正常见错误，原内容已备份");
                }}
              >
                修正全部 {issues.length} 处
              </Button>
            </>
          ) : (
            <div className="check-ok">
              <CheckCircle2 size={38} />
              <h3>没有发现规则范围内的问题</h3>
              <p>投递前，仍建议再人工通读一次。</p>
            </div>
          )}
          {hints.length > 0 && (
            <div className="writing-hints">
              <h4>
                <Sparkles size={15} /> 内容小建议
              </h4>
              {hints.map((h) => (
                <p key={h}>{h}</p>
              ))}
            </div>
          )}
        </div>
      </Dialog>
      {modal === "css" && paperStyles && (
        <CssDesignDialog
          template={!!template}
          editable={editable}
          markdown={markdown}
          appearance={appearance}
          styles={paperStyles}
          fitScale={fitScale}
          onClose={() => setModal(null)}
          onApply={applyCssStyles}
        />
      )}
      {modal === "translate" && (
        <ResumeTranslation
          markdown={markdown}
          onClose={() => setModal(null)}
          onApply={async (original, translated) => {
            // 云端以实时编辑器快照为准，本地以当前草稿为准。备份期间也可能有新修改。
            const readLocal = () => editorStore.state.library.resumes.find((item) => item.id === id);
            const isCurrent = () => cloud ? translated.matches(rich.current) : readLocal()?.markdown === original;
            if (!isCurrent()) {
              notice("原稿已变化，请重新翻译后再应用");
              return false;
            }
            if (!(await saveEditorVersion("翻译前原稿"))) return false;
            const current = cloud ? project(cloud.collaboration.doc, cloud.resume) : readLocal();
            if (!current || !isCurrent()) {
              notice("原稿已变化，请重新翻译后再应用");
              return false;
            }
            // 栏宽按发起翻译时的源码位置迁移，保留源码模式中的空行偏移。
            const patch = remapTranslationAppearance(original, translated.markdown, current.appearance);
            if (cloud) {
              if (!applyCollaborativeTranslation(rich.current, cloud.collaboration.doc, translated, patch)) {
                notice("云端原稿暂时无法写回，请同步后再试");
                return false;
              }
            } else {
              persistResume({ markdown: translated.markdown, appearance: { ...current.appearance, ...patch } });
            }
            notice("译文已应用，原稿已保存在历史版本");
            return true;
          }}
        />
      )}
      {modal === "icons" && (
        <Dialog
          open
          onClose={() => setModal(null)}
          title="插入图标"
          description="搜索名称或按分类浏览，选择后插入光标位置。"
          wide
          className="icon-picker-dialog"
        >
          <LibrarySearch
            label="搜索图标"
            placeholder="搜索邮箱、电话、GitHub…"
            value={iconSearch}
            onChange={setIconSearch}
            autoFocus
          />
          <div
            className="icon-library-categories"
            role="group"
            aria-label="图标分类"
          >
            {iconCategories.map((category) => {
              const count =
                category === "全部"
                  ? resumeIconDefinitions.length
                  : resumeIconDefinitions.filter(
                      (icon) => icon.category === category,
                    ).length;
              return (
                <Button
                  key={category}
                  type="button"
                  size="sm"
                  variant={iconCategory === category ? "secondary" : "ghost"}
                  aria-pressed={iconCategory === category}
                  onPress={() =>
                    setIconCategory(category as "全部" | ResumeIconCategory)
                  }
                >
                  {category}
                  <span>{count}</span>
                </Button>
              );
            })}
          </div>
          <div className="icon-library-summary" aria-live="polite">
            {iconSearch.trim()
              ? `搜索结果 · ${filteredResumeIcons.length}`
              : `${filteredResumeIcons.length} 个图标`}
          </div>
          <div className="icon-library">
            {filteredResumeIcons.map(({ name, label, Icon }) => (
              <Button
                variant="ghost"
                key={name}
                type="button"
                aria-label={"插入 " + name}
                onPress={() => {
                  insertText(`icon:${name} `);
                  setModal(null);
                  notice("图标已插入");
                }}
              >
                <Icon size={24} strokeWidth={1.7} />
                <small>{label}</small>
              </Button>
            ))}
            {filteredResumeIcons.length === 0 && (
              <div className="icon-library-empty">
                没有找到“{iconSearch}”相关图标
              </div>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
