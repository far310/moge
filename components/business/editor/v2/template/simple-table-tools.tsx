"use client";

import { autoUpdate } from "@floating-ui/react";
import {
  CellSelection,
  columnResizingPluginKey,
  deleteCellSelection,
  moveTableColumn,
  moveTableRow,
  selectedRect,
} from "@tiptap/pm/tables";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  ArrowDown,
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpAZ,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  ChevronRight,
  Eraser,
  Merge,
  MoreHorizontal,
  MoreVertical,
  PaintBucket,
  Plus,
  Scan,
  Split,
  Table2,
  Trash2,
} from "lucide-react";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { tableCellColors } from "@/features/resume/markdown/table";
import { OverlayContainerContext } from "./hooks/use-overlay-container";
import {
  canSortTable,
  extendTableEdge,
  hasTableHeader,
  isLiveTable,
  readTableTarget,
  selectTableScope,
  setTableColumnWidths,
  sortTableRows,
  type TableTarget,
  type TableToolScope,
} from "./simple-table-commands";
import { Button } from "./tiptap-ui-primitive/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./tiptap-ui-primitive/dropdown-menu";
import "./simple-table-tools.scss";

/** 浮层中的可见矩形由编辑器与表格自己的滚动范围共同决定。 */
type TableGeometry = {
  row: CSSProperties | null;
  column: CSSProperties | null;
  cell: CSSProperties | null;
  addRow: CSSProperties | null;
  addColumn: CSSProperties | null;
  selection: CSSProperties | null;
  /** 纸面内两列之间的分隔位置与逻辑列宽，宽度单位为纸张未缩放像素。 */
  resize: { style: CSSProperties; widths: number[]; scale: number } | null;
};

/** 纸面表格与 ProseMirror 共用文档位置，覆盖层通过此接口读取纸面 DOM。 */
export type PaperTableView = {
  paper: HTMLElement;
  scroller: HTMLElement;
  tableAt: (position: number) => HTMLTableElement | null;
  cellAt: (position: number) => HTMLTableCellElement | null;
  positionOf: (cell: HTMLTableCellElement) => number | undefined;
};

