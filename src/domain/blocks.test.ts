import { describe, it, expect } from 'vitest';
import { buildLeaveBlocks } from './blocks';
import type { DayEntry } from './types';

describe('leave block builder', () => {
  it('groups consecutive absence days and splits on gaps, off, and outing', () => {
    const entries: Record<string, DayEntry> = {
      '2026-08-08': { date: '2026-08-08', category: 'performance' },
      '2026-08-09': { date: '2026-08-09', category: 'performance' },
      '2026-08-10': { date: '2026-08-10', category: 'performance' },
      '2026-08-11': { date: '2026-08-11', category: 'annual_pfc' },
      '2026-08-12': { date: '2026-08-12', category: 'off' },
      '2026-08-13': { date: '2026-08-13', category: 'outing' },
      '2026-08-14': { date: '2026-08-14', category: 'performance' },
      '2026-08-15': { date: '2026-08-15', category: 'performance' },
      '2026-08-16': { date: '2026-08-16', category: 'performance' },
    };

    const { absenceBlocks, regularVacationBlocks } = buildLeaveBlocks(entries);
    expect(absenceBlocks).toHaveLength(2);
    expect(absenceBlocks[0]).toMatchObject({
      startDate: '2026-08-08',
      endDate: '2026-08-11',
      hasRegularVacation: true,
    });
    expect(absenceBlocks[1]).toMatchObject({
      startDate: '2026-08-14',
      endDate: '2026-08-16',
      hasRegularVacation: true,
    });
    expect(regularVacationBlocks).toHaveLength(2);
  });

  it('excludes standalone official and petition blocks from regularVacationBlocks', () => {
    const entries: Record<string, DayEntry> = {
      '2027-01-05': { date: '2027-01-05', category: 'official' },
      '2027-01-10': { date: '2027-01-10', category: 'petition' },
      '2027-01-20': { date: '2027-01-20', category: 'annual_cpl' },
      '2027-01-21': { date: '2027-01-21', category: 'reward' },
    };

    const { absenceBlocks, regularVacationBlocks } = buildLeaveBlocks(entries);
    expect(absenceBlocks).toHaveLength(3);
    expect(regularVacationBlocks).toHaveLength(1);
    expect(regularVacationBlocks[0].startDate).toBe('2027-01-20');
  });
});
