import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { findOccupiedDatesInRange, recommendAllocationsForRange } from '../domain/allocate';
import { addDays, diffDays, formatShortDate } from '../domain/date';
import { getKoreanHolidayName, isWeekendOrHoliday } from '../domain/holidays';
import { getRankInfo } from '../domain/service';
import type {
  CustomGrantCategory,
  GrantSummary,
  ISODate,
  LeaveBlock,
  LeaveCategory,
  ServiceSchedule,
} from '../domain/types';
import { CATEGORY_META, PREDY_CATEGORIES, VISIT_OUTING_META } from '../predy/palette';
import { usePlannerStore } from '../state/usePlannerStore';

type EditorCategory = LeaveCategory | 'visit_outing';

const EDITOR_CATEGORIES: readonly EditorCategory[] = [...PREDY_CATEGORIES, 'visit_outing'];

const MULTI_GRANT_CATEGORIES = new Set<EditorCategory>([
  'performance',
  'consolation',
  'reward',
  'visit_outing',
]);

const QUICK_ADD_CATEGORIES = new Set<EditorCategory>([
  'consolation',
  'reward',
  'petition',
  'official',
  'job',
]);

const FOCUSED_HEADER: Record<EditorCategory, string> = {
  annual_pfc: '일병 연가 현황',
  annual_cpl: '상병 연가 현황',
  annual_sgt: '병장 연가 현황',
  performance: '성과제 목록 (3일 연속)',
  reward: '포상 휴가 목록 (마일리지 · 기타)',
  consolation: '위로 휴가 목록 (크루위로 · 기타)',
  job: '구직 휴가 현황 · 추가',
  petition: '청원 휴가 목록',
  official: '공가 목록',
  off: '근무 OFF 안내',
  outing: '일반 외출 안내 (평일 전용)',
  visit_outing: '면회외출 목록 (주말·공휴일)',
};

const QUICK_ADD_LABEL: Partial<Record<EditorCategory, string>> = {
  consolation: '위로 휴가',
  reward: '포상 휴가',
  petition: '청원 휴가',
  official: '공가',
  job: '구직 휴가',
};

function isGrantEligibleForDate(
  s: GrantSummary,
  selectedDate: ISODate,
  enclosingBlock: LeaveBlock | undefined,
  absenceBlocks: LeaveBlock[],
  schedule: ServiceSchedule,
  isLinkedHere: boolean,
): boolean {
  const g = s.grant;
  if (g.unusableShortWindow) return false;
  if (isLinkedHere) return true;

  if (g.kind === 'performance') {
    if (s.remainingDays !== 3 || !g.usableFrom || !g.expiresOn) return false;
    return selectedDate >= g.usableFrom && addDays(selectedDate, 2) <= g.expiresOn;
  }
  if (s.remainingDays <= 0) return false;
  if (g.kind === 'crew') {
    const prevBlock = !enclosingBlock
      ? absenceBlocks.find((b) => b.endDate === addDays(selectedDate, -1))
      : undefined;
    const effectiveStart = enclosingBlock
      ? enclosingBlock.startDate
      : prevBlock
        ? prevBlock.startDate
        : selectedDate;
    const startOk = !g.requiresBlockStartOnOrAfter || effectiveStart >= g.requiresBlockStartOnOrAfter;
    const endOk = !g.expiresOn || selectedDate <= g.expiresOn;
    return startOk && endOk;
  }
  if (g.kind === 'visit_outing') {
    if (!isWeekendOrHoliday(selectedDate)) return false;
    const startOk = !g.usableFrom || selectedDate >= g.usableFrom;
    const endOk = !g.expiresOn || selectedDate <= g.expiresOn;
    return startOk && endOk;
  }
  if (g.kind === 'mileage' && g.isSixthStep) {
    if (g.usableFrom && selectedDate < g.usableFrom) return false;
    if (selectedDate > schedule.dischargeDate) return false;
    const nextRankStart =
      g.rank === 'pfc' ? schedule.cplDate : g.rank === 'cpl' ? schedule.sgtDate : null;
    if (!nextRankStart) return true;
    const rankEnd = addDays(nextRankStart, -1);
    if (selectedDate <= rankEnd) return true;
    const straddlingBlock = absenceBlocks.find(
      (b) => b.startDate < nextRankStart && b.endDate >= nextRankStart,
    );
    if (
      straddlingBlock &&
      selectedDate >= straddlingBlock.startDate &&
      selectedDate <= addDays(straddlingBlock.endDate, 1)
    ) {
      return true;
    }
    if (s.nextRankFirstBlock) {
      return (
        selectedDate >= addDays(s.nextRankFirstBlock.startDate, -1) &&
        selectedDate <= addDays(s.nextRankFirstBlock.endDate, 1)
      );
    }
    return true;
  }
  const startOk = !g.usableFrom || selectedDate >= g.usableFrom;
  const endOk = !g.expiresOn || selectedDate <= g.expiresOn;
  return startOk && endOk;
}

