import { allocateDayEntries } from './allocate';
import { buildLeaveBlocks, findEnclosingBlock } from './blocks';
import { addDays, diffDays, formatShortDate, maxDate } from './date';
import { buildGrants } from './grants';
import {
  getKoreanHolidayName,
  hasWeekendOrHolidayInRange,
  isWeekendOrHoliday,
  lastWeekendOrHolidayInRange,
} from './holidays';
import { buildServiceSchedule } from './service';
import type {
  ComputedGrant,
  GrantStatus,
  GrantSummary,
  ISODate,
  LeaveBlock,
  LeaveWarning,
  PlannerState,
  ValidationResult,
} from './types';

export const IMMINENT_THRESHOLD_DAYS = 14;

function isConsecutive(dates: ISODate[]): boolean {
  for (let i = 1; i < dates.length; i += 1) {
    if (diffDays(dates[i - 1], dates[i]) !== 1) return false;
  }
  return true;
}

function getNextRankStart(grant: ComputedGrant, pfcDate: ISODate, cplDate: ISODate, sgtDate: ISODate): ISODate | null {
  if (grant.rank === 'pvt') return pfcDate;
  if (grant.rank === 'pfc') return cplDate;
  if (grant.rank === 'cpl') return sgtDate;
  return null;
}

function getRankEnd(grant: ComputedGrant, pfcDate: ISODate, cplDate: ISODate, sgtDate: ISODate, dischargeDate: ISODate): ISODate {
  if (grant.rank === 'pvt') return addDays(pfcDate, -1);
  if (grant.rank === 'pfc') return addDays(cplDate, -1);
  if (grant.rank === 'cpl') return addDays(sgtDate, -1);
  return dischargeDate;
}

