import { describe, it, expect } from 'vitest';
import { validatePlan } from './validate';
import { recommendAllocationsForRange } from './allocate';
import type { PlannerState, DayEntry } from './types';

function makeState(overrides?: Partial<PlannerState>): PlannerState {
  return {
    schemaVersion: 1,
    revision: 1,
    updatedAt: '2026-04-20T00:00:00Z',
    profile: {
      name: '테스트',
      cohort: 878,
      enlistmentDate: '2026-04-20',
      graduationDate: '2026-05-22',
      crewStartMonth: '2026-06',
      visitOutingStartMonth: null,
      annualQuotas: { pfc: 10, cpl: 8, sgt: 10, job: 2 },
    },
    dayEntries: {},
    mileages: [],
    customGrants: [],
    ...overrides,
  };
}

function entriesFromList(items: Array<DayEntry>): Record<string, DayEntry> {
  return Object.fromEntries(items.map((item) => [item.date, item]));
}

describe('validation & expiry warning engine', () => {
  it('accepts chained performance cycles with pre-G_k departure (878기 8/8~8/16)', () => {
    const state = makeState({
      dayEntries: entriesFromList([
        { date: '2026-08-08', category: 'performance', grantId: 'perf:1' },
        { date: '2026-08-09', category: 'performance', grantId: 'perf:1' },
        { date: '2026-08-10', category: 'performance', grantId: 'perf:1' },
        { date: '2026-08-11', category: 'annual_pfc' },
        { date: '2026-08-12', category: 'annual_pfc' },
        { date: '2026-08-13', category: 'annual_pfc' },
        { date: '2026-08-14', category: 'performance', grantId: 'perf:2' },
        { date: '2026-08-15', category: 'performance', grantId: 'perf:2' },
        { date: '2026-08-16', category: 'performance', grantId: 'perf:2' },
      ]),
    });

    const result = validatePlan(state, '2026-07-05');
    const perfErrors = result.warnings.filter(
      (w) => w.severity === 'error' && (w.grantId === 'perf:1' || w.grantId === 'perf:2'),
    );
    expect(perfErrors).toHaveLength(0);
    expect(result.summaryMap['perf:1'].status).toBe('assigned');
    expect(result.summaryMap['perf:2'].status).toBe('assigned');
  });

  it('flags performance cycle spilling onto next cycle start and split cycles', () => {
    const state = makeState({
      dayEntries: entriesFromList([
        // perf:1 expires 2026-08-13, spilling onto 08-14 must error
        { date: '2026-08-12', category: 'performance', grantId: 'perf:1' },
        { date: '2026-08-13', category: 'performance', grantId: 'perf:1' },
        { date: '2026-08-14', category: 'performance', grantId: 'perf:1' },
        // perf:2 split (non-consecutive)
        { date: '2026-08-20', category: 'performance', grantId: 'perf:2' },
        { date: '2026-08-22', category: 'performance', grantId: 'perf:2' },
        { date: '2026-08-23', category: 'performance', grantId: 'perf:2' },
      ]),
    });

    const result = validatePlan(state, '2026-07-05');
    expect(result.warnings.some((w) => w.grantId === 'perf:1' && w.code === 'perf_window')).toBe(true);
    expect(result.warnings.some((w) => w.grantId === 'perf:2' && w.code === 'perf_split')).toBe(true);
  });

  it('classifies unassigned performance as error (expired), warning (<=14d), and info (>14d)', () => {
    const state = makeState();
    // perf:1 expires 2026-08-13
    const expiredRes = validatePlan(state, '2026-08-14');
    expect(expiredRes.warnings.find((w) => w.grantId === 'perf:1')?.severity).toBe('error');

    const imminentRes = validatePlan(state, '2026-07-30'); // 14d before 2026-08-13
    expect(imminentRes.warnings.find((w) => w.grantId === 'perf:1')?.severity).toBe('warning');

    const infoRes = validatePlan(state, '2026-07-29'); // 15d before 2026-08-13
    expect(infoRes.warnings.find((w) => w.grantId === 'perf:1')?.severity).toBe('info');
  });

  it('enforces crew consolation block start >= M+1-01 and assigned day <= M+2 end-of-month', () => {
    // 2026-11 crew: start >= 2026-12-01, day <= 2027-01-31
    const badStart = makeState({
      dayEntries: entriesFromList([
        { date: '2026-11-30', category: 'annual_pfc' },
        { date: '2026-12-01', category: 'consolation', grantId: 'crew:2026-11' },
      ]),
    });
    expect(
      validatePlan(badStart, '2026-11-01').warnings.some(
        (w) => w.grantId === 'crew:2026-11' && w.code === 'crew_block_start',
      ),
    ).toBe(true);

    const goodStart = makeState({
      dayEntries: entriesFromList([
        { date: '2026-12-01', category: 'consolation', grantId: 'crew:2026-11' },
        { date: '2026-12-02', category: 'annual_pfc' },
      ]),
    });
    expect(
      validatePlan(goodStart, '2026-11-01').warnings.filter(
        (w) => w.grantId === 'crew:2026-11' && w.severity === 'error',
      ),
    ).toHaveLength(0);

    const badEnd = makeState({
      dayEntries: entriesFromList([
        { date: '2027-02-01', category: 'consolation', grantId: 'crew:2026-11' },
      ]),
    });
    expect(
      validatePlan(badEnd, '2026-12-01').warnings.some(
        (w) => w.grantId === 'crew:2026-11' && w.code === 'crew_window',
      ),
    ).toBe(true);
  });

  it('enforces no-carryover rank annual windows and quota overuse', () => {
    const state = makeState({
      dayEntries: entriesFromList([
        // 1 day of annual_pfc spilled into CPL (2027-01-01)
        { date: '2027-01-01', category: 'annual_pfc' },
      ]),
    });
    const res = validatePlan(state, '2027-01-05');
    expect(res.warnings.some((w) => w.grantId === 'annual:pfc' && w.code === 'annual_window')).toBe(
      true,
    );
    expect(res.warnings.some((w) => w.grantId === 'annual:pfc' && w.code === 'annual_expired')).toBe(
      true,
    );

    const overQuota = makeState({
      dayEntries: entriesFromList(
        Array.from({ length: 11 }, (_, i) => ({
          date: `2026-08-${String(i + 1).padStart(2, '0')}`,
          category: 'annual_pfc' as const,
        })),
      ),
    });
    expect(
      validatePlan(overQuota, '2026-07-01').warnings.some(
        (w) => w.grantId === 'annual:pfc' && w.code === 'annual_quota',
      ),
    ).toBe(true);
  });

  it('enforces ordinary mileage date <= rank end and step-6 mileage up to next rank first regular vacation', () => {
    // Ordinary mileage (PFC step 3)
    const ordBad = makeState({
      mileages: [{ id: 'm1', convertedDate: '2026-09-10', createdAt: '2026-09-10T00:00:00Z' }],
      dayEntries: entriesFromList([
        { date: '2026-12-30', category: 'annual_pfc' },
        { date: '2026-12-31', category: 'annual_pfc' },
        { date: '2027-01-01', category: 'reward', grantId: 'mileage:m1' },
      ]),
    });
    expect(
      validatePlan(ordBad, '2026-10-01').warnings.some(
        (w) => w.grantId === 'mileage:m1' && w.code === 'mileage_window',
      ),
    ).toBe(true);

    // Step-6 mileage (PFC step 6) with standalone official day before first regular vacation
    const sixthBase = {
      mileages: [{ id: 'm6', convertedDate: '2026-12-20', createdAt: '2026-12-20T00:00:00Z' }],
    };

    const sixthGood = makeState({
      ...sixthBase,
      dayEntries: entriesFromList([
        { date: '2027-01-05', category: 'official' }, // standalone official ignored
        { date: '2027-01-20', category: 'annual_cpl' },
        { date: '2027-01-21', category: 'reward', grantId: 'mileage:m6' },
      ]),
    });
    expect(
      validatePlan(sixthGood, '2026-12-25').warnings.filter(
        (w) => w.grantId === 'mileage:m6' && w.severity === 'error',
      ),
    ).toHaveLength(0);

    const sixthMissed = makeState({
      ...sixthBase,
      dayEntries: entriesFromList([
        { date: '2027-01-20', category: 'annual_cpl' },
        { date: '2027-01-21', category: 'annual_cpl' },
        { date: '2027-02-15', category: 'reward', grantId: 'mileage:m6' },
      ]),
    });
    expect(
      validatePlan(sixthMissed, '2026-12-25').warnings.some(
        (w) => w.grantId === 'mileage:m6' && w.code === 'mileage_sixth_missed',
      ),
    ).toBe(true);

    const sixthPending = makeState({
      ...sixthBase,
      dayEntries: entriesFromList([
        { date: '2027-01-05', category: 'official' }, // still no regular vacation
      ]),
    });
    const pendingRes = validatePlan(sixthPending, '2026-12-25');
    expect(pendingRes.summaryMap['mileage:m6'].status).toBe('pending_next_rank_leave');
    expect(pendingRes.warnings.find((w) => w.grantId === 'mileage:m6')?.severity).toBe('info');
  });

  it('detects orphan grantId links, out-of-service days, and custom grant expiry', () => {
    const state = makeState({
      customGrants: [
        {
          id: 'c1',
          title: '포상',
          category: 'reward',
          totalDays: 2,
          usableFrom: '2026-08-01',
          expiresOn: '2026-09-30',
          createdAt: '2026-08-01T00:00:00Z',
        },
      ],
      dayEntries: entriesFromList([
        { date: '2026-04-19', category: 'annual_pfc' }, // before enlistment
        { date: '2026-09-10', category: 'consolation', grantId: 'crew:2025-01' }, // orphan
        { date: '2026-10-01', category: 'reward', grantId: 'custom:c1' }, // after expiry
      ]),
    });
    const res = validatePlan(state, '2026-10-05');
    expect(res.warnings.some((w) => w.code === 'out_of_service')).toBe(true);
    expect(res.warnings.some((w) => w.code === 'orphan_grant')).toBe(true);
    expect(res.warnings.some((w) => w.grantId === 'custom:c1' && w.code === 'custom_window')).toBe(
      true,
    );
  });

  it('auto-matches unlinked 6-day consecutive performance blocks to two consecutive cycles', () => {
    const state = makeState({
      dayEntries: entriesFromList([
        // perf:1 = 07-03..08-13, perf:2 = 08-14..09-24
        { date: '2026-08-11', category: 'performance' },
        { date: '2026-08-12', category: 'performance' },
        { date: '2026-08-13', category: 'performance' },
        { date: '2026-08-14', category: 'performance' },
        { date: '2026-08-15', category: 'performance' },
        { date: '2026-08-16', category: 'performance' },
      ]),
    });
    const res = validatePlan(state, '2026-07-05');
    expect(res.allocation.grantAssignments['perf:1']).toEqual([
      '2026-08-11',
      '2026-08-12',
      '2026-08-13',
    ]);
    expect(res.allocation.grantAssignments['perf:2']).toEqual([
      '2026-08-14',
      '2026-08-15',
      '2026-08-16',
    ]);
  });

  it('recommends allocations in priority order: performance -> crew -> mileage -> custom -> annual', () => {
    const state = makeState({
      mileages: [{ id: 'm1', convertedDate: '2026-07-10', createdAt: '2026-07-10T00:00:00Z' }],
      customGrants: [
        {
          id: 'c1',
          title: '특별포상',
          category: 'reward',
          totalDays: 1,
          expiresOn: '2026-08-31',
          createdAt: '2026-07-10T00:00:00Z',
        },
      ],
    });
    const validation = validatePlan(state, '2026-07-10');
    // 8 days: 2026-08-01..2026-08-08 (perf:1 3d + crew:2026-06 1d + crew:2026-07 1d + mileage:m1 1d + custom:c1 1d + annual:pfc 1d)
    const recs = recommendAllocationsForRange(
      '2026-08-01',
      '2026-08-08',
      validation.grants,
      validation.summaries,
      validation.schedule,
    );
    expect(recs.map((r) => r.grantId)).toEqual([
      'perf:1',
      'crew:2026-06',
      'crew:2026-07',
      'mileage:m1',
      'custom:c1',
      'annual:pfc',
    ]);
    expect(recs.reduce((acc, r) => acc + r.dates.length, 0)).toBe(8);
  });

  it('flags unmatched performance days placed before first cycle as perf_unmatched error', () => {
    const state = makeState({
      dayEntries: entriesFromList([
        // perf:1 starts 2026-07-03; 2026-06-10..12 is before any valid cycle
        { date: '2026-06-10', category: 'performance' },
        { date: '2026-06-11', category: 'performance' },
        { date: '2026-06-12', category: 'performance' },
      ]),
    });
    const res = validatePlan(state, '2026-06-15');
    expect(res.allocation.unlinkedPerformanceDates).toEqual([
      '2026-06-10',
      '2026-06-11',
      '2026-06-12',
    ]);
    expect(res.warnings.some((w) => w.code === 'perf_unmatched' && w.severity === 'error')).toBe(
      true,
    );
  });

  it('marks unassigned performance at D-1 (only 2 calendar days left) as expired error', () => {
    const state = makeState();
    // perf:1 expires 2026-08-13 -> on 2026-08-12 only 2 days remain (08-12, 08-13)
    const d1Res = validatePlan(state, '2026-08-12');
    expect(d1Res.summaryMap['perf:1'].status).toBe('expired');
    expect(d1Res.warnings.find((w) => w.grantId === 'perf:1')?.severity).toBe('error');
    // on 2026-08-11 3 days remain (08-11, 08-12, 08-13) -> imminent warning
    const d2Res = validatePlan(state, '2026-08-11');
    expect(d2Res.summaryMap['perf:1'].status).toBe('imminent');
    expect(d2Res.warnings.find((w) => w.grantId === 'perf:1')?.severity).toBe('warning');
  });

  it('skips existing entries in recommendAllocationsForRange and requires consecutive empty days for performance', () => {
    const state = makeState({
      dayEntries: entriesFromList([
        { date: '2026-08-03', category: 'official' },
      ]),
    });
    const validation = validatePlan(state, '2026-07-10');
    // Free dates in 08-01..08-05 are [01, 02] and [04, 05] -> NO 3 consecutive empty days!
    const recs = recommendAllocationsForRange(
      '2026-08-01',
      '2026-08-05',
      validation.grants,
      validation.summaries,
      validation.schedule,
      state.dayEntries,
    );
    const recDates = recs.flatMap((r) => r.dates);
    expect(recDates).not.toContain('2026-08-03');
    expect(recs.some((r) => r.category === 'performance')).toBe(false);
    expect(recDates.sort()).toEqual(['2026-08-01', '2026-08-02', '2026-08-04', '2026-08-05']);
  });

  it('flags days explicitly linked to an unusable <3d performance cycle as error', () => {
    // grad 2026-05-22, enlist 2026-04-20 -> discharge 2028-01-19.
    // Find a graduation date that produces a final <3d cycle: discharge 2028-01-19.
    // 2028-01-18 - 42*14 = 2026-06-09 (14 cycles: G_14 = 2028-01-18, window 01-18..01-19 = 2 days < 3)
    const state = makeState({
      profile: {
        name: '테스트',
        cohort: null,
        enlistmentDate: '2026-04-20',
        graduationDate: '2026-06-09',
        crewStartMonth: null,
        visitOutingStartMonth: null,
        annualQuotas: { pfc: 10, cpl: 8, sgt: 10, job: 2 },
      },
      dayEntries: entriesFromList([
        { date: '2028-01-18', category: 'performance', grantId: 'perf:14' },
      ]),
    });
    const res = validatePlan(state, '2027-12-01');
    expect(res.summaryMap['perf:14'].grant.unusableShortWindow).toBe(true);
    expect(res.summaryMap['perf:14'].status).toBe('invalid');
    expect(res.warnings.some((w) => w.grantId === 'perf:14' && w.severity === 'error')).toBe(true);
  });

  it('validates visit_outing weekend/holiday rule, expiry with no eligible days left, and plain weekday-only outing', () => {
    const baseProfile = {
      ...makeState().profile,
      visitOutingStartMonth: '2026-06',
    };

    // Valid on Korean holiday (제헌절 Fri 2026-07-17) and Sat (2026-07-18)
    const okState = makeState({
      profile: baseProfile,
      dayEntries: entriesFromList([
        { date: '2026-07-17', category: 'outing', grantId: 'visit:2026-06' }, // 제헌절
        { date: '2026-07-16', category: 'outing' }, // ordinary Thursday plain outing
      ]),
    });
    const okRes = validatePlan(okState, '2026-07-10');
    expect(okRes.summaryMap['visit:2026-06'].status).toBe('assigned');
    expect(okRes.weekendPlainOutingDates).toEqual([]);
    expect(
      okRes.warnings.filter(
        (w) => w.severity === 'error' && (w.grantId === 'visit:2026-06' || w.code === 'outing_non_weekday'),
      ),
    ).toHaveLength(0);

    // Invalid: visit_outing on ordinary weekday + plain outing on Saturday & holiday
    const badState = makeState({
      profile: baseProfile,
      dayEntries: entriesFromList([
        { date: '2026-07-16', category: 'outing', grantId: 'visit:2026-06' }, // Thursday
        { date: '2026-07-17', category: 'outing' }, // 제헌절 plain outing
        { date: '2026-07-18', category: 'outing' }, // Saturday plain outing
      ]),
    });
    const badRes = validatePlan(badState, '2026-07-10');
    expect(badRes.summaryMap['visit:2026-06'].status).toBe('invalid');
    expect(badRes.warnings.some((w) => w.grantId === 'visit:2026-06' && w.code === 'visit_non_holiday')).toBe(true);
    expect(badRes.weekendPlainOutingDates).toEqual(['2026-07-17', '2026-07-18']);
    expect(badRes.warnings.filter((w) => w.code === 'outing_non_weekday')).toHaveLength(2);

    // Expired early when no weekend/holiday remains before window end (2026-08-31 is Monday; last weekend is 2026-08-30 Sun)
    const expEarly = validatePlan(makeState({ profile: baseProfile }), '2026-08-31');
    expect(expEarly.summaryMap['visit:2026-06'].status).toBe('expired');
    expect(expEarly.warnings.some((w) => w.grantId === 'visit:2026-06' && w.code === 'visit_expired')).toBe(true);

    // Imminent warning based on last eligible day (2026-08-30)
    const immRes = validatePlan(makeState({ profile: baseProfile }), '2026-08-20');
    expect(immRes.summaryMap['visit:2026-06'].status).toBe('imminent');
  });
});
