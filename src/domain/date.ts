import type { ISODate, YearMonth } from './types';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH_RE = /^(\d{4})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function parseISODateUTC(date: ISODate): { year: number; month: number; day: number } {
  const match = ISO_DATE_RE.exec(date);
  if (!match) {
    throw new Error(`Invalid ISO date: ${date}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function formatISODate(year: number, month: number, day: number): ISODate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatYearMonth(year: number, month: number): YearMonth {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidISODate(value: string): value is ISODate {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  return true;
}

export function isValidYearMonth(value: string): value is YearMonth {
  const match = YEAR_MONTH_RE.exec(value);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

export function toEpochDay(date: ISODate): number {
  const { year, month, day } = parseISODateUTC(date);
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

export function fromEpochDay(epochDay: number): ISODate {
  const d = new Date(epochDay * MS_PER_DAY);
  return formatISODate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromEpochDay(toEpochDay(date) + days);
}

export function diffDays(from: ISODate, to: ISODate): number {
  return toEpochDay(to) - toEpochDay(from);
}

export function compareDates(a: ISODate, b: ISODate): -1 | 0 | 1 {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function minDate(a: ISODate, b: ISODate): ISODate {
  return a <= b ? a : b;
}

export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a >= b ? a : b;
}

export function addMonthsClamped(date: ISODate, months: number): ISODate {
  const { year, month, day } = parseISODateUTC(date);
  const totalMonths = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12 + 12) % 12 + 1;
  const clampedDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return formatISODate(targetYear, targetMonth, clampedDay);
}

export function toYearMonth(date: ISODate): YearMonth {
  return date.slice(0, 7);
}

export function parseYearMonth(ym: YearMonth): { year: number; month: number } {
  const match = YEAR_MONTH_RE.exec(ym);
  if (!match) throw new Error(`Invalid YearMonth: ${ym}`);
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function addMonthsToYearMonth(ym: YearMonth, months: number): YearMonth {
  const { year, month } = parseYearMonth(ym);
  const total = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = ((total % 12) + 12) % 12 + 1;
  return formatYearMonth(targetYear, targetMonth);
}

export function monthStartDate(ym: YearMonth): ISODate {
  const { year, month } = parseYearMonth(ym);
  return formatISODate(year, month, 1);
}

export function monthEndDate(ym: YearMonth): ISODate {
  const { year, month } = parseYearMonth(ym);
  return formatISODate(year, month, daysInMonth(year, month));
}

export function endOfMonth(date: ISODate): ISODate {
  return monthEndDate(toYearMonth(date));
}

/** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
export function getDayOfWeek(date: ISODate): number {
  const { year, month, day } = parseISODateUTC(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function listMonthsBetween(startYM: YearMonth, endYM: YearMonth): YearMonth[] {
  const result: YearMonth[] = [];
  if (startYM > endYM) return result;
  let current = startYM;
  while (current <= endYM) {
    result.push(current);
    current = addMonthsToYearMonth(current, 1);
  }
  return result;
}

export function listDatesInRange(startDate: ISODate, endDate: ISODate): ISODate[] {
  if (startDate > endDate) return [];
  const start = toEpochDay(startDate);
  const end = toEpochDay(endDate);
  const out: ISODate[] = [];
  for (let d = start; d <= end; d += 1) {
    out.push(fromEpochDay(d));
  }
  return out;
}

export function getMonthDiff(startYM: YearMonth, endYM: YearMonth): number {
  const a = parseYearMonth(startYM);
  const b = parseYearMonth(endYM);
  return (b.year - a.year) * 12 + (b.month - a.month);
}

export function getTodayKST(now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function formatKoreanDate(date: ISODate): string {
  const { year, month, day } = parseISODateUTC(date);
  return `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`;
}

export function formatShortDate(date: ISODate): string {
  const { month, day } = parseISODateUTC(date);
  return `${month}/${day}`;
}

export function formatYearMonthKR(ym: YearMonth): string {
  const { year, month } = parseYearMonth(ym);
  return `${year}년 ${month}월`;
}
