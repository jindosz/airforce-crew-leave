import { describe, expect, it } from 'vitest';
import {
  firstWeekendOrHolidayInRange,
  getKoreanHolidayName,
  hasWeekendOrHolidayInRange,
  isKoreanHoliday,
  isWeekend,
  isWeekendOrHoliday,
  lastWeekendOrHolidayInRange,
} from './holidays';

describe('Korean public holidays (2024-2029)', () => {
  it('identifies statutory, substitute, election, 노동절 and 제헌절 holidays', () => {
    expect(getKoreanHolidayName('2024-10-01')).toBe('국군의날');
    expect(getKoreanHolidayName('2025-01-27')).toBe('임시공휴일');
    expect(getKoreanHolidayName('2025-06-03')).toBe('대통령선거');
    expect(getKoreanHolidayName('2026-05-01')).toBe('노동절');
    expect(getKoreanHolidayName('2026-06-03')).toBe('지방선거');
    expect(getKoreanHolidayName('2026-07-17')).toBe('제헌절');
    expect(getKoreanHolidayName('2027-05-03')).toBe('대체공휴일');
    expect(getKoreanHolidayName('2027-07-19')).toBe('대체공휴일');
    expect(getKoreanHolidayName('2028-10-05')).toBe('대체공휴일');
    expect(getKoreanHolidayName('2029-05-07')).toBe('대체공휴일');
    expect(getKoreanHolidayName('2026-07-16')).toBeUndefined();
    expect(isKoreanHoliday('2026-07-17')).toBe(true);
    expect(isKoreanHoliday('2026-07-16')).toBe(false);
  });

  it('distinguishes weekends and falls back to weekends outside 2024-2029', () => {
    expect(isWeekend('2026-07-18')).toBe(true); // Saturday
    expect(isWeekend('2026-07-19')).toBe(true); // Sunday
    expect(isWeekend('2026-07-17')).toBe(false); // Friday
    expect(isWeekendOrHoliday('2026-07-17')).toBe(true); // 제헌절 Friday
    expect(isWeekendOrHoliday('2026-07-16')).toBe(false); // ordinary Thursday
    // Outside table (2030): only weekends count
    expect(isWeekendOrHoliday('2030-01-01')).toBe(false); // Tuesday
    expect(isWeekendOrHoliday('2030-01-05')).toBe(true); // Saturday
  });

  it('finds weekend or holiday dates in range', () => {
    // 2026-07-13 (Mon) .. 2026-07-16 (Thu) has no weekend/holiday
    expect(hasWeekendOrHolidayInRange('2026-07-13', '2026-07-16')).toBe(false);
    expect(firstWeekendOrHolidayInRange('2026-07-13', '2026-07-16')).toBeNull();
    expect(lastWeekendOrHolidayInRange('2026-07-13', '2026-07-16')).toBeNull();

    // Including 제헌절 (Fri 2026-07-17)
    expect(hasWeekendOrHolidayInRange('2026-07-13', '2026-07-17')).toBe(true);
    expect(firstWeekendOrHolidayInRange('2026-07-13', '2026-07-17')).toBe('2026-07-17');
    expect(lastWeekendOrHolidayInRange('2026-07-13', '2026-07-19')).toBe('2026-07-19');
    expect(hasWeekendOrHolidayInRange('2026-07-19', '2026-07-13')).toBe(false);
  });
});
