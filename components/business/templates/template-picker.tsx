"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@heroui/react";
import { Check, RefreshCw } from "lucide-react";
import { cn } from "cn";
import { LibrarySearch } from "@/components/ui/forms/library-search";
import { usePublishedTemplates } from "@/features/templates/config/published-queries";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { TemplateThumbnail } from "./template-thumbnail";

/** 浏览已发布的平台模板。点击卡片后确认选择，权益状态由当前会话提供。 */
export function TemplatePicker({
  initialId,
  vip,
  pending = false,
  actionLabel = "使用此模板",
  onChoose,
}: {
  initialId?: string;
  vip?: boolean;
  pending?: boolean;
  actionLabel?: string;
  onChoose: (template: ResumeTemplate) => void;
}) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(initialId);
  const [limit, setLimit] = useState(12);
  const catalog = usePublishedTemplates();
  const templates = catalog.data ?? [];
  const query = search.trim().toLowerCase();
  const filtered = templates.filter((item) =>
    [item.name, item.role, item.catalogCategory, item.style].some((value) =>
      value?.toLowerCase().includes(query),
    ),
  );
  // 重开时把已确认的模板放在首屏，浏览时保持其他卡片的目录顺序。
  const initial = filtered.find(({ id }) => initialId === id);
  const ordered = initial ? [initial, ...filtered.filter(({ id }) => id !== initial.id)] : filtered;
  const visible = ordered.slice(0, limit);
  // 搜索或分页隐藏卡片时暂停确认，回到该卡片后恢复选中状态。
  const selected = visible.find(({ id }) => selectedId === id);
  const locked = selected?.premium && !vip;

  return (
    <div className="grid min-w-0 gap-3">
      <LibrarySearch
        label="搜索平台模板"
        placeholder="搜索模板名称、岗位或风格"
        value={search}
        onChange={(value) => {
          setSearch(value);
          setLimit(12);
        }}
      />
      {catalog.isPending ? (
        <p role="status" className="py-8 text-center text-sm text-muted">正在加载平台模板…</p>
      ) : catalog.isError && !catalog.data ? (
        <div className="flex flex-wrap items-center justify-between gap-2 py-3" role="alert">
          <span className="text-sm">模板加载失败。</span>
          <Button variant="outline" size="sm" onPress={() => void catalog.refetch()}>
            <RefreshCw size={15} /> 重试
          </Button>
        </div>
      ) : !filtered.length ? (
        <p role="status" className="py-8 text-center text-sm text-muted">
          {search.trim() ? "没有找到匹配的模板。" : "暂无已发布的平台模板。"}
        </p>
      ) : (
        <div className="max-h-[min(50dvh,440px)] overflow-y-auto overscroll-contain px-1 py-1">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" role="group" aria-label="平台模板">
            {visible.map((item) => (
              <div
                key={item.id}
                className={cn(
                  "relative grid min-w-0 content-start gap-1.5 rounded-lg border border-separator p-2 text-left hover:border-accent",
                  { "border-accent bg-accent/10": item.id === selectedId },
                )}
              >
                {/* 缩略图回退到真实正文时可能含链接，卡片按钮独立覆盖交互区域。 */}
                <div className="overflow-hidden rounded border border-separator bg-white" aria-hidden="true" inert>
                  <TemplateThumbnail template={item} />
                </div>
                <span className="flex items-start justify-between gap-1 text-sm leading-snug">
                  <span className="min-w-0 wrap-anywhere font-medium">{item.name}</span>
                  {item.id === selectedId && <Check size={16} className="shrink-0 text-accent" aria-hidden="true" />}
                </span>
                <span className="wrap-anywhere text-xs text-muted">
                  {[item.style, item.premium && "永久 VIP"].filter(Boolean).join(" · ")}
                </span>
                <Button
                  variant="ghost"
                  className="absolute inset-0 z-10 h-full w-full rounded-lg p-0 hover:bg-transparent data-[hovered=true]:bg-transparent"
                  aria-label={item.premium ? item.name + " · 永久 VIP" : item.name}
                  aria-pressed={item.id === selectedId}
                  isDisabled={pending}
                  onPress={() => setSelectedId(item.id)}
                />
              </div>
            ))}
          </div>
          {filtered.length > limit && (
            <Button className="mt-2 w-full" variant="ghost" isDisabled={pending} onPress={() => setLimit(limit + 12)}>
              显示更多模板
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-separator pt-3">
        <span className="min-w-0 flex-1 text-sm text-muted" role="status">
          {selected ? selected.name : "请选择一个模板"}
        </span>
        {locked ? (
          <Link className="text-sm font-semibold text-accent" href="/account?tab=membership">了解永久 VIP</Link>
        ) : (
          <Button
            isDisabled={!selected || pending}
            isPending={pending}
            onPress={() => { if (selected) onChoose(selected); }}
          >
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
