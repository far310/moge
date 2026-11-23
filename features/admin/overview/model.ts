/** 后台概览的统计时钟与接口契约，日期均为上海日历日。 */
export const overviewMaxDays = 30;

/** 以 ISO 日历日为基准移动整天，避免浏览器时区影响统计窗口。 */
export function offsetOverviewDay(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

/** 概览接口的累计数据及逐日明细；日序列允许省略没有记录的日期。 */
export type AdminStats = {
  today: string;
  account: { users: number; vip: number };
  traffic: { views: number; downloads: number; visitors: number };
  templates: { total: number; active: number };
  orders: { status: string; count: number }[];
  trafficDays: { day: string; views: number; downloads: number }[];
  ai: { day: string; calls: number; tokens: number; cost: string }[];
};
