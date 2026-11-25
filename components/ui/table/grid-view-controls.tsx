"use client";

import {
  Button,
  Dropdown,
  Label,
  Separator,
  type SortDescriptor,
} from "@heroui/react";
import type { VisibilityState } from "@tanstack/react-table";
import { ArrowDown, ArrowDownUp, ArrowUp, Columns3 } from "lucide-react";

/** 数据表的列选项，使用稳定标识提交设置并用标题显示。 */
type ColumnOption = { id: string; label: string };

/** 排序菜单单选一列并保留方向，表头和窄屏方向按钮负责切换升降序。 */
export function GridSortControl({
  columns,
  value,
  onChange,
  responsiveRecords,
}: {
  columns: ColumnOption[];
  value?: SortDescriptor;
  onChange: (sort: SortDescriptor) => void;
  responsiveRecords: boolean;
}) {
  const activeColumn = columns.find(({ id }) => id === value?.column);
  const ascending = value?.direction === "ascending";
  return (
    <>
      <Dropdown>
        <Button variant="secondary" size="sm" aria-label="排序列表">
          <ArrowDownUp />
          排序
        </Button>
        <Dropdown.Popover placement="bottom end">
          <Dropdown.Menu
            aria-label="排序列"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={activeColumn ? [activeColumn.id] : []}
            onSelectionChange={(keys) => {
              if (keys === "all") return;
              const [column] = keys;
              if (column == null || column === value?.column) return;
              onChange({ column, direction: value?.direction ?? "ascending" });
            }}
          >
            {columns.map(({ id, label }) => (
              <Dropdown.Item key={id} id={id} textValue={label} className="min-h-10">
                <Dropdown.ItemIndicator type="dot" />
                <Label>{label}</Label>
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
      {responsiveRecords && activeColumn && (
        <Button
          className="@[700px]:hidden"
          variant="secondary"
          size="sm"
          isIconOnly
          aria-label={`${activeColumn.label}${ascending ? "升序" : "降序"}，切换排序方向`}
          onPress={() =>
            onChange({
              column: activeColumn.id,
              direction: ascending ? "descending" : "ascending",
            })
          }
        >
          {ascending ? <ArrowUp /> : <ArrowDown />}
        </Button>
      )}
    </>
  );
}

/** 以勾选菜单即时切换多列，保留当前菜单之外的列设置。 */
export function GridColumnControl({
  columns,
  visibility,
  onChange,
}: {
  columns: ColumnOption[];
  visibility: VisibilityState;
  onChange: (update: (current: VisibilityState) => VisibilityState) => void;
}) {
  const shownKeys = columns.filter(({ id }) => visibility[id] !== false).map(({ id }) => id);
  const hasHiddenColumns = shownKeys.length < columns.length;
  return (
    <Dropdown>
      <Button variant="secondary" size="sm">
        <Columns3 />
        显示列
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu aria-label="显示列">
          <Dropdown.Section
            aria-label="可显示的列"
            selectionMode="multiple"
            selectedKeys={shownKeys}
            shouldCloseOnSelect={false}
            onSelectionChange={(keys) => {
              onChange((current) => ({
                ...current,
                ...Object.fromEntries(columns.map(({ id }) => [id, keys === "all" || keys.has(id)])),
              }));
            }}
          >
            {columns.map(({ id, label }) => (
              <Dropdown.Item key={id} id={id} textValue={label} className="min-h-10">
                <Dropdown.ItemIndicator type="checkmark" />
                <Label>{label}</Label>
              </Dropdown.Item>
            ))}
          </Dropdown.Section>
          {hasHiddenColumns && (
            <>
              <Separator />
              <Dropdown.Item
                textValue="恢复全部列"
                onAction={() => onChange(() => ({}))}
              >
                <Label>恢复全部列</Label>
              </Dropdown.Item>
            </>
          )}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
