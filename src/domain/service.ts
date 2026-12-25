import {
  addDays,
  addMonthsClamped,
  addMonthsToYearMonth,
  diffDays,
  getMonthDiff,
  monthStartDate,
  parseISODateUTC,
  toYearMonth,
} from './date';
import type { ISODate, LeaveBlock, Rank, RankInfo, ServiceSchedule, ServiceStats } from './types';

export const RANK_LABELS: Record<Rank, string> = {
  pvt: '이병',
  pfc: '일병',
  cpl: '상병',
  sgt: '병장',
};

export function buildServiceSchedule(
  enlistmentDate: ISODate,
  graduationDate: ISODate,
): ServiceSchedule {
  const { day } = parseISODateUTC(enlistmentDate);
  const baseRankDate =
    day === 1
      ? enlistmentDate
      : monthStartDate(addMonthsToYearMonth(toYearMonth(enlistmentDate), 1));

  const pfcDate = addMonthsClamped(baseRankDate, 2);
  const cplDate = addMonthsClamped(pfcDate, 6);
  const sgtDate = addMonthsClamped(cplDate, 6);
  const dischargeDate = addDays(addMonthsClamped(enlistmentDate, 21), -1);
  const totalServiceDays = diffDays(enlistmentDate, dischargeDate) + 1;

  return {
    enlistmentDate,
    graduationDate,
    baseRankDate,
    pfcDate,
    cplDate,
    sgtDate,
    dischargeDate,
    totalServiceDays,
  };
}

export function getRankInfo(date: ISODate, schedule: ServiceSchedule): RankInfo {
  const { enlistmentDate, baseRankDate, pfcDate, cplDate, sgtDate, dischargeDate } = schedule;

  if (date < enlistmentDate) {
    return {
      rank: 'pvt',
      rankLabel: '이병',
      step: 0,
      displayLabel: '입대 전',
      rankStart: enlistmentDate,
      rankEnd: addDays(pfcDate, -1),
    };
  }

  if (date < pfcDate) {
    const step = date < baseRankDate ? 0 : Math.max(1, getMonthDiff(toYearMonth(baseRankDate), toYearMonth(date)) + 1);
    return {
      rank: 'pvt',
      rankLabel: '이병',
      step,
      displayLabel: step === 0 ? '이병 (훈련/대기)' : `이병 ${step}호봉`,
      rankStart: enlistmentDate,
      rankEnd: addDays(pfcDate, -1),
    };
  }

  if (date < cplDate) {
    const step = Math.min(6, Math.max(1, getMonthDiff(toYearMonth(pfcDate), toYearMonth(date)) + 1));
    return {
      rank: 'pfc',
      rankLabel: '일병',
      step,
      displayLabel: `일병 ${step}호봉`,
      rankStart: pfcDate,
      rankEnd: addDays(cplDate, -1),
    };
  }

  if (date < sgtDate) {
    const step = Math.min(6, Math.max(1, getMonthDiff(toYearMonth(cplDate), toYearMonth(date)) + 1));
    return {
      rank: 'cpl',
      rankLabel: '상병',
      step,
      displayLabel: `상병 ${step}호봉`,
      rankStart: cplDate,
      rankEnd: addDays(sgtDate, -1),
    };
  }

  const rawStep = Math.max(1, getMonthDiff(toYearMonth(sgtDate), toYearMonth(date)) + 1);
  return {
    rank: 'sgt',
    rankLabel: '병장',
    step: rawStep,
    displayLabel: date > dischargeDate ? '전역' : `병장 ${rawStep}호봉`,
    rankStart: sgtDate,
    rankEnd: dischargeDate,
  };
}

export function getMilitaryClock(progressPct: number): string {
  const clamped = Math.max(0, Math.min(100, progressPct));
  const totalMinutes = Math.floor((clamped / 100) * 24 * 60);
  const hours = Math.min(23, Math.floor(totalMinutes / 60));
  const minutes = totalMinutes % 60;
  if (clamped >= 100) return '24:00';
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function getServiceStats(
  schedule: ServiceSchedule,
  referenceDate: ISODate,
  absenceBlocks: LeaveBlock[],
  totalLeaveDays: number,
): ServiceStats {
  const rankInfo = getRankInfo(referenceDate, schedule);
  const rawElapsed = diffDays(schedule.enlistmentDate, referenceDate) + 1;
  const elapsedDays = Math.max(0, Math.min(schedule.totalServiceDays, rawElapsed));
  const remainingDays = Math.max(0, diffDays(referenceDate, schedule.dischargeDate));
  const progressPct =
    schedule.totalServiceDays > 0 ? (elapsedDays / schedule.totalServiceDays) * 100 : 0;

  const upcoming = absenceBlocks.find((b) => b.startDate >= referenceDate) ?? null;

  return {
    referenceDate,
    rankInfo,
    totalServiceDays: schedule.totalServiceDays,
    elapsedDays,
    remainingDays,
    progressPct,
    militaryClock: getMilitaryClock(progressPct),
    totalLeaveDays,
    actualWorkDays: Math.max(0, schedule.totalServiceDays - totalLeaveDays),
    nextTripStart: upcoming ? upcoming.startDate : null,
    nextTripDDay: upcoming ? diffDays(referenceDate, upcoming.startDate) : null,
  };
}