/** 用表格自身和正文滚动区的交集定位操作入口，裁剪后的选区仍随网格移动。 */
function measureTable(
  editor: Editor,
  surface: HTMLElement,
  target: TableTarget,
  table: HTMLTableElement,
  paperView?: PaperTableView,
): TableGeometry {
  const outer = surface.getBoundingClientRect();
  const scroller = paperView?.scroller ?? surface.closest<HTMLElement>(".rich-scroll") ?? surface;
  const frame = scroller.getBoundingClientRect();
  const frameLeft = Math.max(frame.left + scroller.clientLeft, 0);
  const frameRight = Math.min(
    frame.left + scroller.clientLeft + scroller.clientWidth,
    window.innerWidth,
  );
  const toolbarBottom =
    surface.querySelector(".simple-editor-toolbar-row")?.getBoundingClientRect()
      .bottom ?? frame.top;
  const frameTop = Math.max(frame.top, toolbarBottom, 0);
  const frameBottom = Math.min(
    frame.top + scroller.clientTop + scroller.clientHeight,
    window.innerHeight,
  );
  const viewport = paperView ? frame : (table.parentElement?.getBoundingClientRect() ?? frame);
  const grid = table.getBoundingClientRect();
  const left = Math.max(grid.left, viewport.left, frameLeft);
  const right = Math.min(grid.right, viewport.right, frameRight);
  const top = Math.max(grid.top, frameTop);
  const bottom = Math.min(grid.bottom, frameBottom);
  const rows = table.rows;
  const columns = table.querySelectorAll("colgroup > col");
  const cell = (paperView ? paperView.cellAt(target.cell) : editor.view.nodeDOM(target.cell) as HTMLElement | null)?.getBoundingClientRect();
  const rect =
    editor.state.selection instanceof CellSelection &&
    readTableTarget(editor)?.pos === target.pos
      ? selectedRect(editor.state)
      : null;
  const row = rows.item(target.top)?.getBoundingClientRect();
  /** 纸面 GFM 表格没有 colgroup，用覆盖该列且跨度最小的实际单元格定位。 */
  function columnBounds(index: number) {
    const column = columns.item(index)?.getBoundingClientRect();
    if (column?.width || !paperView) return column;
    let best = target.map.width + 1;
    let result: { left: number; right: number } | undefined;
    for (let row = 0; row < target.map.height; row++) {
      const relative = target.map.map[row * target.map.width + index];
      const bounds = target.map.findCell(relative);
      const span = bounds.right - bounds.left;
      if (span >= best) continue;
      const rect = paperView.cellAt(target.start + relative)?.getBoundingClientRect();
      if (!rect?.width) continue;
      const width = rect.width / span;
      result = { left: rect.left + (index - bounds.left) * width, right: rect.left + (index + 1 - bounds.left) * width };
      best = span;
      if (span === 1) break;
    }
    return result;
  }

  const column = columnBounds(target.left);
  const rowTop = Math.max(row?.top ?? bottom, top);
  const rowBottom = Math.min(row?.bottom ?? top, bottom);
  const colLeft = Math.max(column?.left ?? cell?.left ?? right, left);
  const colRight = Math.min(column?.right ?? cell?.right ?? left, right);
  const bandLeft =
    (rect && columnBounds(rect.left)?.left) ??
    cell?.left ??
    right;
  const bandRight =
    (rect && columnBounds(rect.right - 1)?.right) ??
    cell?.right ??
    left;
  const bandTop =
    (rect && rows.item(rect.top)?.getBoundingClientRect().top) ??
    cell?.top ??
    bottom;
  const bandBottom =
    (rect && rows.item(rect.bottom - 1)?.getBoundingClientRect().bottom) ??
    cell?.bottom ??
    top;
  const selectionLeft = Math.max(bandLeft, left);
  const selectionRight = Math.min(bandRight, right);
  const selectionTop = Math.max(bandTop, top);
  const selectionBottom = Math.min(bandBottom, bottom);
  const valid = right > left && bottom > top;
  const selectionVisible =
    valid && selectionRight > selectionLeft && selectionBottom > selectionTop;
  // 把手可点击区域比胶囊宽，窄屏时最多贴到面板边缘。
  const lane = 24;
  const rowLeft = Math.max(left - lane, frameLeft);
  const columnTop = Math.max(grid.top - lane, frameTop);
  const edgeRight = Math.min(grid.right + lane, frameRight);
  const edgeBottom = Math.min(grid.bottom + lane, frameBottom);
  const cellLeft = Math.max(
    frameLeft,
    Math.min(selectionRight - lane / 2, frameRight - lane),
  );
  const cellTop = Math.max(
    frameTop,
    Math.min((selectionTop + selectionBottom - lane) / 2, frameBottom - lane),
  );

  /** 将浏览器坐标转换成覆盖层内坐标，尺寸对应完整的点击区域。 */
  function place(
    x: number,
    y: number,
    width: number,
    height: number,
  ): CSSProperties {
    return { left: x - outer.left, top: y - outer.top, width, height };
  }

  const divider = column?.right;
  const canResize = paperView && valid && target.left + 1 < target.map.width &&
    divider !== undefined && divider > left + 5 && divider < right - 5;
  const scale = grid.width / table.offsetWidth;
  return {
    row:
      valid && rowBottom > rowTop && left - rowLeft >= 10
        ? place(rowLeft, rowTop, left - rowLeft, rowBottom - rowTop)
        : null,
    column:
      valid && colRight > colLeft && grid.top - columnTop >= 10
        ? place(colLeft, columnTop, colRight - colLeft, grid.top - columnTop)
        : null,
    cell: selectionVisible ? place(cellLeft, cellTop, lane, lane) : null,
    addRow:
      valid && edgeBottom - grid.bottom >= 10
        ? place(left, grid.bottom, right - left, edgeBottom - grid.bottom)
        : null,
    addColumn:
      valid && right >= grid.right - 1 && edgeRight - grid.right >= 10
        ? place(grid.right, top, edgeRight - grid.right, bottom - top)
        : null,
    selection: selectionVisible
      ? place(
          selectionLeft,
          selectionTop,
          selectionRight - selectionLeft,
          selectionBottom - selectionTop,
        )
      : null,
    resize: canResize && scale > 0 ? {
      style: place(divider - 5, top, 10, bottom - top),
      widths: Array.from({ length: target.map.width }, (_, index) => {
        const bounds = columnBounds(index);
        return Math.round((bounds ? bounds.right - bounds.left : grid.width / target.map.width) / scale);
      }),
      scale,
    } : null,
  };
}

