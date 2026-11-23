"use client";

import { useMemo, useRef, useState } from "react";
import {
  Button,
  Card,
  DateField,
  DateRangePicker,
  Label,
  RangeCalendar,
  Tabs,
} from "@heroui/react";
import { I18nProvider } from "@heroui/react/rac";
import { CalendarDate, parseDate } from "@internationalized/date";
import { Activity, CalendarDays } from "lucide-react";
import {
  offsetOverviewDay,
  overviewMaxDays,
  type AdminStats,
} from "@/features/admin/overview/model";

/** 与 HeroUI 日历值结构对应的可选日期区间。 */
type DayRange = { start: CalendarDate; end: CalendarDate };

/** 按区间首尾日期生成统计默认值，预置范围为截止统计日的最近七天。 */
function defaultRange(today: string): DayRange {
  const end = parseDate(today);
  return { start: end.subtract({ days: 6 }), end };
}

/** 趋势口径；单位不同的指标分开查看，避免误读双轴比例。 */
const metrics = [
  { id: "views", label: "访问" },
  { id: "downloads", label: "下载" },
  { id: "calls", label: "AI 调用" },
] as const;

/** 趋势所支持的单一统计序列。 */
type Metric = (typeof metrics)[number]["id"];

/** 用统一单位绘制四条等距网格线，并使顶线不低于峰值。 */
function getTickStep(peak: number) {
  const raw = Math.max(1, peak / 4);
  const scale = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((step) => step * scale >= raw) ?? 10) * scale;
}

