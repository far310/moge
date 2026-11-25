"use client";

import { cn } from "cn";

import {
  useMemo,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Pagination,
  Skeleton,
  Table,
  TableLayout,
  Virtualizer,
  type Selection,
  type SortDescriptor,
} from "@heroui/react";
import {
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  useReactTable,
  type ColumnDef,
  type ExpandedState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ChevronRight,
  GripVertical,
  ListFilter,
  RefreshCw,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { InputGroup, TextField } from "@heroui/react";
import { SelectField } from "../selection/select-field";
import { GridColumnControl, GridSortControl } from "./grid-view-controls";

type ColumnSize = number | `${number}` | `${number}%` | `${number}fr`;
type SelectionMode = "none" | "single" | "multiple";
export type GridFilterOption = { id: string; label: string };

export type GridColumn<T> = {
  id: string;
  title?: string;
  render?: (row: T) => ReactNode;
  header?:
    | ReactNode
    | ((info: { sortDirection?: "ascending" | "descending" }) => ReactNode);
  cell?: (row: T, column: GridColumn<T>) => ReactNode;
  accessorKey?: keyof T & string;
  sortValue?: (row: T) => string | number | Date | null | undefined;
  sortFn?: (a: T, b: T) => number;
  searchValue?: (row: T) => string;
  filterValue?: (row: T) => string | null | undefined;
  filterOptions?: GridFilterOption[];
  filterQueryKey?: string;
  sortable?: boolean;
  allowsSorting?: boolean;
  rowHeader?: boolean;
  isRowHeader?: boolean;
  hideable?: boolean;
  allowsResizing?: boolean;
  minWidth?: number;
  maxWidth?: number;
  width?: ColumnSize;
  defaultWidth?: ColumnSize;
  align?: "start" | "center" | "end";
  pinned?: "start" | "end";
  headerClassName?: string;
  cellClassName?: string;
};

export type GridReorderEvent<T> = {
  keys: Set<string | number>;
  target: { key: string | number; dropPosition: "before" | "after" };
  reorderedData: T[];
};

export type DataGridColumn<T> = GridColumn<T>;
export type DataGridReorderEvent<T> = GridReorderEvent<T>;
export type DataGridSelection = Selection;
export type DataGridSortDescriptor = SortDescriptor;
export type DataGridSortDirection = "ascending" | "descending";
export type DataGridColumnSize = ColumnSize;

type GridKey = string | number;

function columnLabel<T>(column: GridColumn<T>) {
  return (
    column.title ??
    (typeof column.header === "string" ? column.header : column.id)
  );
}

function columnRenderer<T>(column: GridColumn<T>) {
  return column.render
    ? (row: T) => column.render?.(row)
    : column.cell
      ? (row: T) => column.cell?.(row, column)
      : (row: T) =>
          column.accessorKey ? String(row[column.accessorKey] ?? "") : "";
}

function GridVirtualizer({
  enabled,
  rowHeight,
  headingHeight,
  children,
}: {
  enabled: boolean;
  rowHeight: number;
  headingHeight: number;
  children: ReactNode;
}) {
  if (!enabled) return children;
  return (
    <Virtualizer
      layout={TableLayout}
      layoutOptions={{ rowHeight, headingHeight }}
    >
      {children}
    </Virtualizer>
  );
}

function compareValues(a: unknown, b: unknown) {
  if (a === b) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function asNumber(value: ColumnSize | undefined, fallback: number) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\d+(\.\d+)?$/.test(value))
    return Number(value);
  return fallback;
}

