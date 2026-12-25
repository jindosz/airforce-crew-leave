import {
  addDays,
  addMonthsToYearMonth,
  diffDays,
  getMonthDiff,
  isValidYearMonth,
  maxDate,
  minDate,
  monthEndDate,
  monthStartDate,
  toYearMonth,
} from './date';
import { hasWeekendOrHolidayInRange } from './holidays';
import { getRankInfo, RANK_LABELS } from './service';
import type {
  ComputedGrant,
  CustomGrantEntry,
  MileageEntry,
  Profile,
  Rank,
  ServiceSchedule,
} from './types';

export function buildGrants(
  profile: Profile,
  schedule: ServiceSchedule,
  mileages: MileageEntry[],
  customGrants: CustomGrantEntry[],
): ComputedGrant[] {
  const grants: ComputedGrant[] = [];

  // 1. Rank-bound annual pools (no carryover)
  grants.push({
    id: 'annual:pfc',
    kind: 'annual',
    category: 'annual_pfc',
    label: '일병 연가',
    totalDays: profile.annualQuotas.pfc,
    usableFrom: schedule.enlistmentDate,
    expiresOn: addDays(schedule.cplDate, -1),
    rank: 'pfc',
  });
  grants.push({
    id: 'annual:cpl',
    kind: 'annual',
    category: 'annual_cpl',
    label: '상병 연가',
    totalDays: profile.annualQuotas.cpl,
    usableFrom: schedule.cplDate,
    expiresOn: addDays(schedule.sgtDate, -1),
    rank: 'cpl',
  });
  grants.push({
    id: 'annual:sgt',
    kind: 'annual',
    category: 'annual_sgt',
    label: '병장 연가',
    totalDays: profile.annualQuotas.sgt,
    usableFrom: schedule.sgtDate,
    expiresOn: schedule.dischargeDate,
    rank: 'sgt',
  });

  // 2. Job-seeking leave
  grants.push({
    id: 'job:default',
    kind: 'job',
    category: 'job',
    label: '구직 휴가',
    totalDays: profile.annualQuotas.job,
    usableFrom: schedule.enlistmentDate,
    expiresOn: schedule.dischargeDate,
  });

  // 3. Performance leave cycles (every 42 days from graduationDate, 3 days each)
  for (let k = 1; k <= 30; k += 1) {
    const start = addDays(schedule.graduationDate, 42 * k);
    if (start > schedule.dischargeDate) break;
    const nextStart = addDays(schedule.graduationDate, 42 * (k + 1));
    const expiresOn = minDate(schedule.dischargeDate, addDays(nextStart, -1));
    const windowDays = diffDays(start, expiresOn) + 1;
    grants.push({
      id: `perf:${k}`,
      kind: 'performance',
      category: 'performance',
      label: `성과제 ${k}차`,
      totalDays: 3,
      generatedOn: start,
      usableFrom: start,
      expiresOn,
      cycleIndex: k,
      unusableShortWindow: windowDays < 3,
    });
  }

  // 4. Crew consolation leave (monthly from user-selected crewStartMonth)
  if (profile.crewStartMonth && isValidYearMonth(profile.crewStartMonth)) {
    const dischargeYM = toYearMonth(schedule.dischargeDate);
    let currentYM = profile.crewStartMonth;
    let guard = 0;
    while (currentYM < dischargeYM && guard < 48) {
      guard += 1;
      const usableFrom = monthStartDate(addMonthsToYearMonth(currentYM, 1));
      if (usableFrom > schedule.dischargeDate) break;
      const rawExpiry = monthEndDate(addMonthsToYearMonth(currentYM, 2));
      const expiresOn = minDate(rawExpiry, schedule.dischargeDate);
      const [, mStr] = currentYM.split('-');
      grants.push({
        id: `crew:${currentYM}`,
        kind: 'crew',
        category: 'consolation',
        label: `${Number(mStr)}월 크루위로`,
        totalDays: 1,
        generatedOn: monthStartDate(currentYM),
        usableFrom,
        requiresBlockStartOnOrAfter: usableFrom,
        expiresOn,
        crewMonth: currentYM,
      });
      currentYM = addMonthsToYearMonth(currentYM, 1);
    }
  }

  // 4b. Family-visit outing (1 day every 3 months from user-selected visitOutingStartMonth)
  if (profile.visitOutingStartMonth && isValidYearMonth(profile.visitOutingStartMonth)) {
    const enlistYM = toYearMonth(schedule.enlistmentDate);
    const dischargeYM = toYearMonth(schedule.dischargeDate);
    let currentYM = profile.visitOutingStartMonth;
    // Fast-forward in 3-month steps when start month is far before enlistment (e.g. mistyped year)
    const monthsBehind = getMonthDiff(currentYM, enlistYM);
    if (monthsBehind > 2) {
      const skipCycles = Math.floor((monthsBehind - 2) / 3);
      if (skipCycles > 0) {
        currentYM = addMonthsToYearMonth(currentYM, skipCycles * 3);
      }
    }
    let cycleIndex = 0;
    let guard = 0;
    while (currentYM <= dischargeYM && guard < 20) {
      guard += 1;
      const rawStart = monthStartDate(currentYM);
      const rawEnd = monthEndDate(addMonthsToYearMonth(currentYM, 2));
      const expiresOn = minDate(rawEnd, schedule.dischargeDate);
      if (expiresOn >= schedule.enlistmentDate) {
        const usableFrom = maxDate(rawStart, schedule.enlistmentDate);
        if (usableFrom <= expiresOn) {
          cycleIndex += 1;
          const startM = Number(currentYM.slice(5, 7));
          const endM = Number(expiresOn.slice(5, 7));
          const monthSpanText = startM === endM ? `${startM}월` : `${startM}~${endM}월`;
          const hasEligible = hasWeekendOrHolidayInRange(usableFrom, expiresOn);
          grants.push({
            id: `visit:${currentYM}`,
            kind: 'visit_outing',
            category: 'outing',
            label: `면회외출 ${cycleIndex}차 (${monthSpanText})`,
            totalDays: 1,
            generatedOn: usableFrom,
            usableFrom,
            expiresOn,
            cycleIndex,
            unusableShortWindow: !hasEligible,
          });
        }
      }
      currentYM = addMonthsToYearMonth(currentYM, 3);
    }
  }

  // 5. Mileage reward grants (1 day each, per-rank ordinal)
  const sortedMileages = [...mileages].sort((a, b) => {
    if (a.convertedDate !== b.convertedDate) return a.convertedDate < b.convertedDate ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const rankCounters: Record<Rank, number> = { pvt: 0, pfc: 0, cpl: 0, sgt: 0 };
  for (const m of sortedMileages) {
    const info = getRankInfo(m.convertedDate, schedule);
    rankCounters[info.rank] += 1;
    const rankOrdinal = rankCounters[info.rank];
    const isSixthStep = (info.rank === 'pfc' || info.rank === 'cpl') && info.step === 6;
    grants.push({
      id: `mileage:${m.id}`,
      kind: 'mileage',
      category: 'reward',
      label: `${RANK_LABELS[info.rank]} ${rankOrdinal}번째 마일리지`,
      totalDays: 1,
      generatedOn: m.convertedDate,
      usableFrom: m.convertedDate,
      expiresOn: isSixthStep ? undefined : info.rankEnd,
      rank: info.rank,
      step: info.step,
      rankOrdinal,
      isSixthStep,
      memo: m.memo,
    });
  }

  // 6. Custom user-added grants
  for (const c of customGrants) {
    const expiresOn = c.expiresOn ? minDate(c.expiresOn, schedule.dischargeDate) : undefined;
    grants.push({
      id: `custom:${c.id}`,
      kind: 'custom',
      category: c.category,
      label: c.title,
      totalDays: Math.max(1, Math.floor(c.totalDays)),
      usableFrom: c.usableFrom,
      expiresOn,
      memo: c.memo,
    });
  }

  return grants;
}