/** 跟随目标表和面板滚动测量位置，悬停手柄与实际输入选区可以独立定位。 */
function useTableGeometry(editor: Editor, surface: HTMLElement, target: TableTarget | null, paperView?: PaperTableView) {
  const [geometry, setGeometry] = useState<TableGeometry | null>(null);
  const wrapper = target && editor.view.nodeDOM(target.pos);
  const table = paperView ? (target && paperView.tableAt(target.pos))
    : wrapper instanceof HTMLTableElement ? wrapper : wrapper instanceof HTMLElement ? wrapper.querySelector("table") : null;
  const { doc, selection } = editor.state;
  useLayoutEffect(() => {
    if (!table || !target) {
      setGeometry(null);
      return;
    }
    return autoUpdate(table, surface, () => setGeometry(measureTable(editor, surface, target, table, paperView)));
    // 逻辑位置、文档或选区变化时才需要重建监听。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, surface, table, target?.cell, doc, selection, paperView]);
  return geometry;
}

/** 在编辑器覆盖层绘制连续列宽线，避免合并单元格让原生装饰线分段。
 * @param editor 当前可视化编辑器实例，用于读取列宽插件状态及对应单元格。
 * @param surface 编辑器覆盖层容器，用于把视口坐标转换为容器内坐标。
 * @returns 列宽手柄激活时显示的装饰线；未激活时不渲染。
 */
export function SimpleTableResizeGuide({
  editor,
  surface,
}: {
  editor: Editor;
  surface: HTMLElement;
}) {
  const guideRef = useRef<HTMLDivElement>(null);
  const resize = useEditorState({
    editor,
    selector: ({ editor }) => columnResizingPluginKey.getState(editor.state),
    equalityFn: Object.is,
  });

  useLayoutEffect(() => {
    const guide = guideRef.current;
    if (!guide || !resize || resize.activeHandle < 0) return;
    const cell = editor.view.nodeDOM(resize.activeHandle);
    if (!(cell instanceof HTMLTableCellElement)) return;
    const cellElement = cell as HTMLTableCellElement;
    const table = cellElement.closest("table");
    const viewport = table?.closest<HTMLElement>(".tableWrapper");
    if (!table || !viewport) return;

    /** 跟随实际单元格边缘，按表格总高度绘制并裁剪到横向滚动窗口。 */
    function placeGuide() {
      if (!guide || !table || !viewport || !cellElement.isConnected) return;
      const grid = table.getBoundingClientRect();
      const frame = viewport.getBoundingClientRect();
      const outer = surface.getBoundingClientRect();
      const boundary = cellElement.getBoundingClientRect().right;
      const halfWidth = resize?.dragging ? 2 : 1.5;
      const frameLeft = frame.left + viewport.clientLeft;
      const left = Math.max(boundary - halfWidth, frameLeft);
      const right = Math.min(boundary + halfWidth, frameLeft + viewport.clientWidth);
      guide.style.visibility = right > left && grid.height > 0 ? "visible" : "hidden";
      guide.style.width = `${Math.max(0, right - left)}px`;
      guide.style.height = `${grid.height}px`;
      guide.style.transform = `translate(${left - outer.left}px, ${grid.top - outer.top}px)`;
    }

    // 拖动预览只改 DOM 列宽，拖动期间逐帧跟踪，无须等待文档事务或重渲染。
    return autoUpdate(cellElement, guide, placeGuide, { animationFrame: !!resize.dragging });
  }, [editor, resize, surface]);

  if (!resize || resize.activeHandle < 0) return null;
  return (
    <div
      ref={guideRef}
      className="simple-table-resize-guide"
      data-dragging={!!resize.dragging || undefined}
      aria-hidden="true"
    />
  );
}

/** 表格手柄跟随悬停或触屏点选，菜单打开后使用固定的操作对象。 */
export function SimpleTableTools({
  editor,
  surface,
  paperView,
}: {
  editor: Editor;
  surface: HTMLElement;
  paperView?: PaperTableView;
}) {
  const { selection } = useEditorState({
    editor,
    selector: ({ editor }) => ({
      selection: editor.state.selection,
      doc: editor.state.doc,
    }),
    equalityFn: (previous, next) =>
      previous.doc === next?.doc && previous.selection === next?.selection,
  });
  const compactMenu = useCompactTableMenu();
  const [hovered, setHovered] = useState<HTMLTableCellElement | null>(null);
  const [menu, setMenu] = useState<{
    scope: TableToolScope;
    target: TableTarget;
    selection: CellSelection;
  } | null>(null);
  const dom = editor.view.dom;
  const root = paperView?.paper ?? dom;
  const activeMenu =
    menu && isLiveTable(editor, menu.target) && menu.selection.eq(selection)
      ? menu
      : null;
  const position =
    hovered?.isConnected && root.contains(hovered)
      ? (paperView ? paperView.positionOf(hovered) : editor.view.posAtDOM(hovered, 0) - 1)
      : undefined;
  const selectedTarget = readTableTarget(editor);
  const cellSelection = selection instanceof CellSelection;
  const hoverTarget =
    position !== undefined ? readTableTarget(editor, position) : null;
  const target =
    activeMenu?.target ??
    (cellSelection ? selectedTarget : (hoverTarget ?? selectedTarget));
  const geometry = useTableGeometry(editor, surface, target, paperView);
  const sameCell = selectedTarget?.cell === target?.cell;
  const separateFocus = useTableGeometry(editor, surface, sameCell ? null : selectedTarget, paperView);
  const focusGeometry = sameCell ? geometry : separateFocus;

  useEffect(() => {
    /** 把手也在监听范围内，从单元格移动到边缘时不会丢失悬停对象。 */
    function hover(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !(event.target instanceof Element))
        return;
      if (event.target.closest(".simple-table-tools, .simple-table-menu"))
        return;
      const cell = event.target.closest("td, th");
      if (cell instanceof HTMLTableCellElement && root.contains(cell))
        setHovered(cell);
      else if (!event.target.closest(".tableWrapper")) setHovered(null);
    }
    /** 触屏点选后使用编辑器的实际选区，清理之前的鼠标悬停。 */
    function resetHover() {
      setHovered(null);
    }
    surface.addEventListener("pointermove", hover);
    surface.addEventListener("pointerleave", resetHover);
    root.addEventListener("pointerdown", resetHover);
    return () => {
      surface.removeEventListener("pointermove", hover);
      surface.removeEventListener("pointerleave", resetHover);
      root.removeEventListener("pointerdown", resetHover);
    };
  }, [root, surface]);

  const activeAnchor = activeMenu?.scope === "cell" ? focusGeometry?.cell : activeMenu && geometry?.[activeMenu.scope];
  useEffect(() => {
    if (menu && !activeAnchor) setMenu(null);
  }, [menu, activeAnchor]);

  if (!target || !geometry) return null;

  /** 记住打开时的真实选区，协作变更或滚离目标后自动关闭。 */
  function setMenuOpen(scope: TableToolScope, open: boolean) {
    if (!open) {
      setMenu((current) => (current?.scope === scope ? null : current));
      return;
    }
    const anchor = scope === "cell" ? selectedTarget : target;
    if (!anchor) return;
    const selection = selectTableScope(editor, anchor, scope);
    if (selection) setMenu({ scope, target: anchor, selection });
  }

  return (
    <OverlayContainerContext.Provider value={surface}>
      <div className="simple-table-tools" data-paper-table-tools={paperView ? "" : undefined}
        aria-label={paperView ? "预览表格操作" : "表格操作"} role="group">
        {selectedTarget && focusGeometry?.selection && (
          <div
            className={paperView ? "paper-table-selection" : "simple-table-selection"}
            data-range={cellSelection || undefined}
            style={focusGeometry.selection}
            aria-hidden="true"
          />
        )}
        <TableHandle
          editor={editor}
          preview={!!paperView}
          compactMenu={compactMenu}
          scope="row"
          target={target}
          style={geometry.row}
          open={activeMenu?.scope === "row"}
          onOpenChange={(open) => setMenuOpen("row", open)}
        />
        <TableHandle
          editor={editor}
          preview={!!paperView}
          compactMenu={compactMenu}
          scope="column"
          target={target}
          style={geometry.column}
          open={activeMenu?.scope === "column"}
          onOpenChange={(open) => setMenuOpen("column", open)}
        />
        <TableHandle
          editor={editor}
          preview={!!paperView}
          compactMenu={compactMenu}
          scope="cell"
          target={selectedTarget ?? target}
          style={focusGeometry?.cell ?? null}
          open={activeMenu?.scope === "cell"}
          onOpenChange={(open) => setMenuOpen("cell", open)}
        />
        {geometry.addColumn && (
          <TableEdgeButton
            label={paperView ? "在预览表格右侧添加一列" : "在表格右侧添加一列"}
            kind="column"
            style={geometry.addColumn}
            onClick={() => extendTableEdge(editor, target, "column", !paperView)}
          />
        )}
        {geometry.addRow && (
          <TableEdgeButton
            label={paperView ? "在预览表格底部添加一行" : "在表格底部添加一行"}
            kind="row"
            style={geometry.addRow}
            onClick={() => extendTableEdge(editor, target, "row", !paperView)}
          />
        )}
        {paperView && geometry.resize && !activeMenu && (
          <PaperColumnGrip editor={editor} target={target} geometry={geometry.resize} />
        )}
      </div>
    </OverlayContainerContext.Provider>
  );
}

/** 纸面分隔线在拖动时预览位置，松开后只提交一次可撤销的表格事务。 */
function PaperColumnGrip({ editor, target, geometry }: {
  editor: Editor;
  target: TableTarget;
  geometry: NonNullable<TableGeometry["resize"]>;
}) {
  const drag = useRef<{ pointer: number; start: number; delta: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const index = target.left;
  const width = geometry.widths[index];
  const next = geometry.widths[index + 1];
  const min = Math.min(25, width, next);

  /** 相邻两列分配同一段宽度，避免拖动时整张纸面表格缩放。 */
  function resize(delta: number, commit: boolean) {
    const amount = Math.max(min - width, Math.min(next - min, Math.round(delta)));
    if (!commit) {
      setOffset(amount * geometry.scale);
      return;
    }
    setOffset(0);
    if (!amount) return;
    const widths = [...geometry.widths];
    widths[index] += amount;
    widths[index + 1] -= amount;
    setTableColumnWidths(editor, target, widths);
  }

  return (
    <div
      role="separator"
      aria-label={`调整预览表格第 ${index + 1} 列宽`}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={width + next - min}
      aria-valuenow={width}
      tabIndex={0}
      className="paper-table-column-grip"
      style={{ ...geometry.style, transform: `translateX(${offset}px)` }}
      data-dragging={offset !== 0 || undefined}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, start: event.clientX, delta: 0 };
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (current?.pointer !== event.pointerId) return;
        current.delta = (event.clientX - current.start) / geometry.scale;
        resize(current.delta, false);
      }}
      onPointerUp={(event) => {
        const current = drag.current;
        if (current?.pointer !== event.pointerId) return;
        drag.current = null;
        resize(current.delta, true);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
        setOffset(0);
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        resize(event.key === "ArrowLeft" ? -12 : 12, true);
      }}
    />
  );
}