/** 用 HeroUI 默认外观渲染数据表格，按配置支持窄容器记录布局、查询和分页。 */
export function DataGrid<T extends object>({
  label,
  ariaLabel,
  "aria-label": ariaLabelProp,
  columns,
  rows,
  data,
  getRowId,
  total,
  page = 1,
  pageSize = 15,
  sort,
  sortDescriptor,
  defaultSort,
  defaultSortDescriptor,
  onSortChange,
  onQueryChange,
  toolbar,
  toolbarSingleLine = false,
  showColumnVisibility,
  searchable = false,
  searchPlaceholder = "搜索记录…",
  clientPagination = false,
  pending = false,
  refreshing = false,
  error,
  onRefresh,
  emptyTitle = "暂无记录",
  emptyDescription = "产生数据后，将自动显示在这里。",
  renderEmptyState,
  selectable = false,
  selectionMode,
  showSelectionCheckboxes,
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  footer,
  footerClassName = "",
  variant = "primary",
  stickyHeader = false,
  verticalAlign = "middle",
  contentClassName = "",
  scrollContainerClassName = "",
  allowsColumnResize = true,
  onColumnResize,
  onColumnResizeEnd,
  onReorder,
  onRowAction,
  dragAndDropHooks,
  onLoadMore,
  isLoadingMore = false,
  loadMoreContent,
  virtualized = false,
  rowHeight = 64,
  headingHeight = 36,
  getChildren,
  treeColumn,
  expandedKeys,
  defaultExpandedKeys,
  onExpandedChange,
  treeIndent = 20,
  disabledKeys,
  selectionBehavior,
  responsiveRecords = false,
  compactPagination = false,
  className = "",
}: {
  label?: string;
  ariaLabel?: string;
  "aria-label"?: string;
  columns: GridColumn<T>[];
  rows?: T[];
  data?: T[];
  getRowId?: (row: T) => string | number;
  total?: number;
  page?: number;
  pageSize?: number;
  sort?: SortDescriptor;
  sortDescriptor?: SortDescriptor;
  defaultSort?: SortDescriptor;
  defaultSortDescriptor?: SortDescriptor;
  onSortChange?: (descriptor: SortDescriptor) => void;
  onQueryChange?: (value: Record<string, string>) => void;
  toolbar?: ReactNode;
  /** 工具项固定一行，弹层可溢出工具栏显示。 */
  toolbarSingleLine?: boolean;
  showColumnVisibility?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  clientPagination?: boolean;
  pending?: boolean;
  refreshing?: boolean;
  error?: Error | null;
  onRefresh?: () => unknown;
  emptyTitle?: string;
  emptyDescription?: string;
  renderEmptyState?: () => ReactNode;
  selectable?: boolean;
  selectionMode?: SelectionMode;
  selectedKeys?: Selection;
  defaultSelectedKeys?: Selection;
  onSelectionChange?: (selection: Selection) => void;
  footer?: ReactNode;
  footerClassName?: string;
  variant?: "primary" | "secondary";
  stickyHeader?: boolean;
  verticalAlign?: "top" | "middle" | "bottom";
  contentClassName?: string;
  scrollContainerClassName?: string;
  allowsColumnResize?: boolean;
  onColumnResize?: (widths: Map<string | number, ColumnSize>) => void;
  onColumnResizeEnd?: (widths: Map<string | number, ColumnSize>) => void;
  onReorder?: (event: GridReorderEvent<T>) => void;
  onRowAction?: (key: string | number) => void;
  dragAndDropHooks?: ComponentProps<typeof Table.Content>["dragAndDropHooks"];
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
  loadMoreContent?: ReactNode;
  virtualized?: boolean;
  rowHeight?: number;
  headingHeight?: number;
  getChildren?: (row: T) => T[] | undefined;
  treeColumn?: string;
  expandedKeys?: Iterable<GridKey>;
  defaultExpandedKeys?: Iterable<GridKey>;
  onExpandedChange?: (keys: Set<GridKey>) => void;
  treeIndent?: number;
  disabledKeys?: Iterable<GridKey>;
  selectionBehavior?: "toggle" | "replace";
  showSelectionCheckboxes?: boolean;
  /** 窄容器中的只读平面表格展示为带字段名的记录；仍可使用已有行内操作。 */
  responsiveRecords?: boolean;
  /** 分页只显示 HeroUI 页码导航，隐藏重复的前后页按钮。 */
  compactPagination?: boolean;
  className?: string;
}) {
  const sourceRows = rows ?? data ?? [];
  const gridLabel = label ?? ariaLabel ?? ariaLabelProp ?? "数据表格";
  const resolveRowId = (row: T, index = 0): GridKey => {
    if (getRowId) return getRowId(row);
    const candidate = (row as { id?: GridKey }).id;
    return candidate ?? index;
  };
  const [visibility, setVisibility] = useState<VisibilityState>({});
  const [internalSort, setInternalSort] = useState<SortDescriptor | undefined>(
    defaultSortDescriptor ?? defaultSort,
  );
  const [internalSelection, setInternalSelection] = useState<Selection>(
    defaultSelectedKeys ?? new Set(),
  );
  const [resizedWidths, setResizedWidths] = useState<
    Map<string | number, ColumnSize>
  >(() => new Map());
  const [searchText, setSearchText] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [localPage, setLocalPage] = useState(1);
  const [localPageSize, setLocalPageSize] = useState(pageSize);
  const [internalExpanded, setInternalExpanded] = useState<ExpandedState>(() =>
    Object.fromEntries(
      Array.from(defaultExpandedKeys ?? [], (key) => [String(key), true]),
    ),
  );
  const [keyboardDrag, setKeyboardDrag] = useState<{
    source: string;
    target: string;
  } | null>(null);
  const [dragTargetId, setDragTargetId] = useState<string | null>(null);
  const [reorderAnnouncement, setReorderAnnouncement] = useState("");
  const activeSort = sortDescriptor ?? sort ?? internalSort;
  const activeSelection = selectedKeys ?? internalSelection;
  const mode: SelectionMode =
    selectionMode ??
    (selectable || showSelectionCheckboxes ? "multiple" : "none");
  const showSelection = showSelectionCheckboxes ?? selectable;
  const canReorder = !!onReorder && !dragAndDropHooks;
  const activeExpanded: ExpandedState =
    expandedKeys !== undefined
      ? Object.fromEntries(
          Array.from(expandedKeys, (key) => [String(key), true]),
        )
      : internalExpanded;
  const firstTreeColumn =
    treeColumn ??
    columns.find((column) => column.rowHeader || column.isRowHeader)?.id ??
    columns[0]?.id;

  const defs = useMemo<ColumnDef<T>[]>(
    () =>
      columns.map((column) => ({
        id: column.id,
        header: columnLabel(column),
        accessorKey: column.accessorKey,
        cell: (ctx) => columnRenderer(column)(ctx.row.original),
        enableHiding:
          column.hideable !== false && !column.rowHeader && !column.isRowHeader,
        enableSorting: !!(column.sortable ?? column.allowsSorting),
      })),
    [columns],
  );

  const displayRows = useMemo(() => {
    let result = sourceRows;
    if (!onQueryChange && searchable && searchText.trim()) {
      const needle = searchText.trim().toLocaleLowerCase();
      result = result.filter((row) => {
        const searchableText = columns
          .map((column) => {
            if (column.searchValue) return column.searchValue(row);
            if (column.accessorKey)
              return String(row[column.accessorKey] ?? "");
            return String((row as Record<string, unknown>)[column.id] ?? "");
          })
          .join(" ")
          .toLocaleLowerCase();
        return searchableText.includes(needle);
      });
    }
    if (!onQueryChange) {
      result = result.filter((row) =>
        columns.every((column) => {
          const selected = filters[column.id];
          if (!selected || !column.filterValue) return true;
          return column.filterValue(row) === selected;
        }),
      );
    }
    if (onQueryChange || !activeSort?.column) return result;
    const column = columns.find(
      (item) => item.id === String(activeSort.column),
    );
    if (!column) return result;
    const getValue = (row: T) => {
      if (column.sortValue) return column.sortValue(row);
      if (column.accessorKey) return row[column.accessorKey];
      return resolveRowId(row);
    };
    return [...result].sort((a, b) => {
      if (column.sortFn)
        return activeSort.direction === "descending"
          ? -column.sortFn(a, b)
          : column.sortFn(a, b);
      const result = compareValues(getValue(a), getValue(b));
      return activeSort.direction === "descending" ? -result : result;
    });
  }, [
    activeSort,
    columns,
    filters,
    onQueryChange,
    resolveRowId,
    searchable,
    searchText,
    sourceRows,
  ]);

  const localPagination = clientPagination && !onQueryChange;
  const activePage = onQueryChange ? page : localPage;
  const activePageSize = onQueryChange ? pageSize : localPageSize;
  const resultCount = onQueryChange
    ? (total ?? sourceRows.length)
    : displayRows.length;
  const pages = Math.max(1, Math.ceil(resultCount / activePageSize));
  const pageRows = localPagination
    ? displayRows.slice(
        (activePage - 1) * activePageSize,
        activePage * activePageSize,
      )
    : displayRows;
  const pageNumbers = Array.from(
    new Set([1, activePage - 1, activePage, activePage + 1, pages]),
  )
    .filter((value) => value >= 1 && value <= pages)
    .sort((a, b) => a - b);

  const table = useReactTable({
    data: pageRows,
    columns: defs,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getSubRows: getChildren,
    getRowId: (row, index) => String(resolveRowId(row, index)),
    manualSorting: true,
    manualPagination: true,
    rowCount: resultCount,
    state: {
      columnVisibility: visibility,
      pagination: { pageIndex: activePage - 1, pageSize: activePageSize },
      sorting: activeSort
        ? [
            {
              id: String(activeSort.column),
              desc: activeSort.direction === "descending",
            },
          ]
        : [],
      expanded: activeExpanded,
    },
    onColumnVisibilityChange: setVisibility,
    onExpandedChange: (updater) => {
      const current = activeExpanded;
      const next = typeof updater === "function" ? updater(current) : updater;
      const keys = new Set<GridKey>();
      if (next === true) {
        const addChildren = (items: T[]) => {
          for (const item of items) {
            keys.add(resolveRowId(item));
            const children = getChildren?.(item);
            if (children?.length) addChildren(children);
          }
        };
        addChildren(pageRows);
      } else {
        Object.entries(next).forEach(([key, expanded]) => {
          if (expanded) keys.add(key);
        });
      }
      if (expandedKeys === undefined) setInternalExpanded(next);
      onExpandedChange?.(keys);
    },
  });

  const visible = table.getVisibleLeafColumns();
  const sortableColumns = columns.filter(
    (column) => column.sortable ?? column.allowsSorting,
  );
  const hideable = table
    .getAllLeafColumns()
    .filter((column) => column.getCanHide());
  const showColumnMenu =
    showColumnVisibility ??
    Boolean(
      toolbar ||
      searchable ||
      columns.some((column) => column.filterOptions?.length) ||
      onRefresh,
    );
  const selectedCount =
    activeSelection === "all"
      ? pageRows.length
      : pageRows.filter((row, index) => {
          const key = resolveRowId(row, index);
          return activeSelection.has(key) || activeSelection.has(String(key));
        }).length;
  const totalSelectedCount =
    activeSelection === "all" ? resultCount : activeSelection.size;
  const allPageSelected =
    pageRows.length > 0 && selectedCount === pageRows.length;
  const somePageSelected = selectedCount > 0 && !allPageSelected;
  const tableRows = table.getRowModel().rows;
  // 选择、树形、拖拽和无限滚动仍使用原表格，避免丢失这些表格专有交互。
  const showRecords =
    responsiveRecords &&
    mode === "none" &&
    !showSelection &&
    !getChildren &&
    !onReorder &&
    !onRowAction &&
    !dragAndDropHooks &&
    !onLoadMore &&
    !virtualized;
  /** 共享表格和窄屏记录的空状态，保持自定义状态与文案一致。 */
  const emptyState =
    renderEmptyState ??
    (() => (
      <div className="grid justify-items-center gap-2 p-4 text-center">
        <SearchX size={28} />
        <strong>{emptyTitle}</strong>
        <p>{emptyDescription}</p>
      </div>
    ));
  const loadMoreRow = { __gridLoadMore: true as const, id: "__grid-load-more" };
  const bodyItems = onLoadMore ? [...tableRows, loadMoreRow] : tableRows;

  function updateSelection(next: Selection) {
    if (selectedKeys === undefined) setInternalSelection(next);
    onSelectionChange?.(next);
  }

  function query(value: Record<string, string>) {
    if (onQueryChange) {
      onQueryChange(value);
      return;
    }
    if (value.page) setLocalPage(Number(value.page) || 1);
    if (value.size) setLocalPageSize(Number(value.size) || pageSize);
    if (Object.keys(value).some((key) => key !== "page" && key !== "size")) {
      setLocalPage(1);
    }
  }

  function handleSortChange(descriptor: SortDescriptor) {
    if (sort === undefined && sortDescriptor === undefined)
      setInternalSort(descriptor);
    if (!onQueryChange) setLocalPage(1);
    onSortChange?.(descriptor);
    if (onQueryChange) {
      query({
        sort: String(descriptor.column),
        direction: descriptor.direction === "ascending" ? "asc" : "desc",
        page: "1",
      });
    }
  }

  /** 计算列宽、对齐和固定列偏移，其余外观由 HeroUI 提供。 */
  function columnStyle(column: GridColumn<T>, offset = 0): CSSProperties {
    const size =
      resizedWidths.get(column.id) ?? column.width ?? column.defaultWidth;
    const style: CSSProperties = {
      width:
        typeof size === "number"
          ? `${size}px`
          : size && /^\d+(\.\d+)?$/.test(size)
            ? `${size}px`
            : size?.endsWith("fr")
              ? undefined
              : size,
      minWidth: column.minWidth,
      maxWidth: column.maxWidth,
      textAlign: column.align,
    };
    if (column.pinned) {
      style.position = "sticky";
      style.zIndex = 2;
      if (column.pinned === "start") style.insetInlineStart = offset;
      if (column.pinned === "end") style.insetInlineEnd = offset;
    }
    return style;
  }

  function pinnedOffset(column: GridColumn<T>) {
    const pinned = visible
      .map((item) => columns.find((entry) => entry.id === item.id)!)
      .filter((entry) => entry.pinned === column.pinned);
    const selectionOffset = showSelection && column.pinned === "start" ? 40 : 0;
    return pinned
      .slice(0, pinned.indexOf(column))
      .reduce(
        (sum, entry) =>
          sum +
          asNumber(
            resizedWidths.get(entry.id) ?? entry.width ?? entry.minWidth,
            140,
          ),
        selectionOffset,
      );
  }

  function handleColumnResize(widths: Map<string | number, ColumnSize>) {
    if (!onColumnResize) setResizedWidths(new Map(widths));
    onColumnResize?.(widths);
  }

  function handleColumnResizeEnd(widths: Map<string | number, ColumnSize>) {
    if (!onColumnResize) setResizedWidths(new Map(widths));
    onColumnResizeEnd?.(widths);
  }

  function reorderRow(
    source: string,
    target: string,
    dropPosition?: "before" | "after",
  ) {
    if (!canReorder || source === target) return;
    const sourceIndex = sourceRows.findIndex(
      (row, index) => String(resolveRowId(row, index)) === source,
    );
    const targetIndex = sourceRows.findIndex(
      (row, index) => String(resolveRowId(row, index)) === target,
    );
    if (sourceIndex < 0 || targetIndex < 0) return;
    const position =
      dropPosition ?? (sourceIndex < targetIndex ? "after" : "before");
    const reorderedData = [...sourceRows];
    const [moved] = reorderedData.splice(sourceIndex, 1);
    const adjustedTargetIndex = reorderedData.findIndex(
      (row, index) => String(resolveRowId(row, index)) === target,
    );
    reorderedData.splice(
      adjustedTargetIndex + (position === "after" ? 1 : 0),
      0,
      moved,
    );
    onReorder({
      keys: new Set([resolveRowId(moved, sourceIndex)]),
      target: {
        key: resolveRowId(sourceRows[targetIndex], targetIndex),
        dropPosition: position,
      },
      reorderedData,
    });
    setReorderAnnouncement(
      `已将第 ${sourceIndex + 1} 行移动到第 ${reorderedData.indexOf(moved) + 1} 行`,
    );
  }

  return (
    <div
      className={cn(
        "grid min-w-0 gap-3",
        { "@container": showRecords },
        className,
      )}
    >
      {(toolbar ||
        searchable ||
        columns.some((column) => column.filterOptions?.length) ||
        sortableColumns.length > 0 ||
        (showColumnMenu && hideable.length > 0) ||
        onRefresh) && (
        <div
          role="group"
          aria-label={`${gridLabel}工具`}
          className={toolbarSingleLine
            ? "flex min-w-0 items-center justify-between gap-2 overflow-visible"
            : "flex flex-wrap items-start justify-between gap-2"}
        >
          <div className={toolbarSingleLine
            ? "flex min-w-max flex-none items-center gap-2"
            : "flex min-w-0 flex-[1_1_16rem] flex-wrap items-center gap-2"}>
            {searchable && (
              <form
                className="min-w-0 flex-[0_1_16rem]"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (onQueryChange) query({ q: searchText, page: "1" });
                  else setLocalPage(1);
                }}
              >
                <TextField
                  aria-label={`${gridLabel}搜索`}
                  value={searchText}
                  onChange={(value) => {
                    setSearchText(value);
                    if (!onQueryChange) setLocalPage(1);
                  }}
                >
                  <InputGroup>
                    <InputGroup.Input placeholder={searchPlaceholder} />
                    <InputGroup.Suffix>
                      <Button
                        type="submit"
                        variant="ghost"
                        size="sm"
                        isIconOnly
                        aria-label="搜索"
                      >
                        <Search size={15} />
                      </Button>
                    </InputGroup.Suffix>
                  </InputGroup>
                </TextField>
              </form>
            )}
            {columns
              .filter(
                (column) => column.filterOptions?.length && column.filterValue,
              )
              .map((column) => (
                <SelectField
                  key={column.id}
                  prefix={<ListFilter size={14} />}
                  label={`筛选${columnLabel(column)}`}
                  value={filters[column.id] ?? "all"}
                  options={[
                    ["all", `全部${columnLabel(column)}`],
                    ...(column.filterOptions ?? []).map(
                      (option) => [option.id, option.label] as [string, string],
                    ),
                  ]}
                  onChange={(value) => {
                    setFilters((current) => ({
                      ...current,
                      [column.id]: value === "all" ? "" : value,
                    }));
                    if (onQueryChange)
                      query({
                        [column.filterQueryKey ?? column.id]: value,
                        page: "1",
                      });
                    else setLocalPage(1);
                  }}
                />
              ))}
            {toolbar}
          </div>
          <div className={toolbarSingleLine
            ? "ms-auto flex flex-none items-center gap-2"
            : "ms-auto flex flex-wrap items-center gap-2"}>
            {/* 排序与列设置即时生效，窄屏记录视图在工具栏切换方向。 */}
            {sortableColumns.length > 0 && (
              <GridSortControl
                columns={sortableColumns.map((column) => ({
                  id: column.id,
                  label: columnLabel(column),
                }))}
                value={activeSort}
                onChange={handleSortChange}
                responsiveRecords={showRecords}
              />
            )}
            {showColumnMenu && hideable.length > 0 && (
              <GridColumnControl
                columns={hideable.map((column) => ({
                  id: column.id,
                  label: String(column.columnDef.header),
                }))}
                visibility={visibility}
                onChange={setVisibility}
              />
            )}
            {onRefresh && (
              <Button
                variant="secondary"
                size="sm"
                isIconOnly
                aria-label="刷新列表"
                isPending={refreshing}
                onPress={() => void onRefresh()}
              >
                <RefreshCw size={15} />
              </Button>
            )}
          </div>
        </div>
      )}
      <Table variant={variant}>
        {reorderAnnouncement && (
          <span className="sr-only" role="status" aria-live="polite">
            {reorderAnnouncement}
          </span>
        )}
        {error ? (
          <Alert status="danger" role="alert">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{error.message}</Alert.Description>
              {onRefresh && (
                <Button variant="outline" onPress={() => void onRefresh()}>
                  重新加载
                </Button>
              )}
            </Alert.Content>
          </Alert>
        ) : pending ? (
          <div
            className="grid gap-2 p-3"
            role="status"
            aria-label="正在加载列表"
          >
            {[0, 1, 2, 3, 4].map((index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </div>
        ) : (
          <>
            {/* 以表格实际可用宽度切换视图，侧栏和弹窗同样适用。 */}
            {showRecords && (
              <div className="@[700px]:hidden">
                {tableRows.length ? (
                  <ul aria-label={gridLabel} role="list" className="grid gap-2">
                    {tableRows.map((row) => (
                      <li key={row.id} className="min-w-0">
                        <Card>
                          <Card.Content>
                            <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm">
                              {row.getVisibleCells().map((cell) => {
                                const column = columns.find(
                                  ({ id }) => id === cell.column.id,
                                )!;
                                const primary =
                                  column.rowHeader || column.isRowHeader;
                                const actions = column.id === "actions";
                                return (
                                  <div
                                    key={cell.id}
                                    className={cn("min-w-0 wrap-anywhere", {
                                      "col-span-full": primary || actions,
                                    })}
                                  >
                                    <dt
                                      className={cn("text-xs text-muted", {
                                        "sr-only": actions,
                                      })}
                                    >
                                      {columnLabel(column)}
                                    </dt>
                                    <dd>
                                      {flexRender(
                                        cell.column.columnDef.cell,
                                        cell.getContext(),
                                      )}
                                    </dd>
                                  </div>
                                );
                              })}
                            </dl>
                          </Card.Content>
                        </Card>
                      </li>
                    ))}
                  </ul>
                ) : (
                  emptyState()
                )}
              </div>
            )}
            <GridVirtualizer
              enabled={virtualized}
              rowHeight={rowHeight}
              headingHeight={headingHeight}
            >
              <Table.ScrollContainer
                className={cn(
                  { "hidden @[700px]:block": showRecords },
                  scrollContainerClassName,
                )}
              >
                <Table.ResizableContainer
                  // 虚拟化和固定表头共用 HeroUI 的内部滚动容器。
                  className={virtualized ? "max-h-[400px]" : undefined}
                  onResize={handleColumnResize}
                  onResizeEnd={handleColumnResizeEnd}
                >
                  <Table.Content
                    aria-label={gridLabel}
                    className={cn(
                      { "overflow-visible": stickyHeader },
                      contentClassName,
                    )}
                    sortDescriptor={activeSort}
                    onSortChange={handleSortChange}
                    selectionMode={mode}
                    selectionBehavior={selectionBehavior}
                    selectedKeys={activeSelection}
                    onSelectionChange={updateSelection}
                    onRowAction={onRowAction}
                    dragAndDropHooks={dragAndDropHooks}
                    disabledKeys={disabledKeys}
                  >
                    <Table.Header
                      className={
                        stickyHeader ? "sticky top-0 z-[3]" : undefined
                      }
                    >
                      {showSelection && (
                        <Table.Column id="selection" width={40} minWidth={40}>
                          <Checkbox
                            aria-label="选择本页全部记录"
                            slot="selection"
                            isSelected={allPageSelected}
                            isIndeterminate={somePageSelected}
                          >
                            <Checkbox.Content>
                              <Checkbox.Control>
                                <Checkbox.Indicator />
                              </Checkbox.Control>
                            </Checkbox.Content>
                          </Checkbox>
                        </Table.Column>
                      )}
                      {visible.map((column, index) => {
                        const definition = columns.find(
                          (item) => item.id === column.id,
                        )!;
                        const pinned = definition.pinned;
                        return (
                          <Table.Column
                            key={definition.id}
                            id={definition.id}
                            isRowHeader={
                              definition.rowHeader ||
                              definition.isRowHeader ||
                              index === 0
                            }
                            allowsSorting={
                              !!(
                                definition.sortable ?? definition.allowsSorting
                              )
                            }
                            minWidth={definition.minWidth ?? 140}
                            maxWidth={definition.maxWidth}
                            width={
                              resizedWidths.get(definition.id) ??
                              definition.width ??
                              (pinned
                                ? (definition.minWidth ?? 140)
                                : undefined)
                            }
                            defaultWidth={
                              definition.defaultWidth ??
                              (definition.width || pinned ? undefined : "1fr")
                            }
                            className={cn(
                              { "bg-surface-secondary": pinned },
                              definition.headerClassName,
                            )}
                            style={columnStyle(
                              definition,
                              pinned ? pinnedOffset(definition) : 0,
                            )}
                          >
                            {({ sortDirection }) => (
                              <>
                                <Table.SortableColumnHeader
                                  sortDirection={sortDirection}
                                >
                                  {typeof definition.header === "function"
                                    ? definition.header({ sortDirection })
                                    : (definition.header ??
                                      columnLabel(definition))}
                                </Table.SortableColumnHeader>
                                {allowsColumnResize &&
                                  definition.allowsResizing !== false && (
                                    <Table.ColumnResizer
                                      aria-label={`调整${columnLabel(definition)}列宽`}
                                    />
                                  )}
                              </>
                            )}
                          </Table.Column>
                        );
                      })}
                      {canReorder && (
                        <Table.Column
                          id="reorder"
                          width={32}
                          minWidth={32}
                          aria-label="排序"
                        />
                      )}
                    </Table.Header>
                    <Table.Body
                      items={bodyItems}
                      dependencies={[
                        visibility,
                        mode,
                        columns,
                        activeSelection,
                        activeSort,
                        activeExpanded,
                        keyboardDrag,
                        dragTargetId,
                        verticalAlign,
                        bodyItems,
                        isLoadingMore,
                      ]}
                      renderEmptyState={emptyState}
                    >
                      {(item) => {
                        if ("__gridLoadMore" in item) {
                          return (
                            <Table.LoadMore
                              isLoading={isLoadingMore}
                              onLoadMore={onLoadMore}
                            >
                              <Table.LoadMoreContent>
                                {loadMoreContent ??
                                  (isLoadingMore ? (
                                    <Skeleton className="mx-auto h-5 w-30" />
                                  ) : null)}
                              </Table.LoadMoreContent>
                            </Table.LoadMore>
                          );
                        }
                        const row = item;
                        const rowKey = resolveRowId(row.original, row.index);
                        // 自管拖拽没有 React Aria 的拖放状态，单独提供当前行反馈。
                        const isDropTarget =
                          keyboardDrag?.target === String(rowKey) ||
                          dragTargetId === String(rowKey);
                        return (
                          <Table.Row
                            key={row.id}
                            id={rowKey}
                            textValue={String(rowKey)}
                            className={cn({
                              "[&>[data-slot=table-cell]]:bg-accent-soft":
                                isDropTarget,
                              "opacity-50":
                                keyboardDrag?.source === String(rowKey),
                            })}
                          >
                            {showSelection && (
                              <Table.Cell>
                                <Checkbox
                                  aria-label={`选择记录 ${row.id}`}
                                  slot="selection"
                                >
                                  <Checkbox.Content>
                                    <Checkbox.Control>
                                      <Checkbox.Indicator />
                                    </Checkbox.Control>
                                  </Checkbox.Content>
                                </Checkbox>
                              </Table.Cell>
                            )}
                            {row.getVisibleCells().map((cell) => {
                              const definition = columns.find(
                                (item) => item.id === cell.column.id,
                              )!;
                              const pinned = definition.pinned;
                              const hasChildren = !!getChildren?.(row.original)
                                ?.length;
                              const isExpanded = row.getIsExpanded();
                              return (
                                <Table.Cell
                                  key={cell.id}
                                  className={cn(
                                    {
                                      "align-top": verticalAlign === "top",
                                      "align-bottom":
                                        verticalAlign === "bottom",
                                    },
                                    definition.cellClassName,
                                  )}
                                  style={columnStyle(
                                    definition,
                                    pinned ? pinnedOffset(definition) : 0,
                                  )}
                                >
                                  <div
                                    onDragOver={
                                      canReorder
                                        ? (event) => {
                                            event.preventDefault();
                                            setDragTargetId(String(rowKey));
                                          }
                                        : undefined
                                    }
                                    onDragLeave={
                                      canReorder
                                        ? () => setDragTargetId(null)
                                        : undefined
                                    }
                                    onDrop={
                                      canReorder
                                        ? (event) => {
                                            event.preventDefault();
                                            setDragTargetId(null);
                                            const bounds =
                                              event.currentTarget.getBoundingClientRect();
                                            const position =
                                              event.clientY <
                                              bounds.top + bounds.height / 2
                                                ? "before"
                                                : "after";
                                            reorderRow(
                                              event.dataTransfer?.getData(
                                                "text/plain",
                                              ) || "",
                                              String(rowKey),
                                              position,
                                            );
                                          }
                                        : undefined
                                    }
                                  >
                                    {definition.id === firstTreeColumn &&
                                    getChildren ? (
                                      <div
                                        className="flex min-w-0 items-center gap-1"
                                        style={{
                                          paddingInlineStart:
                                            row.depth * treeIndent,
                                        }}
                                      >
                                        {hasChildren ? (
                                          <Button
                                            isIconOnly
                                            size="sm"
                                            variant="ghost"
                                            aria-label={
                                              isExpanded
                                                ? "收起子项"
                                                : "展开子项"
                                            }
                                            aria-expanded={isExpanded}
                                            className="shrink-0"
                                            onPress={() => row.toggleExpanded()}
                                          >
                                            <ChevronRight
                                              size={14}
                                              className={
                                                isExpanded
                                                  ? "rotate-90"
                                                  : undefined
                                              }
                                            />
                                          </Button>
                                        ) : (
                                          <span
                                            className="w-8 shrink-0"
                                            aria-hidden="true"
                                          />
                                        )}
                                        {flexRender(
                                          cell.column.columnDef.cell,
                                          cell.getContext(),
                                        )}
                                      </div>
                                    ) : (
                                      flexRender(
                                        cell.column.columnDef.cell,
                                        cell.getContext(),
                                      )
                                    )}
                                  </div>
                                </Table.Cell>
                              );
                            })}
                            {canReorder && (
                              <Table.Cell>
                                <span
                                  className="inline-flex cursor-grab active:cursor-grabbing"
                                  draggable
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`拖动调整 ${rowKey} 顺序`}
                                  onDragStart={(event) => (
                                    event.dataTransfer?.setData(
                                      "text/plain",
                                      String(rowKey),
                                    ),
                                    setDragTargetId(null)
                                  )}
                                  onDragOver={(event) => {
                                    event.preventDefault();
                                    setDragTargetId(String(rowKey));
                                  }}
                                  onDragLeave={() => setDragTargetId(null)}
                                  onDrop={(event) => {
                                    event.preventDefault();
                                    setDragTargetId(null);
                                    const bounds =
                                      event.currentTarget.getBoundingClientRect();
                                    const position =
                                      event.clientY <
                                      bounds.top + bounds.height / 2
                                        ? "before"
                                        : "after";
                                    reorderRow(
                                      event.dataTransfer?.getData(
                                        "text/plain",
                                      ) || "",
                                      String(rowKey),
                                      position,
                                    );
                                  }}
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                      event.preventDefault();
                                      if (!keyboardDrag) {
                                        setKeyboardDrag({
                                          source: String(rowKey),
                                          target: String(rowKey),
                                        });
                                        setReorderAnnouncement(
                                          "已抓取当前行，请使用上下箭头移动，再按回车放下",
                                        );
                                      } else if (
                                        keyboardDrag.source === String(rowKey)
                                      ) {
                                        const sourceIndex =
                                          sourceRows.findIndex(
                                            (item, itemIndex) =>
                                              String(
                                                resolveRowId(item, itemIndex),
                                              ) === keyboardDrag.source,
                                          );
                                        const targetIndex =
                                          sourceRows.findIndex(
                                            (item, itemIndex) =>
                                              String(
                                                resolveRowId(item, itemIndex),
                                              ) === keyboardDrag.target,
                                          );
                                        reorderRow(
                                          keyboardDrag.source,
                                          keyboardDrag.target,
                                          sourceIndex < targetIndex
                                            ? "after"
                                            : "before",
                                        );
                                        setKeyboardDrag(null);
                                        setReorderAnnouncement("已放下当前行");
                                      }
                                      return;
                                    }
                                    if (
                                      event.key === "Escape" &&
                                      keyboardDrag
                                    ) {
                                      event.preventDefault();
                                      setKeyboardDrag(null);
                                      setReorderAnnouncement("已取消行移动");
                                      return;
                                    }
                                    if (
                                      keyboardDrag?.source === String(rowKey) &&
                                      (event.key === "ArrowUp" ||
                                        event.key === "ArrowDown")
                                    ) {
                                      const currentTargetIndex =
                                        sourceRows.findIndex(
                                          (item, itemIndex) =>
                                            String(
                                              resolveRowId(item, itemIndex),
                                            ) === keyboardDrag.target,
                                        );
                                      const target =
                                        event.key === "ArrowUp"
                                          ? currentTargetIndex - 1
                                          : currentTargetIndex + 1;
                                      if (
                                        target >= 0 &&
                                        target < sourceRows.length
                                      ) {
                                        event.preventDefault();
                                        const targetKey = String(
                                          resolveRowId(
                                            sourceRows[target],
                                            target,
                                          ),
                                        );
                                        setKeyboardDrag({
                                          source: String(rowKey),
                                          target: targetKey,
                                        });
                                        setReorderAnnouncement(
                                          `目标位置：第 ${target + 1} 行`,
                                        );
                                      }
                                      return;
                                    }
                                  }}
                                  aria-pressed={
                                    keyboardDrag?.source === String(rowKey)
                                  }
                                >
                                  <GripVertical size={15} />
                                </span>
                              </Table.Cell>
                            )}
                          </Table.Row>
                        );
                      }}
                    </Table.Body>
                  </Table.Content>
                </Table.ResizableContainer>
              </Table.ScrollContainer>
            </GridVirtualizer>
            {(onQueryChange || localPagination || mode !== "none") && (
              <Table.Footer
                className={cn(
                  "flex-wrap justify-between gap-2",
                  footerClassName,
                )}
              >
                {(onQueryChange || localPagination) && (
                  <Pagination
                    size="sm"
                    aria-label={`${gridLabel}分页`}
                    className="w-auto"
                  >
                    <Pagination.Content>
                      <Pagination.Item>
                        <Pagination.Previous
                          aria-label="上一页"
                          isDisabled={activePage <= 1}
                          onPress={() =>
                            query({ page: String(activePage - 1) })
                          }
                        >
                          <Pagination.PreviousIcon />
                        </Pagination.Previous>
                      </Pagination.Item>
                      {pageNumbers.map((number, index) => (
                        <Pagination.Item key={number}>
                          {index > 0 && number - pageNumbers[index - 1] > 1 && (
                            <Pagination.Ellipsis />
                          )}
                          <Pagination.Link
                            aria-label={`第 ${number} 页`}
                            isActive={number === activePage}
                            onPress={() => query({ page: String(number) })}
                          >
                            {number}
                          </Pagination.Link>
                        </Pagination.Item>
                      ))}
                      <Pagination.Item>
                        <Pagination.Next
                          aria-label="下一页"
                          isDisabled={activePage >= pages}
                          onPress={() =>
                            query({ page: String(activePage + 1) })
                          }
                        >
                          <Pagination.NextIcon />
                        </Pagination.Next>
                      </Pagination.Item>
                    </Pagination.Content>
                  </Pagination>
                )}
                <div className="ms-auto flex flex-wrap items-center gap-2">
                  {(onQueryChange || localPagination) && (
                    <div className="flex items-center gap-2">
                      <span>每页条数</span>
                      <SelectField
                        label="每页条数"
                        value={String(activePageSize)}
                        options={[15, 30, 50].map((size) => [
                          String(size),
                          `${size} 条 / 页`,
                        ])}
                        onChange={(size) => query({ size, page: "1" })}
                      />
                    </div>
                  )}
                  <span
                    className="inline-flex items-center gap-2 whitespace-nowrap"
                    role="status"
                  >
                    {mode === "none"
                      ? `共 ${resultCount} 条`
                      : `已选择 ${totalSelectedCount} / ${resultCount} 条`}
                    {mode !== "none" && totalSelectedCount > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        isIconOnly
                        aria-label="清除选择"
                        onPress={() => updateSelection(new Set())}
                      >
                        <X size={14} />
                      </Button>
                    )}
                  </span>
                  {!compactPagination && (onQueryChange || localPagination) && (
                    <div className="hidden items-center gap-2 md:flex">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="前一页"
                        isDisabled={activePage <= 1}
                        onPress={() => query({ page: String(activePage - 1) })}
                      >
                        上一页
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="后一页"
                        isDisabled={activePage >= pages}
                        onPress={() => query({ page: String(activePage + 1) })}
                      >
                        下一页
                      </Button>
                    </div>
                  )}
                </div>
              </Table.Footer>
            )}
            {footer}
          </>
        )}
      </Table>
    </div>
  );
}