/** 按标签页展示各项趋势，共享日期范围，缺少记录时补零。 */
export function OverviewTrend({ stats }: { stats: AdminStats }) {
  const [metric, setMetric] = useState<Metric>("views");
  const [chosenRange, setRange] = useState<DayRange | null>(null);
  const [activeDay, setActiveDay] = useState<string | null>(null);
  const barRefs = useRef(new Map<string, HTMLButtonElement>());
  const initialRange = useMemo(() => defaultRange(stats.today), [stats.today]);
  const latestDay = initialRange.end;
  const oldestDay = useMemo(
    () => latestDay.subtract({ days: overviewMaxDays - 1 }),
    [latestDay],
  );
  // 数据跨天刷新时保留仍在窗口内的选择，过期部分不误显示为零。
  const range =
    chosenRange && chosenRange.end.compare(oldestDay) >= 0
      ? {
          start:
            chosenRange.start.compare(oldestDay) < 0
              ? oldestDay
              : chosenRange.start,
          end: chosenRange.end,
        }
      : initialRange;
  const traffic = useMemo(
    () => new Map(stats.trafficDays.map((item) => [item.day, item])),
    [stats.trafficDays],
  );
  const calls = useMemo(
    () => new Map(stats.ai.map((item) => [item.day, item.calls])),
    [stats.ai],
  );
  const days =
    Math.round(
      range.end.calendar.toJulianDay(range.end) -
        range.start.calendar.toJulianDay(range.start),
    ) + 1;
  const values = Array.from({ length: days }, (_, index) => {
    const day = offsetOverviewDay(range.start.toString(), index);
    return {
      day,
      count:
        (metric === "calls" ? calls.get(day) : traffic.get(day)?.[metric]) ?? 0,
    };
  });
  const total = values.reduce((sum, { count }) => sum + count, 0);
  const peak = Math.max(...values.map(({ count }) => count));
  const selected =
    values.find(({ day }) => day === activeDay) ??
    values.find(({ count }) => count === peak)!;
  const step = getTickStep(peak);
  const label = metrics.find(({ id }) => id === metric)!.label;

  return (
    <Card className="adm-overview-card adm-trend">
      <Card.Header className="adm-overview-header">
        <div className="flex items-center gap-3">
          <span className="adm-metric-icon" data-tone="blue">
            <Activity size={17} />
          </span>
          <div>
            <Card.Title render={(props) => <h2 {...props} />}>
              平台活动趋势
            </Card.Title>
            <Card.Description>逐日统计 · 上海时间</Card.Description>
          </div>
        </div>
      </Card.Header>
      <Card.Content className="adm-trend-content">
        <Tabs
          className="adm-trend-tabs"
          selectedKey={metric}
          onSelectionChange={(key) => {
            const nextMetric = metrics.find(({ id }) => id === key);
            if (!nextMetric) return;
            setMetric(nextMetric.id);
            setActiveDay(null);
          }}
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label="趋势指标">
              {metrics.map(({ id, label }) => (
                <Tabs.Tab key={id} id={id}>
                  {label}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
          {/* 日期筛选位于标签面板外，切换指标时保留日期范围。 */}
          <I18nProvider locale="zh-CN">
            <DateRangePicker
              className="adm-date-range"
              value={range}
              minValue={oldestDay}
              maxValue={latestDay}
              onChange={(value) => {
                if (
                  !value ||
                  value.start.compare(oldestDay) < 0 ||
                  value.end.compare(latestDay) > 0 ||
                  value.end.compare(value.start) < 0
                )
                  return;
                setRange(value);
                setActiveDay(null);
              }}
              shouldCloseOnSelect
            >
              <Label className="sr-only">趋势时间范围</Label>
              <DateField.Group className="adm-date-range-group">
                <DateField.InputContainer>
                  <DateField.Input slot="start">
                    {(segment) => <DateField.Segment segment={segment} />}
                  </DateField.Input>
                  <DateRangePicker.RangeSeparator>
                    至
                  </DateRangePicker.RangeSeparator>
                  <DateField.Input slot="end">
                    {(segment) => <DateField.Segment segment={segment} />}
                  </DateField.Input>
                </DateField.InputContainer>
                <DateField.Suffix>
                  <DateRangePicker.Trigger aria-label="打开日期范围日历">
                    <DateRangePicker.TriggerIndicator>
                      <CalendarDays size={15} />
                    </DateRangePicker.TriggerIndicator>
                  </DateRangePicker.Trigger>
                </DateField.Suffix>
              </DateField.Group>
              <DateRangePicker.Popover className="adm-date-range-popover">
                <RangeCalendar
                  aria-label="选择趋势日期范围"
                  minValue={oldestDay}
                  maxValue={latestDay}
                  firstDayOfWeek="mon"
                >
                  <RangeCalendar.Header>
                    <RangeCalendar.Heading />
                    <RangeCalendar.NavButton slot="previous" />
                    <RangeCalendar.NavButton slot="next" />
                  </RangeCalendar.Header>
                  <RangeCalendar.Grid>
                    <RangeCalendar.GridHeader>
                      {(day) => (
                        <RangeCalendar.HeaderCell>
                          {day}
                        </RangeCalendar.HeaderCell>
                      )}
                    </RangeCalendar.GridHeader>
                    <RangeCalendar.GridBody>
                      {(date) => <RangeCalendar.Cell date={date} />}
                    </RangeCalendar.GridBody>
                  </RangeCalendar.Grid>
                </RangeCalendar>
                <p className="mt-2 text-xs text-muted">
                  最近 {overviewMaxDays} 天 · 上海时间
                </p>
              </DateRangePicker.Popover>
            </DateRangePicker>
          </I18nProvider>
          <Tabs.Panel id={metric} className="adm-trend-panel">
            <div className="adm-trend-reading">
              <strong className="adm-number">
                {total.toLocaleString("zh-CN")}
              </strong>
              <span>
                {range.start.toString().slice(5).replace("-", "/")}–
                {range.end.toString().slice(5).replace("-", "/")} · {label}次数
              </span>
              <span className="adm-trend-point" aria-live="polite">
                {selected.day.slice(5).replace("-", "/")} ·{" "}
                {selected.count.toLocaleString("zh-CN")} 次
              </span>
            </div>
            <div
              className="adm-chart"
              role="group"
              aria-label={`${label}日趋势`}
            >
              <div className="adm-chart-axis" aria-hidden="true">
                {[4, 3, 2, 1, 0].map((tick) => (
                  <span key={tick}>
                    {(step * tick).toLocaleString("zh-CN")}
                  </span>
                ))}
              </div>
              <div className="adm-chart-body">
                <div className="adm-chart-grid" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
                <div className="adm-chart-bars">
                  {values.map(({ day, count }, index) => (
                    <Button
                      key={day}
                      variant="ghost"
                      ref={(element) => {
                        if (element) barRefs.current.set(day, element);
                        else barRefs.current.delete(day);
                      }}
                      className="adm-chart-hit"
                      aria-label={`${day}：${count} 次${label}`}
                      aria-pressed={day === selected.day}
                      excludeFromTabOrder={day !== selected.day}
                      onFocus={() => setActiveDay(day)}
                      onPress={() => setActiveDay(day)}
                      onKeyDown={(event) => {
                        // 保留一个 Tab 停靠点；左右键在日期之间移动。
                        if (
                          event.key !== "ArrowLeft" &&
                          event.key !== "ArrowRight"
                        )
                          return;
                        event.preventDefault();
                        const targetIndex =
                          index + (event.key === "ArrowRight" ? 1 : -1);
                        const target = values[targetIndex];
                        if (target) barRefs.current.get(target.day)?.focus();
                      }}
                    >
                      <span
                        style={{ height: `${(count / (4 * step)) * 100}%` }}
                      />
                    </Button>
                  ))}
                </div>
                <div className="adm-chart-days" aria-hidden="true">
                  {values.map(
                    ({ day }, index) =>
                      (days <= 7 ||
                        [
                          0,
                          Math.round((days - 1) / 4),
                          Math.round((days - 1) / 2),
                          Math.round(((days - 1) * 3) / 4),
                          days - 1,
                        ].includes(index)) && (
                        <span
                          key={day}
                          style={{ left: `${((index + 0.5) / days) * 100}%` }}
                        >
                          {day.slice(5).replace("-", "/")}
                        </span>
                      ),
                  )}
                </div>
              </div>
            </div>
            {!total && <p className="adm-caption">所选范围暂无{label}记录</p>}
          </Tabs.Panel>
        </Tabs>
      </Card.Content>
    </Card>
  );
}