/** 边缘加号直接加行列，保留菜单外的快速入口。 */
function TableEdgeButton({
  label,
  kind,
  style,
  onClick,
}: {
  label: string;
  kind: "row" | "column";
  style: CSSProperties;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      showTooltip={false}
      variant="ghost"
      style={style}
      className="simple-table-edge"
      data-edge={kind}
      aria-label={label}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <Plus aria-hidden="true" size={14} />
    </Button>
  );
}

const horizontalOptions = [
  { value: "left", label: "左对齐", Icon: AlignLeft },
  { value: "center", label: "水平居中", Icon: AlignCenter },
  { value: "right", label: "右对齐", Icon: AlignRight },
] as const;
const verticalOptions = [
  { value: "top", label: "顶部对齐", Icon: AlignStartHorizontal },
  { value: "middle", label: "垂直居中", Icon: AlignCenterHorizontal },
  { value: "bottom", label: "底部对齐", Icon: AlignEndHorizontal },
] as const;

/** 每次向指定方向增加一行或一列，触屏和键盘也能建立矩形选区。 */
const rangeOptions = [
  { edge: "top", step: -1, label: "向上选一行", Icon: ArrowUp },
  { edge: "bottom", step: 1, label: "向下选一行", Icon: ArrowDown },
  { edge: "left", step: -1, label: "向左选一列", Icon: ArrowLeft },
  { edge: "right", step: 1, label: "向右选一列", Icon: ArrowRight },
] as const;

