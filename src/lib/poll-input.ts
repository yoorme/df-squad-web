export function isPollDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isPollTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

const BEIJING_OFFSET = 8 * 3600 * 1000;

// 北京时间的日历日（YYYY-MM-DD），不依赖运行环境时区。
export function beijingDate(value: Date = new Date()): string {
  return new Date(value.getTime() + BEIJING_OFFSET).toISOString().slice(0, 10);
}

// 标题留空时按候选日期范围生成，如「11.27时间统计」或「11.27-11.29时间统计」。
export function autoPollTitle(slots: string[]): string {
  const dates = slots.map(slot => slot.slice(0, 10)).sort();
  if (!dates.length) return "时间统计";
  const first = dates[0];
  const last = dates[dates.length - 1];
  const label = (date: string) => Number(date.slice(5, 7)) + "." + Number(date.slice(8, 10));
  return (first === last ? label(first) : label(first) + "-" + label(last)) + "时间统计";
}

// 年月日三个输入框拼成合法日期；不完整或不存在的日期返回空字符串。
export function pollDateFromParts(year: string, month: string, day: string): string {
  if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(month) || !/^\d{1,2}$/.test(day)) return "";
  const value = year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
  return isPollDate(value) ? value : "";
}

// 小时、分钟两个输入框拼成 HH:mm；无效返回空字符串。
export function pollTimeFromParts(hour: string, minute: string): string {
  if (!/^\d{1,2}$/.test(hour) || !/^\d{1,2}$/.test(minute)) return "";
  const h = Number(hour);
  const m = Number(minute);
  if (h < 0 || h > 23 || m < 0 || m > 59) return "";
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// 当前日期之后最近的周六（今天就是周六时取 7 天后）。
export function nextSaturday(today: string): string {
  const day = new Date(today + "T00:00:00Z").getUTCDay();
  const delta = (6 - day + 7) % 7 || 7;
  return addDays(today, delta);
}