function filterGrantsForCategory(cat: EditorCategory, summaries: GrantSummary[]): GrantSummary[] {
  if (cat === 'consolation') {
    return summaries.filter(
      (s) =>
        s.grant.kind === 'crew' ||
        (s.grant.kind === 'custom' && s.grant.category === 'consolation'),
    );
  }
  if (cat === 'reward') {
    return summaries.filter(
      (s) =>
        s.grant.kind === 'mileage' ||
        (s.grant.kind === 'custom' && s.grant.category === 'reward'),
    );
  }
  if (cat === 'performance') {
    return summaries.filter((s) => s.grant.kind === 'performance' && !s.grant.unusableShortWindow);
  }
  if (cat === 'visit_outing') {
    return summaries.filter((s) => s.grant.kind === 'visit_outing' && !s.grant.unusableShortWindow);
  }
  if (cat === 'petition' || cat === 'official' || cat === 'job') {
    return summaries.filter((s) => s.grant.kind === 'custom' && s.grant.category === cat);
  }
  return [];
}

function sortGrantSummaries(
  list: GrantSummary[],
  selectedDate: ISODate,
  entryGrantId: string | undefined,
  enclosingBlock: LeaveBlock | undefined,
  absenceBlocks: LeaveBlock[],
  schedule: ServiceSchedule,
): GrantSummary[] {
  return [...list].sort((a, b) => {
    const aLinked = entryGrantId === a.grant.id ? 1 : 0;
    const bLinked = entryGrantId === b.grant.id ? 1 : 0;
    if (aLinked !== bLinked) return bLinked - aLinked;

    const aElig = isGrantEligibleForDate(
      a,
      selectedDate,
      enclosingBlock,
      absenceBlocks,
      schedule,
      aLinked === 1,
    )
      ? 1
      : 0;
    const bElig = isGrantEligibleForDate(
      b,
      selectedDate,
      enclosingBlock,
      absenceBlocks,
      schedule,
      bLinked === 1,
    )
      ? 1
      : 0;
    if (aElig !== bElig) return bElig - aElig;

    const aHas = a.remainingDays > 0 ? 1 : 0;
    const bHas = b.remainingDays > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas;

    return (a.grant.expiresOn ?? '9999-12-31').localeCompare(b.grant.expiresOn ?? '9999-12-31');
  });
}

interface DayEditorProps {
  onClose?: () => void;
  compact?: boolean;
}

