/** 以 Asia/Shanghai 时区返回业务统计使用的日历日期。 */
export const shanghaiDay = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
