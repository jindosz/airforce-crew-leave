import { diffDays } from './date';
import type { DayEntry, ISODate, LeaveBlock, LeaveCategory } from './types';

export const NON_ABSENCE_CATEGORIES: ReadonlySet<LeaveCategory> = new Set(['off', 'outing']);

export const REGULAR_VACATION_CATEGORIES: ReadonlySet<LeaveCategory> = new Set([
  'annual_pfc',
  'annual_cpl',
  'annual_sgt',
  'performance',
  'reward',
  'consolation',
  'job',
]);

export function isAbsenceCategory(category: LeaveCategory): boolean {
  return !NON_ABSENCE_CATEGORIES.has(category);
}

export function isRegularVacationCategory(category: LeaveCategory): boolean {
  return REGULAR_VACATION_CATEGORIES.has(category);
}

export function buildLeaveBlocks(dayEntries: Record<ISODate, DayEntry>): {
  absenceBlocks: LeaveBlock[];
  regularVacationBlocks: LeaveBlock[];
} {
  const absenceDates = Object.values(dayEntries)
    .filter((entry) => isAbsenceCategory(entry.category))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const absenceBlocks: LeaveBlock[] = [];
  let current: DayEntry[] = [];

  const flush = () => {
    if (current.length === 0) return;
    const dates = current.map((e) => e.date);
    const categories = Array.from(new Set(current.map((e) => e.category)));
    const hasRegularVacation = current.some((e) => isRegularVacationCategory(e.category));
    absenceBlocks.push({
      id: `block:${dates[0]}`,
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      dates,
      categories,
      hasRegularVacation,
    });
    current = [];
  };

  for (const entry of absenceDates) {
    if (current.length === 0) {
      current.push(entry);
      continue;
    }
    const prevDate = current[current.length - 1].date;
    if (diffDays(prevDate, entry.date) === 1) {
      current.push(entry);
    } else {
      flush();
      current.push(entry);
    }
  }
  flush();

  const regularVacationBlocks = absenceBlocks.filter((b) => b.hasRegularVacation);
  return { absenceBlocks, regularVacationBlocks };
}

export function findEnclosingBlock(
  date: ISODate,
  absenceBlocks: LeaveBlock[],
): LeaveBlock | undefined {
  return absenceBlocks.find((b) => date >= b.startDate && date <= b.endDate);
}
