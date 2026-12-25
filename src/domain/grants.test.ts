import { describe, it, expect } from 'vitest';
import { buildGrants } from './grants';
import { buildServiceSchedule } from './service';
import type { Profile } from './types';

const profile878: Profile = {
  name: '테스트',
  cohort: 878,
  enlistmentDate: '2026-04-20',
  graduationDate: '2026-05-22',
  crewStartMonth: '2026-06',
  visitOutingStartMonth: null,
  annualQuotas: { pfc: 10, cpl: 8, sgt: 10, job: 2 },
};

describe('grant generator', () => {
  it('generates 6-week performance cycles anchored to graduationDate and marks <3d final cycle unusable', () => {
    const schedule = buildServiceSchedule(profile878.enlistmentDate, profile878.graduationDate);
    const grants = buildGrants(profile878, schedule, [], []);
    const perfs = grants.filter((g) => g.kind === 'performance');

    // k=1: 2026-05-22 + 42d = 2026-07-03, next=2026-08-14 -> expires 2026-08-13
    expect(perfs[0]).toMatchObject({
      id: 'perf:1',
      cycleIndex: 1,
      totalDays: 3,
      generatedOn: '2026-07-03',
      usableFrom: '2026-07-03',
      expiresOn: '2026-08-13',
      unusableShortWindow: false,
    });
    expect(perfs[1]).toMatchObject({
      id: 'perf:2',
      generatedOn: '2026-08-14',
      expiresOn: '2026-09-24',
    });

    const customSchedule = { ...schedule, dischargeDate: '2027-07-17' };
    const customPerfs = buildGrants(profile878, customSchedule, [], []).filter(
      (g) => g.kind === 'performance',
    );
    const last = customPerfs[customPerfs.length - 1];
    expect(last.generatedOn).toBe('2027-07-16');
    expect(last.expiresOn).toBe('2027-07-17');
    expect(last.unusableShortWindow).toBe(true);
  });

  it('generates monthly crew consolation grants from crewStartMonth with M+1-01 start and M+2 end-of-month expiry', () => {
    const schedule = buildServiceSchedule(profile878.enlistmentDate, profile878.graduationDate);
    const grants = buildGrants(profile878, schedule, [], []);
    const crews = grants.filter((g) => g.kind === 'crew');

    expect(crews[0]).toMatchObject({
      id: 'crew:2026-06',
      crewMonth: '2026-06',
      totalDays: 1,
      usableFrom: '2026-07-01',
      requiresBlockStartOnOrAfter: '2026-07-01',
      expiresOn: '2026-08-31',
    });

    const dec26 = crews.find((c) => c.id === 'crew:2026-12');
    expect(dec26).toMatchObject({
      usableFrom: '2027-01-01',
      expiresOn: '2027-02-28',
    });

    const dec27 = crews.find((c) => c.id === 'crew:2027-12');
    expect(dec27).toMatchObject({
      usableFrom: '2028-01-01',
      expiresOn: '2028-01-19', // capped at dischargeDate
    });

    // When crewStartMonth is null, generate 0 crew grants
    const unsetCrews = buildGrants({ ...profile878, crewStartMonth: null }, schedule, [], []).filter(
      (g) => g.kind === 'crew',
    );
    expect(unsetCrews).toHaveLength(0);
  });

  it('computes mileage per-rank ordinals and marks only PFC/CPL step-6 as isSixthStep', () => {
    const schedule = buildServiceSchedule(profile878.enlistmentDate, profile878.graduationDate);
    const mileages = [
      { id: 'm2', convertedDate: '2026-12-20', createdAt: '2026-12-20T01:00:00Z' }, // PFC step 6 (2nd)
      { id: 'm1', convertedDate: '2026-09-10', createdAt: '2026-09-10T01:00:00Z' }, // PFC step 3 (1st)
      { id: 'm3', convertedDate: '2027-06-15', createdAt: '2027-06-15T01:00:00Z' }, // CPL step 6 (1st)
      { id: 'm4', convertedDate: '2027-12-10', createdAt: '2027-12-10T01:00:00Z' }, // SGT step 6 (NOT sixth-step exception)
    ];

    const mGrants = buildGrants(profile878, schedule, mileages, []).filter(
      (g) => g.kind === 'mileage',
    );
    const byId = Object.fromEntries(mGrants.map((g) => [g.id, g]));

    expect(byId['mileage:m1']).toMatchObject({
      rank: 'pfc',
      step: 3,
      rankOrdinal: 1,
      isSixthStep: false,
      label: '일병 1번째 마일리지',
      expiresOn: '2026-12-31',
    });
    expect(byId['mileage:m2']).toMatchObject({
      rank: 'pfc',
      step: 6,
      rankOrdinal: 2,
      isSixthStep: true,
      label: '일병 2번째 마일리지',
    });
    expect(byId['mileage:m3']).toMatchObject({
      rank: 'cpl',
      step: 6,
      rankOrdinal: 1,
      isSixthStep: true,
      label: '상병 1번째 마일리지',
    });
    expect(byId['mileage:m4']).toMatchObject({
      rank: 'sgt',
      step: 6,
      rankOrdinal: 1,
      isSixthStep: false,
      label: '병장 1번째 마일리지',
      expiresOn: '2028-01-19',
    });
  });

  it('generates annual pools with rank windows and custom grants with optional deadlines', () => {
    const schedule = buildServiceSchedule(profile878.enlistmentDate, profile878.graduationDate);
    const grants = buildGrants(profile878, schedule, [], [
      {
        id: 'c1',
        title: '특급전사 포상',
        category: 'reward',
        totalDays: 3,
        usableFrom: '2026-10-01',
        expiresOn: '2027-03-31',
        createdAt: '2026-10-01T00:00:00Z',
      },
    ]);
    const byId = Object.fromEntries(grants.map((g) => [g.id, g]));

    expect(byId['annual:pfc']).toMatchObject({
      totalDays: 10,
      usableFrom: '2026-04-20',
      expiresOn: '2026-12-31',
    });
    expect(byId['annual:cpl']).toMatchObject({
      totalDays: 8,
      usableFrom: '2027-01-01',
      expiresOn: '2027-06-30',
    });
    expect(byId['annual:sgt']).toMatchObject({
      totalDays: 10,
      usableFrom: '2027-07-01',
      expiresOn: '2028-01-19',
    });
    expect(byId['job:default']).toMatchObject({ totalDays: 2, expiresOn: '2028-01-19' });
    expect(byId['custom:c1']).toMatchObject({
      label: '특급전사 포상',
      totalDays: 3,
      usableFrom: '2026-10-01',
      expiresOn: '2027-03-31',
    });
  });

  it('generates 3-month visit_outing grants including discharge month and clamps window edges', () => {
    const schedule = buildServiceSchedule(profile878.enlistmentDate, profile878.graduationDate);
    const grants = buildGrants(
      { ...profile878, visitOutingStartMonth: '2026-06' },
      schedule,
      [],
      [],
    );
    const visits = grants.filter((g) => g.kind === 'visit_outing');
    expect(visits.length).toBeGreaterThanOrEqual(7);
    expect(visits[0]).toMatchObject({
      id: 'visit:2026-06',
      category: 'outing',
      label: '면회외출 1차 (6~8월)',
      totalDays: 1,
      usableFrom: '2026-06-01',
      expiresOn: '2026-08-31',
      unusableShortWindow: false,
    });
    const last = visits[visits.length - 1];
    expect(last.id).toBe('visit:2027-12');
    expect(last.usableFrom).toBe('2027-12-01');
    expect(last.expiresOn).toBe('2028-01-19');
    expect(last.label).toBe('면회외출 7차 (12~1월)');
    expect(last.unusableShortWindow).toBe(false);

    // Window starting before enlistment clamps usableFrom to enlistmentDate
    const preEnlist = buildGrants(
      { ...profile878, visitOutingStartMonth: '2026-03' },
      schedule,
      [],
      [],
    ).filter((g) => g.kind === 'visit_outing');
    expect(preEnlist[0]).toMatchObject({
      id: 'visit:2026-03',
      usableFrom: '2026-04-20',
      expiresOn: '2026-05-31',
    });

    // Mistyped early start month (2020-01) fast-forwards and does not drop later windows
    const earlyMistyped = buildGrants(
      { ...profile878, visitOutingStartMonth: '2020-01' },
      schedule,
      [],
      [],
    ).filter((g) => g.kind === 'visit_outing');
    expect(earlyMistyped.some((v) => v.id === 'visit:2028-01')).toBe(true);
    expect(earlyMistyped[0].id).toBe('visit:2026-04');
  });
});
