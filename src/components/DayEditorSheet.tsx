import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Sparkles, Trash2, X } from 'lucide-react';
import { findOccupiedDatesInRange, recommendAllocationsForRange } from '../domain/allocate';
import { addDays, formatShortDate } from '../domain/date';
import { getKoreanHolidayName, isWeekendOrHoliday } from '../domain/holidays';
import { getRankInfo } from '../domain/service';
import type { LeaveCategory } from '../domain/types';
import { CATEGORY_META, PREDY_CATEGORIES, VISIT_OUTING_META } from '../predy/palette';
import { usePlannerStore } from '../state/usePlannerStore';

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
    paintPerformanceTriple,
    showToast,
  } = usePlannerStore();

  const entry = state.dayEntries[selectedDate];
  const resolved = validation.allocation.resolvedDays[selectedDate];
  const rankInfo = getRankInfo(selectedDate, validation.schedule);
  const holidayName = getKoreanHolidayName(selectedDate);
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

  // Eligible specific grants for linking
  const linkableGrants = useMemo(() => {
    return validation.summaries.filter((s) => {
      const g = s.grant;
      if (g.unusableShortWindow) return false;
      if (g.kind === 'annual' || g.kind === 'job') return false;
      return true;
    });
  }, [validation.summaries]);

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
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              연속 출타: {formatShortDate(enclosingBlock.startDate)} ~ {formatShortDate(enclosingBlock.endDate)}{' '}
              ({enclosingBlock.dates.length}일 · 출영일 {formatShortDate(enclosingBlock.startDate)})
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">등록된 출타 일정 없음</p>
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

      {/* Category quick grid */}
      <div>
        <span className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">종류 선택</span>
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-3 gap-1.5">
          {PREDY_CATEGORIES.map((cat: LeaveCategory) => {
            const meta = CATEGORY_META[cat];
            const isActive = entry?.category === cat && !(cat === 'outing' && isCurrentVisitOuting);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  if (cat === 'outing' && isWeekendOrHoliday(selectedDate)) {
                    showToast('일반 외출은 평일에만 사용할 수 있습니다. 주말·공휴일은 아래 면회외출로 연결하세요.');
                    return;
                  }
                  setDayEntry(selectedDate, cat);
                }}
                className={`min-h-10 min-w-0 truncate rounded-xl border px-1.5 text-xs font-bold transition-all active:scale-95 ${
                  isActive
                    ? 'border-slate-900 dark:border-white ring-2 ring-slate-900/25 dark:ring-white/40'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
                style={{ backgroundColor: meta.hex, color: meta.textHex }}
              >
                {cat === 'outing' ? '외출(평일)' : meta.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Assign specific grant */}
      <div>
        <span className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
          특정 휴가 항목으로 연결 (성과제 3일·크루위로·면회외출·마일리지·기타)
        </span>
        <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
          {linkableGrants.map((s) => {
            const g = s.grant;
            const dotHex = g.kind === 'visit_outing' ? VISIT_OUTING_META.hex : CATEGORY_META[g.category].hex;
            const isLinkedHere = entry?.grantId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  if (g.kind === 'performance') {
                    paintPerformanceTriple(selectedDate, g.id);
                    return;
                  }
                  if (g.kind === 'visit_outing') {
                    if (!isWeekendOrHoliday(selectedDate)) {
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
                className={`flex min-h-10 items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition-colors ${
                  isLinkedHere
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200'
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
                  {g.kind === 'performance' ? '3일 배치' : isLinkedHere ? '연결됨' : '연결'}
                </span>
              </button>
            );
          })}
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
