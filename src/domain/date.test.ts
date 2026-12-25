import { describe, it, expect } from 'vitest';
import {
  addDays,
  addMonthsClamped,
  compareDates,
  diffDays,
  endOfMonth,
  getDayOfWeek,
  getTodayKST,
  isValidISODate,
  isValidYearMonth,
  addMonthsToYearMonth,
  toYearMonth,
  monthStartDate,
  monthEndDate,
  minDate,
  maxDate,
  listMonthsBetween,
} from './date';

describe('date utils (pure UTC YYYY-MM-DD)', () => {
  it('validates ISO date and year-month strings', () => {
    expect(isValidISODate('2026-04-20')).toBe(true);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2027-02-29')).toBe(false);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('2026-4-2')).toBe(false);
    expect(isValidYearMonth('2026-06')).toBe(true);
    expect(isValidYearMonth('2026-00')).toBe(false);
    expect(isValidYearMonth('2026-13')).toBe(false);
  });

  it('adds days across month and leap-year boundaries', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(diffDays('2026-04-20', '2026-05-22')).toBe(32);
    expect(diffDays('2026-05-22', '2026-04-20')).toBe(-32);
  });

  it('clamps month-end when adding months (leap and non-leap)', () => {
    expect(addMonthsClamped('2026-05-31', 21)).toBe('2028-02-29');
    expect(addMonthsClamped('2025-05-31', 21)).toBe('2027-02-28');
    expect(addMonthsClamped('2026-04-20', 21)).toBe('2028-01-20');
    expect(addMonthsClamped('2025-09-01', 21)).toBe('2027-06-01');
    expect(addMonthsClamped('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsClamped('2028-01-31', 1)).toBe('2028-02-29');
  });

  it('computes month starts, ends, year-month arithmetic, and weekdays', () => {
    expect(endOfMonth('2027-02-10')).toBe('2027-02-28');
    expect(endOfMonth('2028-02-01')).toBe('2028-02-29');
    expect(toYearMonth('2026-04-20')).toBe('2026-04');
    expect(addMonthsToYearMonth('2026-11', 2)).toBe('2027-01');
    expect(addMonthsToYearMonth('2026-01', -1)).toBe('2025-12');
    expect(monthStartDate('2026-06')).toBe('2026-06-01');
    expect(monthEndDate('2027-02')).toBe('2027-02-28');
    // 2026-04-20 is Monday (1)
    expect(getDayOfWeek('2026-04-20')).toBe(1);
    // 2026-04-19 is Sunday (0)
    expect(getDayOfWeek('2026-04-19')).toBe(0);
    expect(listMonthsBetween('2026-11', '2027-02')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
  });

  it('compares and bounds dates properly', () => {
    expect(compareDates('2026-01-01', '2026-01-02')).toBe(-1);
    expect(compareDates('2026-01-02', '2026-01-02')).toBe(0);
    expect(compareDates('2026-01-03', '2026-01-02')).toBe(1);
    expect(minDate('2026-01-05', '2026-01-02')).toBe('2026-01-02');
    expect(maxDate('2026-01-05', '2026-01-02')).toBe('2026-01-05');
  });

  it('computes today in Asia/Seoul (KST) across UTC midnight', () => {
    // 2026-12-25T15:30:00Z is 2026-12-26T00:30:00+09:00
    expect(getTodayKST(new Date('2026-12-25T15:30:00Z'))).toBe('2026-12-26');
    // 2026-12-25T14:59:59Z is 2026-12-25T23:59:59+09:00
    expect(getTodayKST(new Date('2026-12-25T14:59:59Z'))).toBe('2026-12-25');
  });
});