export function validatePlan(state: PlannerState, referenceDate: ISODate): ValidationResult {
  const schedule = buildServiceSchedule(
    state.profile.enlistmentDate,
    state.profile.graduationDate,
  );
  const { absenceBlocks, regularVacationBlocks } = buildLeaveBlocks(state.dayEntries);
  const grants = buildGrants(state.profile, schedule, state.mileages, state.customGrants);
  const allocation = allocateDayEntries(state.dayEntries, grants);
  const warnings: LeaveWarning[] = [];
  const summaries: GrantSummary[] = [];
  const summaryMap: Record<string, GrantSummary> = {};
  const imminentCutoff = addDays(referenceDate, IMMINENT_THRESHOLD_DAYS);

  // Crew start unset info
  if (!state.profile.crewStartMonth) {
    warnings.push({
      id: 'crew:start-unset',
      severity: 'info',
      code: 'crew_start_unset',
      title: '첫 크루 위로 시작 월 미설정',
      message: '설정에서 첫 크루 위로 월을 지정하면 매달 1일씩 자동 생성되고 짤림을 감지합니다.',
    });
  }

  // Visit outing start unset info
  if (!state.profile.visitOutingStartMonth) {
    warnings.push({
      id: 'visit:start-unset',
      severity: 'info',
      code: 'visit_start_unset',
      title: '첫 면회외출 시작 월 미설정',
      message: '설정에서 첫 면회외출 시작 월을 지정하면 3개월마다 1일씩 자동 생성되고 짤림을 감지합니다.',
    });
  }

  // Out-of-service dates and plain weekday-only outing check
  const weekendPlainOutingDates: ISODate[] = [];
  const sortedEntries = Object.values(state.dayEntries).sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  for (const entry of sortedEntries) {
    if (entry.date < schedule.enlistmentDate || entry.date > schedule.dischargeDate) {
      warnings.push({
        id: `oos:${entry.date}`,
        severity: 'error',
        code: 'out_of_service',
        title: '복무 기간 외 일정',
        message: `${entry.date}은 입대일(${schedule.enlistmentDate})~전역일(${schedule.dischargeDate}) 범위를 벗어났습니다.`,
        date: entry.date,
      });
    }
    if (entry.category === 'outing' && !entry.grantId && isWeekendOrHoliday(entry.date)) {
      weekendPlainOutingDates.push(entry.date);
      const holidayName = getKoreanHolidayName(entry.date);
      warnings.push({
        id: `outing-non-weekday:${entry.date}`,
        severity: 'error',
        code: 'outing_non_weekday',
        title: '일반 외출 주말·공휴일 사용 불가',
        message: `${entry.date}은 ${holidayName ? `공휴일(${holidayName})` : '주말'}입니다. 일반 외출은 평일에만 가능하며, 주말·공휴일은 면회외출로 연결해 주세요.`,
        date: entry.date,
      });
    }
  }

  // Orphan grant links (never auto-deleted)
  for (const orphan of allocation.orphanLinks) {
    warnings.push({
      id: `orphan:${orphan.date}:${orphan.grantId}`,
      severity: 'error',
      code: 'orphan_grant',
      title: '연결된 휴가 항목 없음',
      message: `${orphan.date}에 연결된 휴가(${orphan.grantId})가 기수/설정 변경 또는 삭제로 존재하지 않습니다. 다시 연결해 주세요.`,
      grantId: orphan.grantId,
      date: orphan.date,
    });
  }

  // Unmatched performance dates (e.g. before first cycle or inside final <3d window)
  if (allocation.unlinkedPerformanceDates.length > 0) {
    warnings.push({
      id: `perf-unmatched:${allocation.unlinkedPerformanceDates[0]}`,
      severity: 'error',
      code: 'perf_unmatched',
      title: `매칭되지 않은 성과제 ${allocation.unlinkedPerformanceDates.length}일`,
      message: `배치된 성과제 날짜(${allocation.unlinkedPerformanceDates.map(formatShortDate).join(', ')})에 해당하는 유효한 성과제 회차가 없습니다.`,
      date: allocation.unlinkedPerformanceDates[0],
      dates: allocation.unlinkedPerformanceDates,
    });
  }

  // Unlinked Predy-imported reward / consolation days
  if (allocation.unlinkedRewardDates.length > 0) {
    warnings.push({
      id: 'unlinked:reward',
      severity: 'warning',
      code: 'unlinked_reward',
      title: `미연결 포상 휴가 ${allocation.unlinkedRewardDates.length}일`,
      message: '마일리지 변환일 또는 기타 포상 휴가로 연결하면 계급별 차수와 짤림 기한이 정확히 계산됩니다.',
      date: allocation.unlinkedRewardDates[0],
      dates: allocation.unlinkedRewardDates,
    });
  }
  if (allocation.unlinkedConsolationDates.length > 0) {
    warnings.push({
      id: 'unlinked:consolation',
      severity: 'warning',
      code: 'unlinked_consolation',
      title: `미연결 위로 휴가 ${allocation.unlinkedConsolationDates.length}일`,
      message: '크루 위로휴가(월별) 또는 기타 위로휴가로 연결하면 출영일·소멸 기한이 정확히 검증됩니다.',
      date: allocation.unlinkedConsolationDates[0],
      dates: allocation.unlinkedConsolationDates,
    });
  }

  // Per-grant validation
  for (const grant of grants) {
    const assignedDates = allocation.grantAssignments[grant.id] ?? [];
    const usedDays = assignedDates.length;
    const remainingDays = Math.max(0, grant.totalDays - usedDays);
    let hasError = false;
    let status: GrantStatus = 'available';
    let nextRankFirstBlock: LeaveBlock | null | undefined;
    let effectiveDeadline: ISODate | null | undefined = grant.expiresOn ?? null;
    let statusNote: string | undefined;

    if (grant.kind === 'performance') {
      if (grant.unusableShortWindow) {
        if (usedDays > 0) {
          status = 'invalid';
          statusNote = '전역 직전 3일 미만 구간에 배정됨';
          warnings.push({
            id: `perf-short-used:${grant.id}`,
            severity: 'error',
            code: 'perf_window',
            title: `${grant.label} 사용 불가 회차에 배정됨`,
            message: `${grant.usableFrom} ~ ${grant.expiresOn} 구간은 3일 미만이라 연속 3일 성과제를 사용할 수 없습니다.`,
            grantId: grant.id,
            date: assignedDates[0],
            dates: assignedDates,
          });
        } else {
          status = 'unusable_short_window';
          statusNote = '전역 직전 3일 미만 구간';
          warnings.push({
            id: `perf-short:${grant.id}`,
            severity: 'info',
            code: 'perf_short_window',
            title: `${grant.label} 사용 불가 (기간 부족)`,
            message: `${grant.usableFrom} ~ ${grant.expiresOn} 구간이 3일 미만이라 연속 3일 성과제를 사용할 수 없습니다.`,
            grantId: grant.id,
            date: grant.usableFrom,
          });
        }
      } else {
        if (usedDays > 0 && usedDays !== 3) {
          hasError = true;
          warnings.push({
            id: `perf-split:${grant.id}`,
            severity: 'error',
            code: usedDays > 3 ? 'perf_quota' : 'perf_split',
            title: `${grant.label} ${usedDays > 3 ? '일수 초과' : '3일 연속 위반'}`,
            message: `${grant.label}는 반드시 3일 통째로 연속 사용해야 합니다. (현재 ${usedDays}일 배정)`,
            grantId: grant.id,
            date: assignedDates[0],
            dates: assignedDates,
          });
        } else if (usedDays === 3 && !isConsecutive(assignedDates)) {
          hasError = true;
          warnings.push({
            id: `perf-nonconsec:${grant.id}`,
            severity: 'error',
            code: 'perf_split',
            title: `${grant.label} 3일 연속 위반`,
            message: `${grant.label} 배정일이 연속되지 않습니다 (${assignedDates.join(', ')}).`,
            grantId: grant.id,
            date: assignedDates[0],
            dates: assignedDates,
          });
        }

        const outOfWindow = assignedDates.filter(
          (d) => (grant.usableFrom && d < grant.usableFrom) || (grant.expiresOn && d > grant.expiresOn),
        );
        if (outOfWindow.length > 0) {
          hasError = true;
          warnings.push({
            id: `perf-win:${grant.id}`,
            severity: 'error',
            code: 'perf_window',
            title: `${grant.label} 기한 초과/위반 (짤림)`,
            message: `${grant.label} 3일 전체가 ${grant.usableFrom} ~ ${grant.expiresOn} 안에 끝나야 합니다. (위반: ${outOfWindow.map(formatShortDate).join(', ')})`,
            grantId: grant.id,
            date: outOfWindow[0],
            dates: outOfWindow,
          });
        }

        if (hasError) {
          status = 'invalid';
        } else if (usedDays === 3) {
          status = assignedDates[2] < referenceDate ? 'used' : 'assigned';
        } else if (grant.expiresOn && grant.expiresOn < referenceDate) {
          status = 'expired';
          warnings.push({
            id: `perf-exp:${grant.id}`,
            severity: 'error',
            code: 'perf_expired',
            title: `${grant.label} 소멸됨`,
            message: `${grant.expiresOn}까지 3일 연속 미사용으로 짤렸습니다.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        } else if (grant.expiresOn && diffDays(referenceDate, grant.expiresOn) + 1 < 3) {
          status = 'expired';
          warnings.push({
            id: `perf-exp-short:${grant.id}`,
            severity: 'error',
            code: 'perf_expired',
            title: `${grant.label} 사용 불가 (잔여 3일 미만)`,
            message: `마감(${grant.expiresOn})까지 3일 연속 배치할 수 있는 날짜가 부족해 소멸됩니다.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        } else if (grant.expiresOn && grant.expiresOn <= imminentCutoff) {
          status = 'imminent';
          const dLeft = diffDays(referenceDate, grant.expiresOn);
          warnings.push({
            id: `perf-imm:${grant.id}`,
            severity: 'warning',
            code: 'perf_imminent',
            title: `${grant.label} 짤림 임박 (D-${dLeft})`,
            message: `${grant.expiresOn} 안에 3일 전부 종료되도록 배치하세요.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        } else {
          status = 'available';
          warnings.push({
            id: `perf-un:${grant.id}`,
            severity: 'info',
            code: 'perf_unassigned',
            title: `${grant.label} 미배정`,
            message: `${grant.usableFrom} ~ ${grant.expiresOn} 기간에 3일 연속 배치 예정.`,
            grantId: grant.id,
            date: grant.usableFrom,
          });
        }
      }
    } else if (grant.kind === 'crew') {
      if (usedDays > grant.totalDays) {
        hasError = true;
        warnings.push({
          id: `crew-quota:${grant.id}`,
          severity: 'error',
          code: 'crew_quota',
          title: `${grant.label} 일수 초과`,
          message: `크루 위로는 1일만 사용할 수 있습니다. (현재 ${usedDays}일 배정)`,
          grantId: grant.id,
          date: assignedDates[0],
          dates: assignedDates,
        });
      }

      for (const d of assignedDates) {
        const block = findEnclosingBlock(d, absenceBlocks);
        if (grant.requiresBlockStartOnOrAfter && block && block.startDate < grant.requiresBlockStartOnOrAfter) {
          hasError = true;
          warnings.push({
            id: `crew-start:${grant.id}:${d}`,
            severity: 'error',
            code: 'crew_block_start',
            title: `${grant.label} 출영일 위반 (짤림)`,
            message: `${grant.label}는 ${grant.requiresBlockStartOnOrAfter} 이후 출영부터 사용 가능합니다. (현재 출영일: ${block.startDate})`,
            grantId: grant.id,
            date: d,
            dates: block.dates,
          });
        }
        if (grant.expiresOn && d > grant.expiresOn) {
          hasError = true;
          warnings.push({
            id: `crew-win:${grant.id}:${d}`,
            severity: 'error',
            code: 'crew_window',
            title: `${grant.label} 만료일 초과 (짤림)`,
            message: `${grant.label}는 ${grant.expiresOn}까지 사용 가능합니다. (배정일: ${d})`,
            grantId: grant.id,
            date: d,
          });
        }
      }

      if (hasError) {
        status = 'invalid';
      } else if (remainingDays === 0) {
        status = assignedDates[usedDays - 1] < referenceDate ? 'used' : 'assigned';
      } else if (grant.expiresOn && grant.expiresOn < referenceDate) {
        status = 'expired';
        warnings.push({
          id: `crew-exp:${grant.id}`,
          severity: 'error',
          code: 'crew_expired',
          title: `${grant.label} 소멸됨`,
          message: `사용 기한(${grant.expiresOn})이 지나 짤렸습니다.`,
          grantId: grant.id,
          date: grant.expiresOn,
        });
      } else if (grant.expiresOn && grant.expiresOn <= imminentCutoff) {
        status = 'imminent';
        const dLeft = diffDays(referenceDate, grant.expiresOn);
        warnings.push({
          id: `crew-imm:${grant.id}`,
          severity: 'warning',
          code: 'crew_imminent',
          title: `${grant.label} 짤림 임박 (D-${dLeft})`,
          message: `${grant.requiresBlockStartOnOrAfter} 출영 ~ ${grant.expiresOn} 안에 배치하세요.`,
          grantId: grant.id,
          date: grant.expiresOn,
        });
      } else {
        status = 'available';
        warnings.push({
          id: `crew-un:${grant.id}`,
          severity: 'info',
          code: 'crew_unassigned',
          title: `${grant.label} 미배정`,
          message: `${grant.requiresBlockStartOnOrAfter} 출영 ~ ${grant.expiresOn} 사용 가능.`,
          grantId: grant.id,
          date: grant.usableFrom,
        });
      }
    } else if (grant.kind === 'visit_outing') {
      if (grant.unusableShortWindow) {
        if (usedDays > 0) {
          status = 'invalid';
          statusNote = '사용 가능한 주말·공휴일 없음';
          warnings.push({
            id: `visit-short-used:${grant.id}`,
            severity: 'error',
            code: 'visit_window',
            title: `${grant.label} 사용 불가 기간에 배정됨`,
            message: `${grant.usableFrom} ~ ${grant.expiresOn} 구간에는 사용 가능한 주말·공휴일이 없습니다.`,
            grantId: grant.id,
            date: assignedDates[0],
            dates: assignedDates,
          });
        } else {
          status = 'unusable_short_window';
          statusNote = '주말·공휴일 없음';
          warnings.push({
            id: `visit-short:${grant.id}`,
            severity: 'info',
            code: 'visit_short_window',
            title: `${grant.label} 사용 불가 (주말·공휴일 없음)`,
            message: `${grant.usableFrom} ~ ${grant.expiresOn} 기간에 주말·공휴일이 없어 사용할 수 없습니다.`,
            grantId: grant.id,
            date: grant.usableFrom,
          });
        }
      } else {
        const lastEligible =
          grant.usableFrom && grant.expiresOn
            ? lastWeekendOrHolidayInRange(grant.usableFrom, grant.expiresOn)
            : null;
        effectiveDeadline = lastEligible ?? grant.expiresOn ?? null;

        if (usedDays > grant.totalDays) {
          hasError = true;
          warnings.push({
            id: `visit-quota:${grant.id}`,
            severity: 'error',
            code: 'visit_quota',
            title: `${grant.label} 일수 초과`,
            message: `면회외출은 3개월당 1일만 사용할 수 있습니다. (현재 ${usedDays}일 배정)`,
            grantId: grant.id,
            date: assignedDates[0],
            dates: assignedDates,
          });
        }

        const outDates = assignedDates.filter(
          (d) => (grant.usableFrom && d < grant.usableFrom) || (grant.expiresOn && d > grant.expiresOn),
        );
        if (outDates.length > 0) {
          hasError = true;
          warnings.push({
            id: `visit-win:${grant.id}`,
            severity: 'error',
            code: 'visit_window',
            title: `${grant.label} 사용 기간 위반 (짤림)`,
            message: `${grant.label}는 ${grant.usableFrom} ~ ${grant.expiresOn} 안에 사용해야 합니다. (위반: ${outDates.map(formatShortDate).join(', ')})`,
            grantId: grant.id,
            date: outDates[0],
            dates: outDates,
          });
        }

        const weekdayDates = assignedDates.filter((d) => !isWeekendOrHoliday(d));
        if (weekdayDates.length > 0) {
          hasError = true;
          warnings.push({
            id: `visit-weekday:${grant.id}`,
            severity: 'error',
            code: 'visit_non_holiday',
            title: `${grant.label} 주말·공휴일 위반`,
            message: `면회외출은 주말·공휴일에만 사용할 수 있습니다. (평일 배정: ${weekdayDates.map(formatShortDate).join(', ')})`,
            grantId: grant.id,
            date: weekdayDates[0],
            dates: weekdayDates,
          });
        }

        const remainingStart = maxDate(referenceDate, grant.usableFrom ?? referenceDate);
        const noEligibleRemaining =
          grant.expiresOn !== undefined &&
          (grant.expiresOn < referenceDate ||
            !hasWeekendOrHolidayInRange(remainingStart, grant.expiresOn));

        if (hasError) {
          status = 'invalid';
        } else if (remainingDays === 0) {
          status = assignedDates[usedDays - 1] < referenceDate ? 'used' : 'assigned';
        } else if (noEligibleRemaining) {
          status = 'expired';
          warnings.push({
            id: `visit-exp:${grant.id}`,
            severity: 'error',
            code: 'visit_expired',
            title: `${grant.label} 소멸됨`,
            message:
              grant.expiresOn && grant.expiresOn < referenceDate
                ? `사용 기한(${grant.expiresOn})이 지나 짤렸습니다.`
                : `기한(${grant.expiresOn})까지 남은 주말·공휴일이 없어 소멸됩니다.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        } else if (effectiveDeadline && effectiveDeadline <= imminentCutoff) {
          status = 'imminent';
          const dLeft = diffDays(referenceDate, effectiveDeadline);
          warnings.push({
            id: `visit-imm:${grant.id}`,
            severity: 'warning',
            code: 'visit_imminent',
            title: `${grant.label} 짤림 임박 (D-${dLeft})`,
            message: `마지막 사용 가능일(${effectiveDeadline})까지 주말·공휴일에 배치하세요.`,
            grantId: grant.id,
            date: effectiveDeadline,
          });
        } else {
          status = 'available';
          warnings.push({
            id: `visit-un:${grant.id}`,
            severity: 'info',
            code: 'visit_unassigned',
            title: `${grant.label} 미배정`,
            message: `${grant.usableFrom} ~ ${grant.expiresOn} 주말·공휴일 사용 가능.`,
            grantId: grant.id,
            date: grant.usableFrom,
          });
        }
      }
    } else if (grant.kind === 'annual') {
      if (usedDays > grant.totalDays) {
        hasError = true;
        warnings.push({
          id: `annual-quota:${grant.id}`,
          severity: 'error',
          code: 'annual_quota',
          title: `${grant.label} 일수 초과`,
          message: `총 ${grant.totalDays}일 중 ${usedDays}일이 배정되었습니다.`,
          grantId: grant.id,
          date: assignedDates[assignedDates.length - 1],
          dates: assignedDates,
        });
      }

      const outDates = assignedDates.filter(
        (d) => (grant.usableFrom && d < grant.usableFrom) || (grant.expiresOn && d > grant.expiresOn),
      );
      if (outDates.length > 0) {
        hasError = true;
        warnings.push({
          id: `annual-win:${grant.id}`,
          severity: 'error',
          code: 'annual_window',
          title: `${grant.label} 계급 기간 위반 (이월 불가)`,
          message: `${grant.label}는 ${grant.usableFrom} ~ ${grant.expiresOn} 안에 써야 합니다. (위반: ${outDates.map(formatShortDate).join(', ')})`,
          grantId: grant.id,
          date: outDates[0],
          dates: outDates,
        });
      }

      if (remainingDays > 0 && grant.expiresOn) {
        if (grant.expiresOn < referenceDate) {
          hasError = true;
          status = 'expired';
          warnings.push({
            id: `annual-exp:${grant.id}`,
            severity: 'error',
            code: 'annual_expired',
            title: `${grant.label} ${remainingDays}일 소멸 (이월 불가)`,
            message: `${grant.expiresOn}까지 사용하지 못한 ${remainingDays}일은 진급 후 이월되지 않습니다.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        } else if (grant.expiresOn <= imminentCutoff) {
          status = 'imminent';
          const dLeft = diffDays(referenceDate, grant.expiresOn);
          warnings.push({
            id: `annual-imm:${grant.id}`,
            severity: 'warning',
            code: 'annual_imminent',
            title: `${grant.label} ${remainingDays}일 마감 임박 (D-${dLeft})`,
            message: `${grant.expiresOn}까지 미소진 시 이월 없이 짤립니다.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        } else {
          warnings.push({
            id: `annual-un:${grant.id}`,
            severity: 'info',
            code: 'annual_unassigned',
            title: `${grant.label} 잔여 ${remainingDays}일`,
            message: `${grant.expiresOn}까지 소진 필요 (이월 불가).`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        }
      } else if (!hasError) {
        status = usedDays > 0 && assignedDates[usedDays - 1] < referenceDate ? 'used' : 'assigned';
      }
      if (hasError && status !== 'expired') status = 'invalid';
    } else if (grant.kind === 'mileage') {
      const rankEnd = getRankEnd(
        grant,
        schedule.pfcDate,
        schedule.cplDate,
        schedule.sgtDate,
        schedule.dischargeDate,
      );
      const nextRankStart = getNextRankStart(
        grant,
        schedule.pfcDate,
        schedule.cplDate,
        schedule.sgtDate,
      );

      if (usedDays > grant.totalDays) {
        hasError = true;
        warnings.push({
          id: `mil-quota:${grant.id}`,
          severity: 'error',
          code: 'mileage_quota',
          title: `${grant.label} 중복 배정`,
          message: `마일리지 휴가는 1일만 배정 가능합니다. (현재 ${usedDays}일)`,
          grantId: grant.id,
          date: assignedDates[0],
          dates: assignedDates,
        });
      }

      if (grant.isSixthStep && nextRankStart) {
        nextRankFirstBlock =
          regularVacationBlocks.find((b) => b.startDate >= nextRankStart) ?? null;
        effectiveDeadline = nextRankFirstBlock ? nextRankFirstBlock.endDate : null;
        const straddlingBlock =
          absenceBlocks.find((b) => b.startDate < nextRankStart && b.endDate >= nextRankStart) ??
          null;

        if (usedDays > 0) {
          for (const d of assignedDates) {
            if (grant.usableFrom && d < grant.usableFrom) {
              hasError = true;
              warnings.push({
                id: `mil-early:${grant.id}:${d}`,
                severity: 'error',
                code: 'mileage_window',
                title: `${grant.label} 변환일 이전 배치`,
                message: `변환일(${grant.usableFrom}) 이후부터 사용 가능합니다.`,
                grantId: grant.id,
                date: d,
              });
              continue;
            }
            const inRank = d <= rankEnd;
            const inStraddle = straddlingBlock ? d >= straddlingBlock.startDate && d <= straddlingBlock.endDate : false;
            const inNextFirst = nextRankFirstBlock
              ? d >= nextRankFirstBlock.startDate && d <= nextRankFirstBlock.endDate
              : false;
            if (!inRank && !inStraddle && !inNextFirst) {
              hasError = true;
              const isMissed = Boolean(nextRankFirstBlock && d > nextRankFirstBlock.endDate);
              warnings.push({
                id: `mil-6win:${grant.id}:${d}`,
                severity: 'error',
                code: isMissed ? 'mileage_sixth_missed' : 'mileage_window',
                title: `${grant.label} 다음 계급 첫 휴가 기한 초과 (짤림)`,
                message: nextRankFirstBlock
                  ? `6호봉 변환분은 다음 계급 첫 정기휴가(${nextRankFirstBlock.startDate}~${nextRankFirstBlock.endDate})까지 써야 합니다.`
                  : '다음 계급 첫 정기휴가까지 사용 가능합니다.',
                grantId: grant.id,
                date: d,
              });
            }
          }
          if (hasError) {
            status = 'invalid';
          } else {
            status = assignedDates[usedDays - 1] < referenceDate ? 'used' : 'assigned';
            statusNote = '6호봉 예외 적용';
          }
        } else if (nextRankFirstBlock) {
          status = 'expired';
          statusNote = `첫 휴가(${formatShortDate(nextRankFirstBlock.startDate)}) 미배정`;
          warnings.push({
            id: `mil-6miss:${grant.id}`,
            severity: 'error',
            code: 'mileage_sixth_missed',
            title: `${grant.label} 짤림 위험 (첫 휴가 놓침)`,
            message: `다음 계급 첫 정기휴가(${nextRankFirstBlock.startDate}~${nextRankFirstBlock.endDate})에 이 6호봉 마일리지를 넣지 않았습니다.`,
            grantId: grant.id,
            date: nextRankFirstBlock.startDate,
          });
        } else {
          status = 'pending_next_rank_leave';
          statusNote = '다음 계급 첫 휴가 미등록';
          warnings.push({
            id: `mil-6pend:${grant.id}`,
            severity: 'info',
            code: 'mileage_sixth_pending',
            title: `${grant.label} (6호봉 예외)`,
            message: '다음 계급 첫 정기휴가가 아직 미등록입니다. 첫 휴가 등록 시 함께 배치하세요.',
            grantId: grant.id,
            date: nextRankStart,
          });
        }
      } else {
        for (const d of assignedDates) {
          if ((grant.usableFrom && d < grant.usableFrom) || (grant.expiresOn && d > grant.expiresOn)) {
            hasError = true;
            warnings.push({
              id: `mil-win:${grant.id}:${d}`,
              severity: 'error',
              code: 'mileage_window',
              title: `${grant.label} 계급 기한 위반 (짤림)`,
              message: `${grant.label}는 배정 날짜가 ${grant.usableFrom} ~ ${grant.expiresOn} 안이어야 합니다. (배정일: ${d})`,
              grantId: grant.id,
              date: d,
            });
          }
        }
        if (hasError) {
          status = 'invalid';
        } else if (remainingDays === 0) {
          status = assignedDates[usedDays - 1] < referenceDate ? 'used' : 'assigned';
        } else if (grant.expiresOn && grant.expiresOn < referenceDate) {
          status = 'expired';
          warnings.push({
            id: `mil-exp:${grant.id}`,
            severity: 'error',
            code: 'mileage_expired',
            title: `${grant.label} 소멸됨`,
            message: `해당 계급 만료일(${grant.expiresOn})이 지나 짤렸습니다.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        } else if (grant.expiresOn && grant.expiresOn <= imminentCutoff) {
          status = 'imminent';
          const dLeft = diffDays(referenceDate, grant.expiresOn);
          warnings.push({
            id: `mil-imm:${grant.id}`,
            severity: 'warning',
            code: 'mileage_imminent',
            title: `${grant.label} 마감 임박 (D-${dLeft})`,
            message: `${grant.expiresOn} 전 날짜에 배치해야 합니다.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        } else {
          status = 'available';
          warnings.push({
            id: `mil-un:${grant.id}`,
            severity: 'info',
            code: 'mileage_unassigned',
            title: `${grant.label} 미배정`,
            message: `${grant.expiresOn}까지 사용 가능.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        }
      }
    } else if (grant.kind === 'custom' || grant.kind === 'job') {
      const isJob = grant.kind === 'job';
      if (usedDays > grant.totalDays) {
        hasError = true;
        warnings.push({
          id: `${grant.kind}-quota:${grant.id}`,
          severity: 'error',
          code: isJob ? 'job_quota' : 'custom_quota',
          title: `${grant.label} 일수 초과`,
          message: `부여 일수(${grant.totalDays}일)보다 많은 ${usedDays}일이 배정되었습니다.`,
          grantId: grant.id,
          date: assignedDates[assignedDates.length - 1],
          dates: assignedDates,
        });
      }

      if (!isJob) {
        const badDates = assignedDates.filter(
          (d) => (grant.usableFrom && d < grant.usableFrom) || (grant.expiresOn && d > grant.expiresOn),
        );
        if (badDates.length > 0) {
          hasError = true;
          warnings.push({
            id: `custom-win:${grant.id}`,
            severity: 'error',
            code: 'custom_window',
            title: `${grant.label} 기한 위반 (짤림)`,
            message: `설정된 사용 가능 기간(${grant.usableFrom ?? '제한없음'} ~ ${grant.expiresOn ?? '제한없음'})을 벗어났습니다.`,
            grantId: grant.id,
            date: badDates[0],
            dates: badDates,
          });
        }
      }

      if (hasError) {
        status = 'invalid';
      } else if (remainingDays === 0) {
        status = usedDays > 0 && assignedDates[usedDays - 1] < referenceDate ? 'used' : 'assigned';
      } else if (!isJob && grant.expiresOn && grant.expiresOn < referenceDate) {
        status = 'expired';
        warnings.push({
          id: `custom-exp:${grant.id}`,
          severity: 'error',
          code: 'custom_expired',
          title: `${grant.label} ${remainingDays}일 소멸됨`,
          message: `기한(${grant.expiresOn})이 지나 ${remainingDays}일이 짤렸습니다.`,
          grantId: grant.id,
          date: grant.expiresOn,
        });
      } else if (!isJob && grant.expiresOn && grant.expiresOn <= imminentCutoff) {
        status = 'imminent';
        const dLeft = diffDays(referenceDate, grant.expiresOn);
        warnings.push({
          id: `custom-imm:${grant.id}`,
          severity: 'warning',
          code: 'custom_imminent',
          title: `${grant.label} 마감 임박 (D-${dLeft})`,
          message: `기한(${grant.expiresOn}) 안에 잔여 ${remainingDays}일을 배치하세요.`,
          grantId: grant.id,
          date: grant.expiresOn,
        });
      } else {
        status = 'available';
        if (!isJob && grant.expiresOn) {
          warnings.push({
            id: `custom-un:${grant.id}`,
            severity: 'info',
            code: 'custom_unassigned',
            title: `${grant.label} 잔여 ${remainingDays}일`,
            message: `기한 ${grant.expiresOn}까지 사용 가능.`,
            grantId: grant.id,
            date: grant.expiresOn,
          });
        }
      }
    }

    const summary: GrantSummary = {
      grant,
      assignedDates,
      usedDays,
      remainingDays,
      status,
      nextRankFirstBlock,
      effectiveDeadline,
      statusNote,
    };
    summaries.push(summary);
    summaryMap[grant.id] = summary;
  }

  const severityOrder = { error: 0, warning: 1, info: 2 };
  warnings.sort((a, b) => {
    const diff = severityOrder[a.severity] - severityOrder[b.severity];
    if (diff !== 0) return diff;
    return (a.date ?? '9999-12-31').localeCompare(b.date ?? '9999-12-31');
  });

  const counts = {
    error: warnings.filter((w) => w.severity === 'error').length,
    warning: warnings.filter((w) => w.severity === 'warning').length,
    info: warnings.filter((w) => w.severity === 'info').length,
  };

  return {
    schedule,
    absenceBlocks,
    regularVacationBlocks,
    grants,
    allocation,
    summaries,
    summaryMap,
    warnings,
    weekendPlainOutingDates,
    counts,
  };
}
