import { describe, it, expect } from 'vitest';
import { COHORT_PRESETS, getCohortPreset } from './cohorts';
import { buildServiceSchedule, getRankInfo, getServiceStats } from './service';

describe('cohorts and service schedule', () => {
  it('contains official ROKAF presets 860 through 894 with confirmed flags', () => {
    expect(COHORT_PRESETS.length).toBe(35);
    expect(COHORT_PRESETS[0].cohort).toBe(860);
    expect(COHORT_PRESETS[COHORT_PRESETS.length - 1].cohort).toBe(894);
    expect(getCohortPreset(878)).toEqual({
      cohort: 878,
      enlistmentDate: '2026-04-20',
      graduationDate: '2026-05-22',
      confirmed: true,
    });
    expect(getCohortPreset(891)?.confirmed).toBe(false);
    expect(getCohortPreset(894)?.confirmed).toBe(false);
  });

  it('computes 878기 (mid-month enlistment) promotions, discharge, and steps', () => {
    const s = buildServiceSchedule('2026-04-20', '2026-05-22');
    expect(s.baseRankDate).toBe('2026-05-01');
    expect(s.pfcDate).toBe('2026-07-01');
    expect(s.cplDate).toBe('2027-01-01');
    expect(s.sgtDate).toBe('2027-07-01');
    expect(s.dischargeDate).toBe('2028-01-19');

    expect(getRankInfo('2026-04-20', s)).toMatchObject({ rank: 'pvt', step: 0 });
    expect(getRankInfo('2026-05-01', s)).toMatchObject({ rank: 'pvt', step: 1 });
    expect(getRankInfo('2026-06-30', s)).toMatchObject({ rank: 'pvt', step: 2 });
    expect(getRankInfo('2026-07-01', s)).toMatchObject({ rank: 'pfc', step: 1 });
    expect(getRankInfo('2026-12-25', s)).toMatchObject({ rank: 'pfc', step: 6 });
    expect(getRankInfo('2027-01-01', s)).toMatchObject({ rank: 'cpl', step: 1 });
    expect(getRankInfo('2027-06-30', s)).toMatchObject({ rank: 'cpl', step: 6 });
    expect(getRankInfo('2027-07-01', s)).toMatchObject({ rank: 'sgt', step: 1 });
    expect(getRankInfo('2027-12-31', s)).toMatchObject({ rank: 'sgt', step: 6 });
    expect(getRankInfo('2028-01-19', s)).toMatchObject({ rank: 'sgt', step: 7 });
  });

  it('computes 871기 (1st-of-month enlistment) promotions and step 7 sergeant', () => {
    const s = buildServiceSchedule('2025-09-01', '2025-10-02');
    expect(s.baseRankDate).toBe('2025-09-01');
    expect(s.pfcDate).toBe('2025-11-01');
    expect(s.cplDate).toBe('2026-05-01');
    expect(s.sgtDate).toBe('2026-11-01');
    expect(s.dischargeDate).toBe('2027-05-31');

    expect(getRankInfo('2025-09-01', s)).toMatchObject({ rank: 'pvt', step: 1 });
    expect(getRankInfo('2027-05-31', s)).toMatchObject({ rank: 'sgt', step: 7 });
  });

  it('handles May 31 enlistment clamping to leap Feb 29 discharge', () => {
    const s = buildServiceSchedule('2026-05-31', '2026-07-02');
    // addMonthsClamped('2026-05-31', 21) = '2028-02-29', minus 1 day = '2028-02-28'
    expect(s.dischargeDate).toBe('2028-02-28');
  });

  it('computes service stats, military clock, work days, and next trip D-Day', () => {
    const s = buildServiceSchedule('2026-04-20', '2026-05-22');
    const stats = getServiceStats(
      s,
      '2026-04-20',
      [
        {
          id: 'b1',
          startDate: '2026-05-01',
          endDate: '2026-05-03',
          dates: ['2026-05-01', '2026-05-02', '2026-05-03'],
          categories: ['annual_pfc'],
          hasRegularVacation: true,
        },
      ],
      3,
    );
    expect(stats.progressPct).toBeCloseTo((1 / s.totalServiceDays) * 100, 3);
    expect(stats.actualWorkDays).toBe(s.totalServiceDays - 3);
    expect(stats.nextTripStart).toBe('2026-05-01');
    expect(stats.nextTripDDay).toBe(11);
    expect(stats.militaryClock).toMatch(/^\d{2}:\d{2}$/);
  });
});
