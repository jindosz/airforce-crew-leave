import { diffDays, listDatesInRange } from './date';
import { getRankInfo } from './service';
import type {
  AllocationResult,
  ComputedGrant,
  DayEntry,
  GrantSummary,
  ISODate,
  LeaveCategory,
  RecommendedAllocation,
  ResolvedDayEntry,
  ServiceSchedule,
} from './types';

function sortDatesAsc(dates: ISODate[]): ISODate[] {
  return [...dates].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function defaultGrantIdForCategory(category: LeaveCategory): string | undefined {
  switch (category) {
    case 'annual_pfc':
      return 'annual:pfc';
    case 'annual_cpl':
      return 'annual:cpl';
    case 'annual_sgt':
      return 'annual:sgt';
    case 'job':
      return 'job:default';
    default:
      return undefined;
  }
}

export function allocateDayEntries(
  dayEntries: Record<ISODate, DayEntry>,
  grants: ComputedGrant[],
): AllocationResult {
  const grantMap = new Map(grants.map((g) => [g.id, g]));
  const grantAssignments: Record<string, ISODate[]> = {};
  for (const g of grants) {
    grantAssignments[g.id] = [];
  }

  const resolvedDays: Record<ISODate, ResolvedDayEntry> = {};
  const unlinkedPerformance: ISODate[] = [];
  const unlinkedPerformanceDates: ISODate[] = [];
  const unlinkedRewardDates: ISODate[] = [];
  const unlinkedConsolationDates: ISODate[] = [];
  const orphanLinks: { date: ISODate; grantId: string; category: LeaveCategory }[] = [];

  const entries = Object.values(dayEntries).sort((a, b) => (a.date < b.date ? -1 : 1));

  // Pass 1: explicit links and simple singleton categories
  for (const entry of entries) {
    if (entry.grantId) {
      if (grantMap.has(entry.grantId)) {
        grantAssignments[entry.grantId].push(entry.date);
        resolvedDays[entry.date] = {
          date: entry.date,
          category: entry.category,
          explicitGrantId: entry.grantId,
          effectiveGrantId: entry.grantId,
          suggested: false,
          note: entry.note,
        };
      } else {
        orphanLinks.push({ date: entry.date, grantId: entry.grantId, category: entry.category });
        resolvedDays[entry.date] = {
          date: entry.date,
          category: entry.category,
          explicitGrantId: entry.grantId,
          suggested: false,
          note: entry.note,
        };
      }
      continue;
    }

    const simpleGrantId = defaultGrantIdForCategory(entry.category);
    if (simpleGrantId && grantMap.has(simpleGrantId)) {
      grantAssignments[simpleGrantId].push(entry.date);
      resolvedDays[entry.date] = {
        date: entry.date,
        category: entry.category,
        effectiveGrantId: simpleGrantId,
        suggested: true,
        note: entry.note,
      };
      continue;
    }

    resolvedDays[entry.date] = {
      date: entry.date,
      category: entry.category,
      note: entry.note,
    };

    if (entry.category === 'performance') {
      unlinkedPerformance.push(entry.date);
    } else if (entry.category === 'reward') {
      unlinkedRewardDates.push(entry.date);
    } else if (entry.category === 'consolation') {
      unlinkedConsolationDates.push(entry.date);
    }
  }

  // Pass 2: auto-match unlinked performance dates in contiguous runs (chunks of up to 3 days)
  const perfGrants = grants
    .filter((g) => g.kind === 'performance' && !g.unusableShortWindow)
    .sort((a, b) => (a.cycleIndex ?? 0) - (b.cycleIndex ?? 0));

  const perfRuns: ISODate[][] = [];
  for (const d of unlinkedPerformance) {
    const lastRun = perfRuns[perfRuns.length - 1];
    if (!lastRun || diffDays(lastRun[lastRun.length - 1], d) !== 1) {
      perfRuns.push([d]);
    } else {
      lastRun.push(d);
    }
  }

  for (const run of perfRuns) {
    for (let i = 0; i < run.length; i += 3) {
      const chunk = run.slice(i, i + 3);
      const first = chunk[0];
      const last = chunk[chunk.length - 1];

      // Prefer unassigned performance cycle whose window fully contains the chunk
      let matched = perfGrants.find(
        (g) =>
          grantAssignments[g.id].length === 0 &&
          g.usableFrom !== undefined &&
          g.expiresOn !== undefined &&
          first >= g.usableFrom &&
          last <= g.expiresOn,
      );

      // Next, prefer unassigned cycle containing the start date
      if (!matched) {
        matched = perfGrants.find(
          (g) =>
            grantAssignments[g.id].length === 0 &&
            g.usableFrom !== undefined &&
            g.expiresOn !== undefined &&
            first >= g.usableFrom &&
            first <= g.expiresOn,
        );
      }

      // Fallback: any cycle containing the start date
      if (!matched) {
        matched = perfGrants.find(
          (g) =>
            g.usableFrom !== undefined &&
            g.expiresOn !== undefined &&
            first >= g.usableFrom &&
            first <= g.expiresOn,
        );
      }

      if (matched) {
        for (const d of chunk) {
          grantAssignments[matched.id].push(d);
          resolvedDays[d] = {
            ...resolvedDays[d],
            effectiveGrantId: matched.id,
            suggested: true,
          };
        }
      } else {
        for (const d of chunk) {
          unlinkedPerformanceDates.push(d);
        }
      }
    }
  }

  for (const id of Object.keys(grantAssignments)) {
    grantAssignments[id] = sortDatesAsc(grantAssignments[id]);
  }

  return {
    resolvedDays,
    grantAssignments,
    unlinkedPerformanceDates: sortDatesAsc(unlinkedPerformanceDates),
    unlinkedRewardDates,
    unlinkedConsolationDates,
    orphanLinks,
  };
}

export function findOccupiedDatesInRange(
  startDate: ISODate,
  endDate: ISODate,
  existingEntries: Record<ISODate, DayEntry>,
): ISODate[] {
  return listDatesInRange(startDate, endDate).filter((d) => Boolean(existingEntries[d]));
}

/**
 * Recommends grant allocations for a new leave block [startDate, endDate]
 * in expiry priority order: performance (whole 3d) -> crew -> mileage -> custom (expiring) -> rank annual -> custom (no expiry) -> job.
 * Existing entries in [startDate, endDate] are never overwritten.
 */
export function recommendAllocationsForRange(
  startDate: ISODate,
  endDate: ISODate,
  grants: ComputedGrant[],
  summaries: GrantSummary[],
  schedule: ServiceSchedule,
  existingEntries: Record<ISODate, DayEntry> = {},
): RecommendedAllocation[] {
  const rawDates = listDatesInRange(startDate, endDate);
  if (rawDates.length === 0) return [];
  const occupied = new Set(rawDates.filter((d) => Boolean(existingEntries[d])));
  const allDates = rawDates.filter((d) => !occupied.has(d));
  if (allDates.length === 0) return [];

  const summaryMap = new Map(summaries.map((s) => [s.grant.id, s]));
  const remaining = new Map<string, number>();
  for (const g of grants) {
    const used = summaryMap.get(g.id)?.usedDays ?? 0;
    remaining.set(g.id, Math.max(0, g.totalDays - used));
  }

  const assigned = new Set<ISODate>();
  const allocMap = new Map<string, RecommendedAllocation>();
  const addAlloc = (grant: ComputedGrant, date: ISODate) => {
    assigned.add(date);
    remaining.set(grant.id, Math.max(0, (remaining.get(grant.id) ?? 0) - 1));
    const existing = allocMap.get(grant.id);
    if (existing) {
      existing.dates.push(date);
    } else {
      allocMap.set(grant.id, {
        grantId: grant.id,
        category: grant.category,
        label: grant.label,
        dates: [date],
      });
    }
  };

  // 1. Performance cycles (whole 3 consecutive days only)
  const perfGrants = grants
    .filter(
      (g) =>
        g.kind === 'performance' &&
        !g.unusableShortWindow &&
        (remaining.get(g.id) ?? 0) === 3,
    )
    .sort((a, b) => (a.expiresOn ?? '').localeCompare(b.expiresOn ?? ''));

  for (const g of perfGrants) {
    if (!g.usableFrom || !g.expiresOn) continue;
    for (let i = 0; i <= allDates.length - 3; i += 1) {
      const triple = [allDates[i], allDates[i + 1], allDates[i + 2]];
      if (triple.some((d) => assigned.has(d))) continue;
      // Ensure the 3 dates are genuinely calendar-consecutive (not separated by skipped occupied dates)
      if (diffDays(triple[0], triple[1]) !== 1 || diffDays(triple[1], triple[2]) !== 1) continue;
      if (triple[0] >= g.usableFrom && triple[2] <= g.expiresOn) {
        for (const d of triple) addAlloc(g, d);
        break;
      }
    }
  }

  // 2. Crew consolation (earliest expiry, checking block start >= M+1-01)
  const crewGrants = grants
    .filter(
      (g) =>
        g.kind === 'crew' &&
        (remaining.get(g.id) ?? 0) > 0 &&
        (!g.requiresBlockStartOnOrAfter || startDate >= g.requiresBlockStartOnOrAfter),
    )
    .sort((a, b) => (a.expiresOn ?? '').localeCompare(b.expiresOn ?? ''));

  for (const g of crewGrants) {
    const cap = remaining.get(g.id) ?? 0;
    if (cap <= 0) continue;
    for (const d of allDates) {
      if (assigned.has(d)) continue;
      if (g.expiresOn && d > g.expiresOn) continue;
      if (d > schedule.dischargeDate) continue;
      addAlloc(g, d);
      if ((remaining.get(g.id) ?? 0) <= 0) break;
    }
  }

  // 3. Mileage rewards (ordinary expiring first, then step-6)
  const mileageGrants = grants
    .filter((g) => g.kind === 'mileage' && (remaining.get(g.id) ?? 0) > 0)
    .sort((a, b) => {
      if (Boolean(a.isSixthStep) !== Boolean(b.isSixthStep)) return a.isSixthStep ? 1 : -1;
      return (a.expiresOn ?? '9999-12-31').localeCompare(b.expiresOn ?? '9999-12-31');
    });

  for (const g of mileageGrants) {
    for (const d of allDates) {
      if (assigned.has(d)) continue;
      if (g.usableFrom && d < g.usableFrom) continue;
      if (!g.isSixthStep) {
        if (g.expiresOn && d > g.expiresOn) continue;
      } else {
        const nextRankStart =
          g.rank === 'pfc' ? schedule.cplDate : g.rank === 'cpl' ? schedule.sgtDate : null;
        if (nextRankStart && d >= nextRankStart) {
          // Allow only if this range is straddling or is the first block after promotion
          const existingFirst = summaryMap.get(g.id)?.nextRankFirstBlock;
          if (startDate >= nextRankStart && existingFirst && existingFirst.startDate < startDate) {
            continue;
          }
        }
      }
      addAlloc(g, d);
      break;
    }
  }

  // 4. Custom grants with explicit expiry
  const expiringCustom = grants
    .filter((g) => g.kind === 'custom' && Boolean(g.expiresOn) && (remaining.get(g.id) ?? 0) > 0)
    .sort((a, b) => (a.expiresOn ?? '').localeCompare(b.expiresOn ?? ''));

  for (const g of expiringCustom) {
    for (const d of allDates) {
      if (assigned.has(d)) continue;
      if (g.usableFrom && d < g.usableFrom) continue;
      if (g.expiresOn && d > g.expiresOn) continue;
      addAlloc(g, d);
      if ((remaining.get(g.id) ?? 0) <= 0) break;
    }
  }

  // 5. Rank-matching annual pool
  for (const d of allDates) {
    if (assigned.has(d)) continue;
    if (d < schedule.enlistmentDate || d > schedule.dischargeDate) continue;
    const rankInfo = getRankInfo(d, schedule);
    const annualId =
      rankInfo.rank === 'pvt' || rankInfo.rank === 'pfc'
        ? 'annual:pfc'
        : rankInfo.rank === 'cpl'
          ? 'annual:cpl'
          : 'annual:sgt';
    const annualGrant = grants.find((g) => g.id === annualId);
    if (annualGrant && (remaining.get(annualGrant.id) ?? 0) > 0) {
      addAlloc(annualGrant, d);
    }
  }

  // 6. Custom grants without expiry
  const openCustom = grants.filter(
    (g) => g.kind === 'custom' && !g.expiresOn && (remaining.get(g.id) ?? 0) > 0,
  );
  for (const g of openCustom) {
    for (const d of allDates) {
      if (assigned.has(d)) continue;
      if (g.usableFrom && d < g.usableFrom) continue;
      addAlloc(g, d);
      if ((remaining.get(g.id) ?? 0) <= 0) break;
    }
  }

  // 7. Job-seeking leave fallback
  const jobGrant = grants.find((g) => g.id === 'job:default');
  if (jobGrant && (remaining.get(jobGrant.id) ?? 0) > 0) {
    for (const d of allDates) {
      if (assigned.has(d)) continue;
      addAlloc(jobGrant, d);
      if ((remaining.get(jobGrant.id) ?? 0) <= 0) break;
    }
  }

  // Keep output sorted by first date, preserving priority grouping order
  return Array.from(allocMap.values()).map((a) => ({ ...a, dates: sortDatesAsc(a.dates) }));
}
