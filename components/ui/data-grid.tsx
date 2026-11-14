"use client";
import { useMemo, useState, type ReactNode } from "react";
import {
  Button,
  Checkbox,
  Pagination,
  Popover,
  Skeleton,
  Table,
  type Selection,
  type SortDescriptor,
} from "@heroui/react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  Columns3,
  ListFilter,
  RefreshCw,
  Rows3,
  SearchX,
  X,
} from "lucide-react";
import { SelectField } from "./select-field";

export type GridColumn<T> = {
  id: string;
  title: string;
  render: (row: T) => ReactNode;
  sortable?: boolean;
  rowHeader?: boolean;
  hideable?: boolean;
  minWidth?: number;
};
export function DataGrid<T extends { id: string | number }>({
  label,
  columns,
  rows,
  total,
  page = 1,
  pageSize = 15,
  sort,
  onQueryChange,
  toolbar,
  pending = false,
  refreshing = false,
  error,
  onRefresh,
  emptyTitle = "暂无记录",
  emptyDescription = "产生数据后，将自动显示在这里。",
  selectable = false,
  footer,
  className = "",
}: {
  label: string;
  columns: GridColumn<T>[];
  rows: T[];
  total?: number;
  page?: number;
  pageSize?: number;
  sort?: SortDescriptor;
  onQueryChange?: (value: Record<string, string>) => void;
  toolbar?: ReactNode;
  pending?: boolean;
  refreshing?: boolean;
  error?: Error | null;
  onRefresh?: () => unknown;
  emptyTitle?: string;
  emptyDescription?: string;
  selectable?: boolean;
  footer?: ReactNode;
  className?: string;
}) {
  const [visibility, setVisibility] = useState<VisibilityState>({});
  const [compact, setCompact] = useState(false),
    [selection, setSelection] = useState<Selection>(new Set());
  const defs = useMemo<ColumnDef<T>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        header: c.title,
        cell: (ctx) => c.render(ctx.row.original),
        enableHiding: c.hideable !== false && !c.rowHeader,
        enableSorting: !!c.sortable,
      })),
    [columns],
  );
  const table = useReactTable({
    data: rows,
    columns: defs,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (r) => String(r.id),
    manualSorting: true,
    manualPagination: true,
    rowCount: total ?? rows.length,
    state: {
      columnVisibility: visibility,
      pagination: { pageIndex: page - 1, pageSize },
      sorting: sort
        ? [{ id: String(sort.column), desc: sort.direction === "descending" }]
        : [],
    },
    onColumnVisibilityChange: setVisibility,
  });
  const visible = table.getVisibleLeafColumns(),
    count =
      selection === "all"
        ? rows.length
        : rows.filter((r) => selection.has(String(r.id))).length;
  const pages = Math.max(1, Math.ceil((total ?? rows.length) / pageSize));
  const pageNumbers = Array.from(new Set([1, page - 1, page, page + 1, pages]))
    .filter((p) => p >= 1 && p <= pages)
    .sort((a, b) => a - b);
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide());
  return (
    <Table
      variant="secondary"
      className={`adm-grid ${compact ? "is-compact" : ""} ${className}`}
    >
      <div className="adm-grid-toolbar">
        {toolbar}
        <div className="adm-grid-view-tools">
          {hideable.length > 0 && (
            <Popover>
              <Button variant="outline" size="sm" aria-label="显示列">
                <Columns3 size={15} />
                显示列
              </Button>
              <Popover.Content
                className="adm-grid-columns adm-popover"
                placement="bottom end"
              >
                <Popover.Dialog>
                  <Popover.Heading>显示列</Popover.Heading>
                  {hideable.map((c) => (
                    <Checkbox
                      key={c.id}
                      isSelected={c.getIsVisible()}
                      onChange={(v) => c.toggleVisibility(v)}
                    >
                      <Checkbox.Content>
                        <Checkbox.Control>
                          <Checkbox.Indicator />
                        </Checkbox.Control>
                        <span>{String(c.columnDef.header)}</span>
                      </Checkbox.Content>
                    </Checkbox>
                  ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => setVisibility({})}
                  >
                    恢复全部列
                  </Button>
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
          )}
          <Button
            variant="outline"
            size="sm"
            aria-label={compact ? "切换为舒适密度" : "切换为紧凑密度"}
            onPress={() => setCompact(!compact)}
          >
            <Rows3 size={15} />
            <span>{compact ? "紧凑" : "舒适"}</span>
          </Button>
          {onRefresh && (
            <Button
              variant="outline"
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
      {selectable && count > 0 && (
        <div className="adm-grid-selection" role="status">
          <ListFilter size={15} />
          本页已选择 {count} 条
          <Button
            size="sm"
            variant="ghost"
            onPress={() => setSelection(new Set())}
          >
            <X size={14} />
            清除选择
          </Button>
        </div>
      )}
      {error ? (
        <div className="adm-state adm-error" role="alert">
          <strong>{error.message}</strong>
          {onRefresh && (
            <Button variant="outline" onPress={() => void onRefresh()}>
              重新加载
            </Button>
          )}
        </div>
      ) : pending ? (
        <div
          className="adm-grid-loading"
          role="status"
          aria-label="正在加载列表"
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="adm-grid-skeleton" />
          ))}
        </div>
      ) : (
        <>
          <Table.ScrollContainer className="adm-grid-scroll">
            <Table.ResizableContainer>
              <Table.Content
                aria-label={label}
                className="adm-grid-table"
                sortDescriptor={sort}
                onSortChange={
                  onQueryChange
                    ? (d) => {
                        setSelection(new Set());
                        onQueryChange({
                          sort: String(d.column),
                          direction:
                            d.direction === "ascending" ? "asc" : "desc",
                          page: "1",
                        });
                      }
                    : undefined
                }
                selectionMode={selectable ? "multiple" : "none"}
                selectedKeys={selection}
                onSelectionChange={setSelection}
              >
                <Table.Header>
                  {selectable && (
                    <Table.Column id="selection" width={48} minWidth={48}>
                      <Checkbox aria-label="选择本页全部记录" slot="selection">
                        <Checkbox.Content>
                          <Checkbox.Control>
                            <Checkbox.Indicator />
                          </Checkbox.Control>
                        </Checkbox.Content>
                      </Checkbox>
                    </Table.Column>
                  )}
                  {visible.map((c, index) => {
                    const def = columns.find((v) => v.id === c.id)!;
                    return (
                      <Table.Column
                        key={c.id}
                        id={c.id}
                        isRowHeader={def.rowHeader || index === 0}
                        allowsSorting={!!onQueryChange && def.sortable}
                        minWidth={def.minWidth || 140}
                        defaultWidth="1fr"
                      >
                        {({ sortDirection }) => (
                          <>
                            <Table.SortableColumnHeader
                              sortDirection={sortDirection}
                            >
                              {def.title}
                            </Table.SortableColumnHeader>
                            <Table.ColumnResizer
                              aria-label={`调整${def.title}列宽`}
                            />
                          </>
                        )}
                      </Table.Column>
                    );
                  })}
                </Table.Header>
                <Table.Body
                  items={table.getRowModel().rows}
                  dependencies={[visibility, selectable, columns]}
                  renderEmptyState={() => (
                    <div className="adm-empty">
                      <SearchX size={28} />
                      <strong>{emptyTitle}</strong>
                      <p>{emptyDescription}</p>
                    </div>
                  )}
                >
                  {(row) => (
                    <Table.Row
                      key={row.id}
                      id={row.id}
                      textValue={String(row.original.id)}
                    >
                      {selectable && (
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
                      {row.getVisibleCells().map((cell) => (
                        <Table.Cell key={cell.id}>
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </Table.Cell>
                      ))}
                    </Table.Row>
                  )}
                </Table.Body>
              </Table.Content>
            </Table.ResizableContainer>
          </Table.ScrollContainer>
          {onQueryChange && (
            <Table.Footer className="adm-grid-footer">
              <div className="adm-grid-count">
                <span>
                  共 {total ?? 0} 条 · 第 {page} / {pages} 页
                </span>
                <SelectField
                  label="每页条数"
                  value={String(pageSize)}
                  options={[15, 30, 50].map((n) => [String(n), `${n} 条 / 页`])}
                  onChange={(size) => {
                    setSelection(new Set());
                    onQueryChange({ size, page: "1" });
                  }}
                />
              </div>
              <Pagination size="sm" aria-label={`${label}分页`}>
                <Pagination.Content>
                  <Pagination.Item>
                    <Pagination.Previous
                      aria-label="上一页"
                      isDisabled={page <= 1}
                      onPress={() => {
                        setSelection(new Set());
                        onQueryChange({ page: String(page - 1) });
                      }}
                    >
                      <Pagination.PreviousIcon />
                    </Pagination.Previous>
                  </Pagination.Item>
                  {pageNumbers.map((n, i) => (
                    <Pagination.Item key={n}>
                      {i > 0 && n - pageNumbers[i - 1] > 1 && (
                        <Pagination.Ellipsis />
                      )}
                      <Pagination.Link
                        aria-label={`第 ${n} 页`}
                        isActive={n === page}
                        onPress={() => {
                          setSelection(new Set());
                          onQueryChange({ page: String(n) });
                        }}
                      >
                        {n}
                      </Pagination.Link>
                    </Pagination.Item>
                  ))}
                  <Pagination.Item>
                    <Pagination.Next
                      aria-label="下一页"
                      isDisabled={page >= pages}
                      onPress={() => {
                        setSelection(new Set());
                        onQueryChange({ page: String(page + 1) });
                      }}
                    >
                      <Pagination.NextIcon />
                    </Pagination.Next>
                  </Pagination.Item>
                </Pagination.Content>
              </Pagination>
            </Table.Footer>
          )}
          {footer}
        </>
      )}
    </Table>
  );
}
