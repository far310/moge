"use client";

import {
  Button,
  Checkbox,
  Dropdown,
  Label,
  Popover,
  type SortDescriptor,
} from "@heroui/react";
import type { VisibilityState } from "@tanstack/react-table";
import { ArrowDown, ArrowDownUp, ArrowUp, Columns3 } from "lucide-react";

/** 数据表的列选项，使用稳定标识提交设置并用标题显示。 */
type ColumnOption = { id: string; label: string };

/** 菜单只切换排序列，升降序由表头或窄屏记录视图的方向按钮切换。 */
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
            onAction={(key) => {
              if (key !== value?.column) {
                onChange({
                  column: key,
                  direction: value?.direction ?? "ascending",
                });
              }
            }}
          >
            {columns.map(({ id, label }) => (
              <Dropdown.Item key={id} id={id} textValue={label}>
                <Label>{label}</Label>
                <Dropdown.ItemIndicator />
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

/** 勾选后立即切换可选列，取消按钮关闭面板。 */
export function GridColumnControl({
  columns,
  visibility,
  onChange,
}: {
  columns: ColumnOption[];
  visibility: VisibilityState;
  onChange: (update: (current: VisibilityState) => VisibilityState) => void;
}) {
  const hasHiddenColumns = columns.some(({ id }) => visibility[id] === false);
  return (
    <Popover>
      <Button variant="secondary" size="sm">
        <Columns3 />
        显示列
      </Button>
      <Popover.Content placement="bottom end">
        <Popover.Dialog className="grid w-56 max-w-full gap-2">
          <Popover.Heading>显示列</Popover.Heading>
          <div className="grid max-h-48 gap-1 overflow-y-auto">
            {columns.map(({ id, label }) => (
              <Checkbox
                key={id}
                isSelected={visibility[id] !== false}
                onChange={(shown) =>
                  onChange((current) => ({ ...current, [id]: shown }))
                }
              >
                <Checkbox.Content className="min-h-9 w-full">
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  {label}
                </Checkbox.Content>
              </Checkbox>
            ))}
          </div>
          <div className="flex justify-between gap-2 border-t border-separator pt-3">
            <Button
              size="sm"
              variant="ghost"
              isDisabled={!hasHiddenColumns}
              onPress={() => onChange(() => ({}))}
            >
              恢复全部列
            </Button>
            <Button slot="close" size="sm" variant="primary">
              取消
            </Button>
          </div>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