export function DayEditorContent({ onClose, compact }: DayEditorProps) {
  const {
    state,
    validation,
    selectedDate,
    setDayEntry,
    removeDayEntry,
    removeDayEntries,
    paintPerformanceTriple,
    addMileage,
    addCustomGrant,
    showToast,
  } = usePlannerStore();

  const entry = state.dayEntries[selectedDate];
  const resolved = validation.allocation.resolvedDays[selectedDate];
  const rankInfo = getRankInfo(selectedDate, validation.schedule);
  const holidayName = getKoreanHolidayName(selectedDate);
  const isHolidayOrWeekend = isWeekendOrHoliday(selectedDate);
  const resolvedGrant = resolved?.effectiveGrantId
    ? validation.summaryMap[resolved.effectiveGrantId]?.grant
    : undefined;
  const isCurrentVisitOuting =
    entry?.category === 'outing' && resolvedGrant?.kind === 'visit_outing';
  const enclosingBlock = validation.absenceBlocks.find(
    (b) => selectedDate >= b.startDate && selectedDate <= b.endDate,
  );
  const dayWarnings = validation.warnings.filter(
    (w) => w.date === selectedDate || w.dates?.includes(selectedDate),
  );

  const uid = useId();
  const [focusedCategory, setFocusedCategory] = useState<EditorCategory | null>(() =>
    isCurrentVisitOuting ? 'visit_outing' : entry?.category ?? null,
  );
  const [showAllGrants, setShowAllGrants] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [rewardAddMode, setRewardAddMode] = useState<'mileage' | 'custom'>('mileage');
  const [milDate, setMilDate] = useState('');
  const [milMemo, setMilMemo] = useState('');
  const [cgTitle, setCgTitle] = useState('');
  const [cgDays, setCgDays] = useState(1);
  const [cgExpiry, setCgExpiry] = useState('');

  // Reset editor focus only when navigating to a different date
  const latestInitialFocusRef = useRef<EditorCategory | null>(null);
  latestInitialFocusRef.current = isCurrentVisitOuting
    ? 'visit_outing'
    : entry?.category ?? null;

  useEffect(() => {
    setFocusedCategory(latestInitialFocusRef.current);
    setShowAllGrants(false);
    setShowQuickAdd(false);
    setMilDate('');
    setMilMemo('');
    setCgTitle('');
    setCgDays(1);
    setCgExpiry('');
  }, [selectedDate]);

  // Build filtered & smart-sorted grant list
  const { displayGrants, sectionTitle, canQuickAdd } = useMemo(() => {
    const sortList = (list: GrantSummary[]) =>
      sortGrantSummaries(
        list,
        selectedDate,
        entry?.grantId,
        enclosingBlock,
        validation.absenceBlocks,
        validation.schedule,
      );

    if (showAllGrants) {
      const allLinkable = validation.summaries.filter(
        (s) => !s.grant.unusableShortWindow && s.grant.kind !== 'annual' && s.grant.kind !== 'job',
      );
      return {
        displayGrants: sortList(allLinkable),
        sectionTitle: '전체 휴가 항목 목록',
        canQuickAdd: false,
      };
    }

    if (!focusedCategory) {
      const eligibleNow = validation.summaries.filter(
        (s) =>
          !s.grant.unusableShortWindow &&
          s.grant.kind !== 'annual' &&
          s.grant.kind !== 'job' &&
          isGrantEligibleForDate(
            s,
            selectedDate,
            enclosingBlock,
            validation.absenceBlocks,
            validation.schedule,
            entry?.grantId === s.grant.id,
          ),
      );
      return {
        displayGrants: sortList(eligibleNow),
        sectionTitle: '이 날짜에 사용 가능한 휴가',
        canQuickAdd: false,
      };
    }

    const filtered = filterGrantsForCategory(focusedCategory, validation.summaries);

    return {
      displayGrants: sortList(filtered),
      sectionTitle: FOCUSED_HEADER[focusedCategory],
      canQuickAdd: QUICK_ADD_CATEGORIES.has(focusedCategory),
    };
  }, [
    enclosingBlock,
    entry?.grantId,
    focusedCategory,
    selectedDate,
    showAllGrants,
    validation.absenceBlocks,
    validation.schedule,
    validation.summaries,
  ]);

  const poolSummary = useMemo(() => {
    if (focusedCategory === 'annual_pfc') return validation.summaryMap['annual:pfc'];
    if (focusedCategory === 'annual_cpl') return validation.summaryMap['annual:cpl'];
    if (focusedCategory === 'annual_sgt') return validation.summaryMap['annual:sgt'];
    if (focusedCategory === 'job') return validation.summaryMap['job:default'];
    return undefined;
  }, [focusedCategory, validation.summaryMap]);

  const pickBestEligibleGrant = (cat: EditorCategory): GrantSummary | undefined => {
    const eligible = filterGrantsForCategory(cat, validation.summaries).filter((s) =>
      isGrantEligibleForDate(
        s,
        selectedDate,
        enclosingBlock,
        validation.absenceBlocks,
        validation.schedule,
        false,
      ),
    );
    return sortGrantSummaries(
      eligible,
      selectedDate,
      undefined,
      enclosingBlock,
      validation.absenceBlocks,
      validation.schedule,
    )[0];
  };

  const handleCategoryClick = (cat: EditorCategory) => {
    const wasAlreadyFocused = focusedCategory === cat && !showAllGrants;
    setShowAllGrants(false);
    setShowQuickAdd(false);
    if (cat !== focusedCategory) {
      setMilDate('');
      setMilMemo('');
      setCgTitle('');
      setCgDays(1);
      setCgExpiry('');
    }

    setFocusedCategory(cat);

    if (cat === 'outing') {
      if (isHolidayOrWeekend) {
        showToast('일반 외출은 평일에만 사용할 수 있습니다.');
        return;
      }
      if (entry?.category === 'outing' && !isCurrentVisitOuting) {
        if (wasAlreadyFocused) {
          showToast('이미 외출(평일)이 적용되어 있습니다. 지우려면 아래 삭제 버튼을 누르세요.');
        }
        return;
      }
      setDayEntry(selectedDate, 'outing');
      showToast(`${selectedDate} · 외출(평일)`);
      return;
    }

    if (cat === 'visit_outing') {
      if (isCurrentVisitOuting) {
        if (wasAlreadyFocused) {
          showToast('이미 면회외출이 적용되어 있습니다. 아래 목록에서 변경하거나 삭제할 수 있습니다.');
        }
        return;
      }
      if (!isHolidayOrWeekend) {
        showToast('면회외출은 주말·공휴일에만 사용할 수 있습니다.');
        return;
      }
      const best = pickBestEligibleGrant('visit_outing');
      if (best) {
        setDayEntry(selectedDate, 'outing', best.grant.id);
        showToast(`${selectedDate} → ${best.grant.label}`);
      } else {
        showToast('이 날짜에 사용 가능한 면회외출이 없습니다.');
      }
      return;
    }

    if (cat === 'performance') {
      if (entry?.category === 'performance') {
        if (wasAlreadyFocused) {
          showToast('이미 성과제가 적용되어 있습니다. 아래 목록에서 변경하거나 삭제할 수 있습니다.');
        }
        return;
      }
      const best = pickBestEligibleGrant('performance');
      if (!best) {
        showToast('이 날짜부터 3일 연속 배치할 수 있는 잔여 성과제가 없습니다.');
        return;
      }
      const d1 = addDays(selectedDate, 1);
      const d2 = addDays(selectedDate, 2);
      const occupied = [d1, d2].filter((d) => Boolean(state.dayEntries[d]));
      if (occupied.length > 0) {
        showToast(
          `${occupied.map(formatShortDate).join(', ')}에 기존 일정이 있어 자동 배치를 건너뛰었습니다. 아래에서 [3일 배치]를 눌러 적용할 수 있습니다.`,
        );
        return;
      }
      paintPerformanceTriple(selectedDate, best.grant.id);
      return;
    }

    if (cat === 'consolation' || cat === 'reward') {
      if (entry?.category === cat && entry.grantId) {
        if (wasAlreadyFocused) {
          showToast(
            `이미 ${CATEGORY_META[cat].label}가 적용되어 있습니다. 아래 목록에서 변경하거나 삭제할 수 있습니다.`,
          );
        }
        return;
      }
      const best = pickBestEligibleGrant(cat);
      if (best) {
        setDayEntry(selectedDate, cat, best.grant.id, entry?.category === cat ? entry.note : undefined);
        showToast(`${selectedDate} → ${best.grant.label}`);
      } else {
        showToast(
          `이 날짜에 바로 적용할 ${CATEGORY_META[cat].label}가 없습니다. 아래 목록에서 선택하거나 + 추가해 주세요.`,
        );
      }
      return;
    }

    if (cat === 'petition' || cat === 'official' || cat === 'job') {
      if (entry?.category === cat) {
        if (wasAlreadyFocused) {
          showToast(`이미 ${CATEGORY_META[cat].label}가 적용되어 있습니다. 지우려면 아래 삭제 버튼을 누르세요.`);
        }
        return;
      }
      const best = pickBestEligibleGrant(cat);
      if (best) {
        setDayEntry(selectedDate, cat, best.grant.id);
        showToast(`${selectedDate} → ${best.grant.label}`);
      } else {
        setDayEntry(selectedDate, cat);
        showToast(`${selectedDate} · ${CATEGORY_META[cat].label}`);
      }
      return;
    }

    if (entry?.category === cat) {
      if (wasAlreadyFocused) {
        showToast(`이미 ${CATEGORY_META[cat].label}가 적용되어 있습니다. 지우려면 아래 삭제 버튼을 누르세요.`);
      }
      return;
    }
    setDayEntry(selectedDate, cat);
    showToast(`${selectedDate} · ${CATEGORY_META[cat].label}`);
  };

  const handleQuickAddMileage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!milDate) {
      showToast('마일리지 변환일자를 선택해 주세요.');
      return;
    }
    const newId = addMileage(milDate, milMemo);
    if (!newId) return;
    setDayEntry(selectedDate, 'reward', newId);
    setMilDate('');
    setMilMemo('');
    setShowQuickAdd(false);
    showToast(`${selectedDate}에 새 마일리지 포상을 연결했습니다.`);
  };

  const handleQuickAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!focusedCategory || !QUICK_ADD_CATEGORIES.has(focusedCategory)) return;
    if (!cgTitle.trim()) {
      showToast('휴가 이름을 입력해 주세요.');
      return;
    }
    const cat = focusedCategory as CustomGrantCategory;
    const newId = addCustomGrant({
      title: cgTitle,
      category: cat,
      totalDays: Math.max(1, Number(cgDays) || 1),
      expiresOn: cgExpiry || undefined,
    });
    setDayEntry(selectedDate, cat, newId);
    setCgTitle('');
    setCgDays(1);
    setCgExpiry('');
    setShowQuickAdd(false);
  };

  const inputClass =
    'w-full max-w-full min-w-0 min-h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-900 dark:text-slate-100';
  const dateInputClass = `${inputClass} flex items-center appearance-none`;

  const isAnnualOrOffOrOuting =
    focusedCategory === 'annual_pfc' ||
    focusedCategory === 'annual_cpl' ||
    focusedCategory === 'annual_sgt' ||
    focusedCategory === 'off' ||
    focusedCategory === 'outing';

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-1.5 text-base font-extrabold text-slate-900 dark:text-slate-100">
            <span>{selectedDate}</span>
            <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              {rankInfo.displayLabel}
            </span>
            {holidayName && (
              <span className="rounded-md bg-red-50 dark:bg-red-950/70 border border-red-200 dark:border-red-900 px-1.5 py-0.5 text-xs font-semibold text-red-700 dark:text-red-300">
                {holidayName}
              </span>
            )}
          </h3>
          {enclosingBlock ? (
            <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400">
              연속 출타: {formatShortDate(enclosingBlock.startDate)} ~ {formatShortDate(enclosingBlock.endDate)}{' '}
              ({enclosingBlock.dates.length}일 · 출영일 {formatShortDate(enclosingBlock.startDate)})
            </p>
          ) : (
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">등록된 출타 일정 없음</p>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="편집기 닫기"
            className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Category quick grid (12 buttons: 11 Predy + 면회외출) — pinned directly under header to prevent layout shift */}
      <div>
        <span className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
          종류 선택 (탭하면 바로 적용 · 아래 목록에서 변경)
        </span>
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-3 gap-1.5">
          {EDITOR_CATEGORIES.map((cat) => {
            const isVisit = cat === 'visit_outing';
            const bgHex = isVisit ? VISIT_OUTING_META.hex : CATEGORY_META[cat].hex;
            const fgHex = isVisit ? VISIT_OUTING_META.textHex : CATEGORY_META[cat].textHex;
            const label = isVisit
              ? VISIT_OUTING_META.label
              : cat === 'outing'
                ? '외출(평일)'
                : CATEGORY_META[cat].label;
            const isApplied = isVisit
              ? isCurrentVisitOuting
              : entry?.category === cat && !(cat === 'outing' && isCurrentVisitOuting);
            const isFocused = focusedCategory === cat && !showAllGrants;
            const hasAnyFocus = focusedCategory !== null && !showAllGrants;

            return (
              <button
                key={cat}
                type="button"
                aria-pressed={isFocused}
                onClick={() => handleCategoryClick(cat)}
                className={`inline-flex min-h-10 min-w-0 items-center justify-center gap-1 truncate rounded-xl border px-1.5 text-xs font-bold transition-all active:scale-95 ${
                  isFocused
                    ? 'border-slate-900 dark:border-white ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 shadow-sm'
                    : isApplied
                      ? 'border-slate-900 dark:border-white ring-1 ring-slate-900/40 dark:ring-white/60'
                      : hasAnyFocus
                        ? 'border-slate-200 dark:border-slate-700 opacity-80'
                        : 'border-slate-200 dark:border-slate-700'
                }`}
                style={{ backgroundColor: bgHex, color: fgHex }}
              >
                {isApplied && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Current assignment */}
      {entry && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span
                className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold"
                style={{
                  backgroundColor: isCurrentVisitOuting
                    ? VISIT_OUTING_META.hex
                    : CATEGORY_META[entry.category].hex,
                  color: isCurrentVisitOuting
                    ? VISIT_OUTING_META.textHex
                    : CATEGORY_META[entry.category].textHex,
                }}
              >
                {isCurrentVisitOuting
                  ? VISIT_OUTING_META.label
                  : entry.category === 'outing'
                    ? '외출 (평일)'
                    : CATEGORY_META[entry.category].label}
              </span>
              {resolved?.effectiveGrantId && validation.summaryMap[resolved.effectiveGrantId] && (
                <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {validation.summaryMap[resolved.effectiveGrantId].grant.label}
                  {resolved.suggested ? ' (자동)' : ''}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                if (entry.category === 'performance') {
                  const perfId = entry.grantId ?? resolved?.effectiveGrantId;
                  const perfDates = perfId
                    ? (validation.summaryMap[perfId]?.assignedDates ?? [])
                    : [];
                  if (perfDates.length > 1) {
                    removeDayEntries(perfDates);
                    showToast(`${resolvedGrant?.label ?? '성과제'} (${perfDates.length}일) 기록을 삭제했습니다.`);
                    return;
                  }
                }
                removeDayEntry(selectedDate);
                showToast(`${selectedDate} 기록을 삭제했습니다.`);
              }}
              className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              삭제
            </button>
          </div>
        </div>
      )}

      {/* Warnings on this date */}
      {dayWarnings.length > 0 && (
        <div className="space-y-1.5">
          {dayWarnings.map((w) => (
            <div
              key={w.id}
              className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs ${
                w.severity === 'error'
                  ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200'
                  : w.severity === 'warning'
                    ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-bold">{w.title}</p>
                <p className="mt-0.5 opacity-90">{w.message}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Category-filtered grant list & quick-add */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            {sectionTitle}
          </span>
          <div className="flex items-center gap-1">
            {canQuickAdd && (
              <button
                type="button"
                aria-expanded={showQuickAdd}
                onClick={() => setShowQuickAdd((prev) => !prev)}
                className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2 text-[11px] font-bold text-white hover:bg-blue-700"
              >
                <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
                {showQuickAdd ? '닫기' : '추가'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (showAllGrants) {
                  setShowAllGrants(false);
                } else {
                  setShowAllGrants(true);
                  setShowQuickAdd(false);
                }
              }}
              className="min-h-7 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              {showAllGrants ? '필터 복귀' : '전체 보기'}
            </button>
          </div>
        </div>

        <div key={showAllGrants ? 'all' : focusedCategory ?? 'eligible'} className="space-y-2 animate-panel-in">
        {/* Inline quick-add form for reward/consolation/petition/official/job */}
        {showQuickAdd && canQuickAdd && focusedCategory && (
          <div className="overflow-hidden rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 p-3 space-y-2 animate-panel-in">
            {focusedCategory === 'reward' && (
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  aria-pressed={rewardAddMode === 'mileage'}
                  onClick={() => setRewardAddMode('mileage')}
                  className={`min-h-8 rounded-md text-[11px] font-bold ${
                    rewardAddMode === 'mileage'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  마일리지 (1일)
                </button>
                <button
                  type="button"
                  aria-pressed={rewardAddMode === 'custom'}
                  onClick={() => setRewardAddMode('custom')}
                  className={`min-h-8 rounded-md text-[11px] font-bold ${
                    rewardAddMode === 'custom'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  기타 포상
                </button>
              </div>
            )}

            {focusedCategory === 'reward' && rewardAddMode === 'mileage' ? (
              <form onSubmit={handleQuickAddMileage} className="space-y-2">
                <div className="min-w-0">
                  <label htmlFor={`${uid}-mil-date`} className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    마일리지 변환일자
                  </label>
                  <input
                    id={`${uid}-mil-date`}
                    type="date"
                    required
                    value={milDate}
                    onChange={(e) => setMilDate(e.target.value)}
                    className={dateInputClass}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${uid}-mil-memo`} className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    메모 (선택)
                  </label>
                  <input
                    id={`${uid}-mil-memo`}
                    type="text"
                    value={milMemo}
                    onChange={(e) => setMilMemo(e.target.value)}
                    placeholder="예: 주말 대근"
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-9 w-full rounded-lg bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
                >
                  마일리지 추가 및 이 날짜에 연결
                </button>
              </form>
            ) : (
              <form onSubmit={handleQuickAddCustom} className="space-y-2">
                <div className="grid grid-cols-[1fr_4.5rem] gap-2">
                  <div className="min-w-0">
                    <label htmlFor={`${uid}-cg-title`} className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                      새 {QUICK_ADD_LABEL[focusedCategory]} 이름
                    </label>
                    <input
                      id={`${uid}-cg-title`}
                      type="text"
                      required
                      value={cgTitle}
                      onChange={(e) => setCgTitle(e.target.value)}
                      placeholder="예: 대대장 위로"
                      className={inputClass}
                    />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor={`${uid}-cg-days`} className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                      일수
                    </label>
                    <input
                      id={`${uid}-cg-days`}
                      type="number"
                      min={1}
                      max={30}
                      value={cgDays}
                      onChange={(e) => setCgDays(Number(e.target.value))}
                      className={inputClass}
                    />
                  </div>
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${uid}-cg-exp`} className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    만료 기한 (선택, 비우면 없음)
                  </label>
                  <input
                    id={`${uid}-cg-exp`}
                    type="date"
                    value={cgExpiry}
                    onChange={(e) => setCgExpiry(e.target.value)}
                    className={dateInputClass}
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-9 w-full rounded-lg bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
                >
                  추가 및 이 날짜에 연결
                </button>
              </form>
            )}
          </div>
        )}

        {/* Quota bar for rank annuals & default job leave */}
        {!showAllGrants && poolSummary && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {poolSummary.grant.label}
              </span>
              <span className="font-extrabold text-slate-800 dark:text-slate-200">
                사용 {poolSummary.usedDays}/{poolSummary.grant.totalDays}일 (잔여 {poolSummary.remainingDays}일)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${poolSummary.grant.totalDays > 0 ? Math.min(100, (poolSummary.usedDays / poolSummary.grant.totalDays) * 100) : 0}%`,
                  backgroundColor: CATEGORY_META[poolSummary.grant.category].hex,
                }}
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              기간: {poolSummary.grant.usableFrom} ~ {poolSummary.grant.expiresOn}
              {poolSummary.grant.kind === 'annual' ? ' · 진급 전 소진 필수 (이월 불가)' : ''}
            </p>
          </div>
        )}

        {/* Concise rule hint for outing/off/visit_outing */}
        {!showAllGrants && focusedCategory === 'outing' && (
          isHolidayOrWeekend ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-3 space-y-2">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                {selectedDate}은 {holidayName ? `공휴일(${holidayName})` : '주말'}이라 일반 외출을 사용할 수 없습니다.
              </p>
              <button
                type="button"
                onClick={() => setFocusedCategory('visit_outing')}
                className="inline-flex min-h-8 items-center justify-center rounded-lg border border-cyan-300 dark:border-cyan-700 bg-cyan-600 px-3 text-xs font-bold text-white hover:bg-cyan-700"
              >
                면회외출 목록 보기
              </button>
            </div>
          ) : (
            <p className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-xs text-slate-600 dark:text-slate-300">
              일반 외출은 평일에만 사용할 수 있으며 휴가 일수에서 차감되지 않습니다.
            </p>
          )
        )}
        {!showAllGrants && focusedCategory === 'off' && (
          <p className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-xs text-slate-600 dark:text-slate-300">
            근무 OFF는 휴가 일수 및 연속 출타 블록에 포함되지 않습니다.
          </p>
        )}
        {!showAllGrants && focusedCategory === 'visit_outing' && !isHolidayOrWeekend && (
          <p className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
            선택한 날짜({selectedDate})는 평일입니다. 면회외출은 주말·공휴일에만 연결할 수 있습니다.
          </p>
        )}
        {!showAllGrants &&
          focusedCategory !== null &&
          MULTI_GRANT_CATEGORIES.has(focusedCategory) &&
          !(
            (focusedCategory === 'visit_outing' && isCurrentVisitOuting) ||
            (focusedCategory !== 'visit_outing' &&
              entry?.category === focusedCategory &&
              Boolean(entry?.grantId))
          ) && (
            <p className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
              아래 항목을 탭하면 {selectedDate}에 바로 연결됩니다.
            </p>
          )}

        {/* Filtered grant items */}
        {(!isAnnualOrOffOrOuting || showAllGrants) && (
          displayGrants.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p>
                {focusedCategory === 'consolation'
                  ? '등록된 위로 휴가가 없습니다. 설정에서 첫 크루 위로 시작 월을 입력하거나 위 + 추가 버튼을 눌러보세요.'
                  : focusedCategory === 'reward'
                    ? '등록된 포상·마일리지 휴가가 없습니다. 위 + 추가 버튼으로 바로 기록할 수 있습니다.'
                    : focusedCategory === 'visit_outing'
                      ? '등록된 면회외출이 없습니다. 설정에서 첫 면회외출 시작 월을 입력해 주세요.'
                      : !focusedCategory && !showAllGrants
                        ? '이 날짜에 바로 쓸 수 있는 항목이 없습니다.'
                        : '표시할 세부 항목이 없습니다.'}
              </p>
              {canQuickAdd && !showQuickAdd && (
                <button
                  type="button"
                  onClick={() => setShowQuickAdd(true)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  새 {QUICK_ADD_LABEL[focusedCategory!]} 추가하기
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto pr-1">
              {displayGrants.map((s) => {
                const g = s.grant;
                const dotHex =
                  g.kind === 'visit_outing' ? VISIT_OUTING_META.hex : CATEGORY_META[g.category].hex;
                const isLinkedHere = entry?.grantId === g.id;
                const eligible = isGrantEligibleForDate(
                  s,
                  selectedDate,
                  enclosingBlock,
                  validation.absenceBlocks,
                  validation.schedule,
                  isLinkedHere,
                );
                const exhausted = s.remainingDays === 0 && !isLinkedHere;

                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      if (g.kind === 'performance') {
                        const isFullConsecutiveTriple =
                          isLinkedHere &&
                          s.assignedDates.length === 3 &&
                          diffDays(s.assignedDates[0], s.assignedDates[1]) === 1 &&
                          diffDays(s.assignedDates[1], s.assignedDates[2]) === 1;
                        if (isFullConsecutiveTriple) {
                          showToast(`${g.label}은 이미 이 날짜에 연결되어 있습니다.`);
                          return;
                        }
                        paintPerformanceTriple(selectedDate, g.id);
                        return;
                      }
                      if (g.kind === 'visit_outing') {
                        if (!isHolidayOrWeekend) {
                          showToast('면회외출은 주말·공휴일에만 사용할 수 있습니다.');
                          return;
                        }
                        if (
                          (g.usableFrom && selectedDate < g.usableFrom) ||
                          (g.expiresOn && selectedDate > g.expiresOn)
                        ) {
                          showToast(`${g.label} 사용 기간(${g.usableFrom} ~ ${g.expiresOn})을 벗어났습니다.`);
                          return;
                        }
                        setDayEntry(selectedDate, 'outing', g.id);
                        showToast(`${selectedDate} → ${g.label} 연결됨`);
                        return;
                      }
                      setDayEntry(selectedDate, g.category, g.id);
                      showToast(`${selectedDate} → ${g.label} 연결됨`);
                    }}
                    className={`flex min-h-10 items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition-all active:scale-[0.99] ${
                      isLinkedHere
                        ? 'border-blue-600 dark:border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
                        : exhausted
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 opacity-65'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: dotHex }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-bold">{g.label}</span>
                        {g.isSixthStep && (
                          <span className="rounded bg-purple-100 dark:bg-purple-950/80 px-1 py-0.5 text-[10px] font-bold text-purple-800 dark:text-purple-200">
                            6호봉
                          </span>
                        )}
                        {eligible && !isLinkedHere && (
                          <span className="rounded bg-emerald-50 dark:bg-emerald-950/70 px-1 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            가능
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {g.kind === 'crew'
                          ? `${formatShortDate(g.requiresBlockStartOnOrAfter!)} 출영 ~ ${formatShortDate(g.expiresOn!)}`
                          : g.kind === 'visit_outing'
                            ? `${formatShortDate(g.usableFrom!)} ~ ${formatShortDate(g.expiresOn!)} · 주말·공휴일`
                            : g.expiresOn
                              ? `~ ${formatShortDate(g.expiresOn)}`
                              : g.isSixthStep
                                ? '다음 계급 첫 휴가까지'
                                : '기한 없음'}
                        {' · '}
                        잔여 {s.remainingDays}/{g.totalDays}일
                      </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-blue-700 dark:text-blue-400">
                      {isLinkedHere ? '연결됨' : g.kind === 'performance' ? '3일 배치' : '연결'}
                    </span>
                  </button>
                );
              })}
            </div>
          )
        )}

        {/* Escape hatch for unlinked consolation / reward placement */}
        {!showAllGrants && (focusedCategory === 'consolation' || focusedCategory === 'reward') && (
          <button
            type="button"
            onClick={() => {
              setDayEntry(selectedDate, focusedCategory);
              showToast(`${selectedDate} · ${CATEGORY_META[focusedCategory].label} (미연결)`);
            }}
            className="w-full min-h-8 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            항목 연결 없이 바로 배치
          </button>
        )}
        </div>
      </div>
    </div>
  );
}

interface TripModalProps {
  open: boolean;
  onClose: () => void;
}

export function TripRecommendModal({ open, onClose }: TripModalProps) {
  const { state, selectedDate, validation, applyRecommendedTrip } = usePlannerStore();
  const [startDate, setStartDate] = useState(selectedDate);
  const [endDate, setEndDate] = useState(addDays(selectedDate, 2));

  // Sync modal date range to currently selected calendar date each time it opens
  useEffect(() => {
    if (!open) return;
    setStartDate(selectedDate);
    setEndDate(addDays(selectedDate, 2));
  }, [open, selectedDate]);

  const occupiedDates = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) return [];
    return findOccupiedDatesInRange(startDate, endDate, state.dayEntries);
  }, [startDate, endDate, state.dayEntries]);

  const recommended = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) return [];
    return recommendAllocationsForRange(
      startDate,
      endDate,
      validation.grants,
      validation.summaries,
      validation.schedule,
      state.dayEntries,
    );
  }, [startDate, endDate, validation.grants, validation.summaries, validation.schedule, state.dayEntries]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 dark:bg-black/75 p-0 sm:p-4 animate-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trip-modal-title"
    >
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200 dark:border-slate-800 safe-bottom max-h-[88vh] overflow-y-auto animate-modal-in">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 id="trip-modal-title" className="truncate text-lg font-bold text-slate-900 dark:text-slate-100">
              기간으로 출타 자동 추가
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mb-3 text-xs text-slate-600 dark:text-slate-400">
          만료가 임박한 순서(성과제 3일 → 크루위로 → 마일리지 → 기한부 기타 → 해당 계급 연가)로 자동 조합합니다.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <div className="min-w-0">
            <label htmlFor="trip-start" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              출영일
            </label>
            <input
              id="trip-start"
              type="date"
              value={startDate}
              onChange={(e) => {
                const v = e.target.value;
                setStartDate(v);
                if (v && v > endDate) setEndDate(v);
              }}
              className="flex items-center w-full max-w-full min-w-0 min-h-11 appearance-none rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="trip-end" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              복귀일
            </label>
            <input
              id="trip-end"
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="flex items-center w-full max-w-full min-w-0 min-h-11 appearance-none rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="mb-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3">
          {occupiedDates.length > 0 && (
            <p className="mb-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
              기존 일정 {occupiedDates.length}일({occupiedDates.map(formatShortDate).join(', ')})은 덮어쓰지 않고 유지하며 빈 날짜만 추천합니다.
            </p>
          )}
          <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
            추천 조합 ({recommended.reduce((a, r) => a + r.dates.length, 0)}일)
          </div>
          {recommended.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              이 기간에 자동 배정할 수 있는 잔여 휴가가 없습니다. 날짜를 조정하거나 달력에서 직접 입력해 주세요.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {recommended.map((rec) => {
                const meta = CATEGORY_META[rec.category];
                return (
                  <li
                    key={rec.grantId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 px-3 py-2 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="rounded px-1.5 py-0.5 font-bold shrink-0"
                        style={{ backgroundColor: meta.hex, color: meta.textHex }}
                      >
                        {rec.label}
                      </span>
                      <span className="truncate text-slate-600 dark:text-slate-300">
                        {rec.dates.map(formatShortDate).join(', ')}
                      </span>
                    </div>
                    <span className="font-bold text-slate-900 dark:text-slate-100 shrink-0">{rec.dates.length}일</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <button
          type="button"
          disabled={recommended.length === 0}
          onClick={() => {
            applyRecommendedTrip(recommended);
            onClose();
          }}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          이 조합으로 달력에 적용하기
        </button>
      </div>
    </div>
  );
}