/** 单元格菜单内可切换的操作面板。 */
type TableMenuPanel = "color" | "alignment" | "range";

/** 小屏与触屏使用同一个菜单面板显示子项，避免两个并排浮层互相遮挡。 */
function useCompactTableMenu() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 640px), (pointer: coarse)");
    /** 窗口缩放或旋转时重新选择菜单布局。 */
    function update() {
      setCompact(media.matches);
    }
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return compact;
}

/** 桌面子菜单单独挂载，避免被父菜单的滚动容器裁切。 */
function TableStyleSubmenu({
  label,
  icon,
  children,
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const surface = useContext(OverlayContainerContext);
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        {icon}
        {label}
        <ChevronRight className="simple-table-menu-chevron" />
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal container={surface ?? undefined}>
        <DropdownMenuSubContent
          className="simple-editor-context-menu simple-table-menu simple-table-submenu"
          sideOffset={5}
        >
          {children}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

/** 行列菜单操作真实整行列，单元格菜单支持现有框选范围和合并单元格。 */
function TableHandle({
  editor,
  preview,
  scope,
  target,
  style,
  open,
  onOpenChange,
  compactMenu,
}: {
  editor: Editor;
  preview: boolean;
  scope: TableToolScope;
  target: TableTarget;
  style: CSSProperties | null;
  open: boolean;
  compactMenu: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [panel, setPanel] = useState<TableMenuPanel | null>(null);
  const backItem = useRef<HTMLDivElement>(null);
  const colorTrigger = useRef<HTMLDivElement>(null);
  const alignmentTrigger = useRef<HTMLDivElement>(null);
  const rangeTrigger = useRef<HTMLDivElement>(null);
  const returning = useRef<TableMenuPanel | null>(null);
  useEffect(() => {
    setPanel((current) => open && (compactMenu || current === "range") ? current : null);
  }, [open, compactMenu]);
  useLayoutEffect(() => {
    if (panel) backItem.current?.focus();
    else if (returning.current) {
      const triggers = { color: colorTrigger, alignment: alignmentTrigger, range: rangeTrigger };
      triggers[returning.current].current?.focus();
    }
    returning.current = null;
  }, [panel]);
  if (!style) return null;
  const row = scope === "row";
  const column = scope === "column";
  const axis = row || column;
  const name = row ? "行" : "列";
  const index = row ? target.top : target.left;
  const count = row ? target.map.height : target.map.width;
  const header = row && index === 0 && hasTableHeader(target);
  const Icon = row ? MoreVertical : MoreHorizontal;
  const label = (preview ? "预览" : "") + (axis ? `第 ${index + 1} ${name}操作` : "单元格操作");
  const min = row && hasTableHeader(target) ? 1 : 0;
  const editorSelection = editor.state.selection;
  const cellRange =
    open && editorSelection instanceof CellSelection ? editorSelection : null;
  const range = cellRange && selectedRect(editor.state);
  const selectionSize = !range
    ? 1
    : row
      ? range.bottom - range.top
      : range.right - range.left;
  const touchesHeader =
    row && !!range && range.top === 0 && hasTableHeader(target);
  const canMerge = !axis && open && editor.can().mergeCells();
  const canSplit = !axis && open && editor.can().splitCell();
  const items: Record<string, unknown>[] = [];
  cellRange?.forEachCell((cell) => items.push(cell.attrs));

  /** 闭合前用锁定的对象完成编辑，点击菜单时保持当前单元格选区。 */
  function run(command: () => unknown) {
    if (
      !isLiveTable(editor, target) ||
      !editorSelection.eq(editor.state.selection)
    )
      return;
    command();
    if (!preview && !editor.isDestroyed) editor.view.focus();
  }

  /** 用逻辑网格的两个角建立选区，合并格占据的位置仍指向原单元格。 */
  function extendRange(option: (typeof rangeOptions)[number]) {
    if (!range) return;
    const { edge, step } = option;
    const bounds = { ...range, [edge]: range[edge] + step };
    const { map, tableStart } = range;
    const anchor = map.map[bounds.top * map.width + bounds.left];
    const head = map.map[(bounds.bottom - 1) * map.width + bounds.right - 1];
    run(() => editor.commands.setCellSelection({
      anchorCell: tableStart + anchor,
      headCell: tableStart + head,
    }));
  }

  /** 官方移动命令处理合并单元格边界，表头行仍放在首行。 */
  function move(direction: 1 | -1) {
    if (index < min || index + direction < min || index + direction >= count)
      return;
    const options = {
      from: index,
      to: index + direction,
      pos: target.cell + 1,
    };
    const command = row ? moveTableRow(options) : moveTableColumn(options);
    run(() => command(editor.state, editor.view.dispatch));
  }

  /** 只将全选区一致的值标为已选，混合格式不显示错误的选中状态。 */
  function isValue(key: string, value: string, fallback?: string) {
    return (
      items.length > 0 &&
      items.every((attrs) => (attrs[key] ?? fallback) === value)
    );
  }

  /** 更新完整选区，即使作为锚点的单元格已经是目标样式。 */
  function applyCellStyle(key: string, value: string | null) {
    run(() => {
      const transaction = editor.state.tr;
      cellRange?.forEachCell((cell, pos) => {
        if (cell.attrs[key] !== value)
          transaction.setNodeMarkup(pos, undefined, {
            ...cell.attrs,
            [key]: value,
          });
      });
      if (transaction.docChanged) editor.view.dispatch(transaction);
    });
  }

  /** 以和 H1 下拉相同的选中底色表示整个选区的当前样式。 */
  function styleItem(
    key: string,
    value: string,
    defaultValue: string,
    label: string,
    icon: ReactNode,
  ) {
    return (
      <DropdownMenuItem
        key={value}
        data-active-state={isValue(key, value, defaultValue) ? "on" : "off"}
        onSelect={() =>
          applyCellStyle(key, value === defaultValue ? null : value)
        }
      >
        {icon}
        {label}
      </DropdownMenuItem>
    );
  }

  /** 保持根菜单打开，在同一面板内进入子项。 */
  function showPanel(event: Event, next: TableMenuPanel) {
    event.preventDefault();
    setPanel(next);
  }

  const colorItems = (
    <>
      <DropdownMenuItem
        data-active-state={isValue("background", "", "") ? "on" : "off"}
        onSelect={() => applyCellStyle("background", null)}
      >
        <Eraser />
        默认背景
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {tableCellColors.map(({ label, value }) =>
        styleItem(
          "background",
          value,
          "",
          label,
          <span
            className="simple-table-color"
            style={{ backgroundColor: value }}
            aria-hidden="true"
          />,
        ),
      )}
    </>
  );
  const alignmentItems = (
    <>
      {horizontalOptions.map(({ value, label, Icon }) =>
        styleItem("align", value, "left", label, <Icon />),
      )}
      <DropdownMenuSeparator />
      {verticalOptions.map(({ value, label, Icon }) =>
        styleItem("verticalAlign", value, "top", label, <Icon />),
      )}
    </>
  );
  // 触及表格边界的方向不可继续扩选，其他方向使用同一张逻辑网格。
  const rangeLimits = { top: 0, left: 0, bottom: target.map.height, right: target.map.width };
  const rangeItems = range && rangeOptions.map((option) => (
    <DropdownMenuItem
      key={option.edge}
      disabled={range[option.edge] === rangeLimits[option.edge]}
      onSelect={() => extendRange(option)}
    >
      <option.Icon />
      {option.label}
    </DropdownMenuItem>
  ));

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          showTooltip={false}
          className="simple-table-grip"
          data-scope={scope}
          style={style}
          data-active-state={open ? "on" : "off"}
          aria-label={label}
          title={label}
          onPointerDown={(event) => {
            if (event.pointerType === "touch") event.preventDefault();
          }}
          onClick={(event) => {
            if (
              "pointerType" in event.nativeEvent &&
              event.nativeEvent.pointerType === "touch"
            )
              onOpenChange(!open);
          }}
        >
          {axis ? (
            <Icon size={12} aria-hidden="true" />
          ) : (
            <span className="simple-table-cell-dots" aria-hidden="true" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="simple-editor-context-menu simple-table-menu"
        side={column ? "bottom" : "top"}
        align={axis ? "start" : "end"}
        sideOffset={8}
      >
        {panel ? (
          <>
            <DropdownMenuItem
              ref={backItem}
              onSelect={(event) => {
                event.preventDefault();
                returning.current = panel;
                setPanel(null);
              }}
            >
              <ArrowLeft />
              返回表格操作
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {{ color: colorItems, alignment: alignmentItems, range: rangeItems }[panel]}
          </>
        ) : (
          <>
            {row && index === 0 && (
              <>
                <DropdownMenuItem
                  data-active-state={header ? "on" : "off"}
                  onSelect={() => run(editor.commands.toggleHeaderRow)}
                >
                  <Table2 />
                  首行表头
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            {axis && (
              <>
                {!header && (
                  <>
                    <DropdownMenuItem
                      disabled={index <= min}
                      onSelect={() => move(-1)}
                    >
                      {row ? <ArrowUp /> : <ArrowLeft />}
                      {row ? "上移此行" : "左移此列"}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={index >= count - 1}
                      onSelect={() => move(1)}
                    >
                      {row ? <ArrowDown /> : <ArrowRight />}
                      {row ? "下移此行" : "右移此列"}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() =>
                        run(
                          row
                            ? editor.commands.addRowBefore
                            : editor.commands.addColumnBefore,
                        )
                      }
                    >
                      {row ? (
                        <BetweenHorizontalStart />
                      ) : (
                        <BetweenVerticalStart />
                      )}
                      {row ? "在上方插入一行" : "在左侧插入一列"}
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem
                  onSelect={() =>
                    run(
                      row
                        ? editor.commands.addRowAfter
                        : editor.commands.addColumnAfter,
                    )
                  }
                >
                  {row ? <BetweenHorizontalEnd /> : <BetweenVerticalEnd />}
                  {row ? "在下方插入一行" : "在右侧插入一列"}
                </DropdownMenuItem>
                {column && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={!canSortTable(target)}
                      onSelect={() =>
                        run(() => sortTableRows(editor, target, 1))
                      }
                    >
                      <ArrowDownAZ />
                      按此列升序
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!canSortTable(target)}
                      onSelect={() =>
                        run(() => sortTableRows(editor, target, -1))
                      }
                    >
                      <ArrowUpAZ />
                      按此列降序
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
              </>
            )}
            {!axis && (
              <>
                <DropdownMenuItem
                  disabled={!canMerge}
                  onSelect={() => run(editor.commands.mergeCells)}
                >
                  <Merge />
                  合并选中单元格
                </DropdownMenuItem>
                {canSplit && (
                  <DropdownMenuItem
                    onSelect={() => run(editor.commands.splitCell)}
                  >
                    <Split />
                    拆分单元格
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  ref={rangeTrigger}
                  disabled={!range || rangeOptions.every(({ edge }) => range[edge] === rangeLimits[edge])}
                  onSelect={(event) => showPanel(event, "range")}
                >
                  <Scan />
                  扩大单元格选区
                  <ChevronRight className="simple-table-menu-chevron" />
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            {compactMenu ? (
              <>
                <DropdownMenuItem
                  ref={colorTrigger}
                  onSelect={(event) => showPanel(event, "color")}
                >
                  <PaintBucket />
                  单元格背景
                  <ChevronRight className="simple-table-menu-chevron" />
                </DropdownMenuItem>
                <DropdownMenuItem
                  ref={alignmentTrigger}
                  onSelect={(event) => showPanel(event, "alignment")}
                >
                  <Scan />
                  对齐方式
                  <ChevronRight className="simple-table-menu-chevron" />
                </DropdownMenuItem>
              </>
            ) : (
              <>
                <TableStyleSubmenu label="单元格背景" icon={<PaintBucket />}>
                  {colorItems}
                </TableStyleSubmenu>
                <TableStyleSubmenu label="对齐方式" icon={<Scan />}>
                  {alignmentItems}
                </TableStyleSubmenu>
              </>
            )}
            {!axis && (
              <DropdownMenuItem
                onSelect={() =>
                  run(() =>
                    deleteCellSelection(editor.state, editor.view.dispatch),
                  )
                }
              >
                <Eraser />
                清空内容
              </DropdownMenuItem>
            )}
            {axis && !header && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={selectionSize >= count || touchesHeader}
                  onSelect={() =>
                    run(
                      row
                        ? editor.commands.deleteRow
                        : editor.commands.deleteColumn,
                    )
                  }
                >
                  <Trash2 />
                  删除此{name}
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
