export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

const JST_OFFSET = 9 * 60 * MINUTE;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

export function parseJst(date: string, time: string): number | null {
  if (date.length !== 10 || time.length !== 5) return null;

  const dateParts = DATE_PATTERN.exec(date);
  const timeParts = TIME_PATTERN.exec(time);
  if (!dateParts || !timeParts) return null;

  const [, yearText, monthText, dayText] = dateParts;
  const [, hourText, minuteText] = timeParts;
  const [year, month, day, hour, minute] = [yearText, monthText, dayText, hourText, minuteText].map(
    Number,
  );
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null;
  }

  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, day);
  utc.setUTCHours(hour, minute, 0, 0);
  if (utc.getUTCMonth() !== month - 1) return null;

  return utc.getTime() - JST_OFFSET;
}

export function jstDate(at: number): string {
  return new Date(at + JST_OFFSET).toISOString().slice(0, 10);
}

export function jstTime(at: number): string {
  return new Date(at + JST_OFFSET).toISOString().slice(11, 16);
}

export function formatJst(at: number): string {
  return `${jstDate(at)} ${jstTime(at)}`;
}

export function jstDayBounds(date: string): { start: number; end: number } | null {
  const start = parseJst(date, "00:00");
  return start === null ? null : { start, end: start + DAY };
}

export function validTimestamp(at: number): boolean {
  if (!Number.isSafeInteger(at)) return false;

  const year = new Date(at + JST_OFFSET).getUTCFullYear();
  return year >= 1 && year <= 9999;
}
