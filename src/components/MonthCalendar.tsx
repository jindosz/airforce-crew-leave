import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Paintbrush,
  Plus,
} from 'lucide-react';
import {
  addMonthsToYearMonth,
  daysInMonth,
  formatYearMonthKR,
  getDayOfWeek,
  listMonthsBetween,
  toYearMonth,
} from '../domain/date';
import { getKoreanHolidayName, isWeekendOrHoliday } from '../domain/holidays';
import { CATEGORY_META, VISIT_OUTING_META } from '../predy/palette';
import { usePlannerStore, type ActiveBrush } from '../state/usePlannerStore';
import type { YearMonth } from '../domain/types';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const SWIPE_MOVE_THRESHOLD_PX = 14;
const SWIPE_TRIGGER_PX = 50;
const SWIPE_EDGE_GUARD_PX = 24;

interface Props {
  onOpenTripModal: () => void;
  onSelectDateMobile?: () => void;
}

export function MonthCalendar({ onOpenTripModal, onSelectDateMobile }: Props) {
  const {
    state,
    validation,
    todayKST,
    selectedDate,
    visibleMonth,
    setVisibleMonth,
    setSelectedDate,
    activeBrush,
    setActiveBrush,
    setDayEntry,
    removeDayEntry,
    removeEntriesByGrantId,
    paintPerformanceTriple,
    showToast,
  } = usePlannerStore();

  const [monthAnim, setMonthAnim] = useState<{ ym: YearMonth; dir: 'next' | 'prev' | null }>({
    ym: visibleMonth,
    dir: null,
  });
  if (monthAnim.ym !== visibleMonth) {
    setMonthAnim({
      ym: visibleMonth,
      dir: visibleMonth > monthAnim.ym ? 'next' : 'prev',
    });
  }

  const gridRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    axis: 'x' | 'y' | null;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const snapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, []);

  const clearGridInlineStyle = () => {
    const el = gridRef.current;
    if (!el) return;
    el.style.transition = '';
    el.style.transform = '';
    el.style.opacity = '';
  };

  const snapGridBack = () => {
    const el = gridRef.current;
    if (!el) return;
    el.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out';
    el.style.transform = 'translateX(0px)';
    el.style.opacity = '1';
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
    }
    snapTimerRef.current = window.setTimeout(() => {
      clearGridInlineStyle();
      snapTimerRef.current = null;
    }, 190);
  };

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scheduleSuppressReset = () => {
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
    }
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressTimerRef.current = null;
    }, 350);
  };

  const { schedule } = validation;
  const serviceMonths = useMemo(
    () =>
      listMonthsBetween(
        toYearMonth(schedule.enlistmentDate),
        toYearMonth(schedule.dischargeDate),
      ),
    [schedule.enlistmentDate, schedule.dischargeDate],
  );

  // Build error date map for quick visual flagging on calendar cells
  const errorDates = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of validation.warnings) {
      if (w.severity !== 'error') continue;
      if (w.dates) {
        for (const d of w.dates) map.set(d, w.title);
      } else if (w.date) {
        map.set(w.date, w.title);
      }
    }
    return map;
  }, [validation.warnings]);

  // Build milestone/expiry marker labels per date
  const markersByDate = useMemo(() => {
    const map = new Map<string, Array<{ label: string; tone: 'blue' | 'purple' | 'teal' | 'amber' }>>();
    const push = (d: string, label: string, tone: 'blue' | 'purple' | 'teal' | 'amber') => {
      const list = map.get(d) ?? [];
      list.push({ label, tone });
      map.set(d, list);
    };

    push(schedule.enlistmentDate, '입대', 'blue');
    push(schedule.graduationDate, '수료', 'blue');
    push(schedule.pfcDate, '일병', 'blue');
    push(schedule.cplDate, '상병', 'blue');
    push(schedule.sgtDate, '병장', 'blue');
    push(schedule.dischargeDate, '전역', 'blue');

    for (const g of validation.grants) {
      if (g.kind === 'performance' && !g.unusableShortWindow) {
        if (g.generatedOn) push(g.generatedOn, `성과${g.cycleIndex}`, 'purple');
        if (g.expiresOn && g.expiresOn !== schedule.dischargeDate) {
          push(g.expiresOn, `성과${g.cycleIndex} 마감`, 'amber');
        }
      } else if (g.kind === 'crew' && g.expiresOn) {
        const s = validation.summaryMap[g.id];
        if (s && s.remainingDays > 0) {
          push(g.expiresOn, `${g.label.replace(' 크루위로', '')}크루 마감`, 'teal');
        }
      } else if (g.kind === 'visit_outing' && !g.unusableShortWindow) {
        const s = validation.summaryMap[g.id];
        const deadline = s?.effectiveDeadline ?? g.expiresOn;
        if (s && s.remainingDays > 0 && deadline) {
          push(deadline, `면회${g.cycleIndex} 마감`, 'teal');
        }
      }
    }
    return map;
  }, [schedule, validation.grants, validation.summaryMap]);

  // Build quick-brush options tailored to current visible month
  const quickBrushes = useMemo<ActiveBrush[]>(() => {
    const items: ActiveBrush[] = [
      { category: 'annual_pfc', grantId: 'annual:pfc', label: '일병 연가' },
      { category: 'annual_cpl', grantId: 'annual:cpl', label: '상병 연가' },
      { category: 'annual_sgt', grantId: 'annual:sgt', label: '병장 연가' },
      { category: 'outing', label: '외출(평일)' },
      { category: 'off', label: 'OFF' },
      { category: 'official', label: '공가' },
      { category: 'petition', label: '청원' },
      { category: 'job', grantId: 'job:default', label: '구직' },
    ];

    const monthStart = `${visibleMonth}-01`;
    const monthEnd = `${visibleMonth}-${String(daysInMonth(Number(visibleMonth.slice(0, 4)), Number(visibleMonth.slice(5, 7)))).padStart(2, '0')}`;

    const perfOptions = validation.summaries
      .filter(
        (s) =>
          s.grant.kind === 'performance' &&
          !s.grant.unusableShortWindow &&
          s.grant.usableFrom &&
          s.grant.expiresOn &&
          s.grant.usableFrom <= monthEnd &&
          s.grant.expiresOn >= monthStart,
      )
      .slice(0, 2);
    for (const p of perfOptions) {
      items.unshift({
        category: 'performance',
        grantId: p.grant.id,
        label: `${p.grant.label}(3일)`,
      });
    }

    const crewOptions = validation.summaries
      .filter(
        (s) =>
          s.grant.kind === 'crew' &&
          (s.remainingDays > 0 || activeBrush?.grantId === s.grant.id) &&
          s.grant.usableFrom &&
          s.grant.expiresOn &&
          s.grant.usableFrom <= monthEnd &&
          s.grant.expiresOn >= monthStart,
      )
      .slice(0, 2);
    for (const c of crewOptions) {
      items.unshift({
        category: 'consolation',
        grantId: c.grant.id,
        label: c.grant.label,
      });
    }

    const visitOptions = validation.summaries
      .filter(
        (s) =>
          s.grant.kind === 'visit_outing' &&
          !s.grant.unusableShortWindow &&
          (s.remainingDays > 0 || activeBrush?.grantId === s.grant.id) &&
          s.grant.usableFrom &&
          s.grant.expiresOn &&
          s.grant.usableFrom <= monthEnd &&
          s.grant.expiresOn >= monthStart,
      )
      .slice(0, 2);
    for (const v of visitOptions) {
      items.unshift({
        category: 'outing',
        grantId: v.grant.id,
        label: v.grant.label,
      });
    }

    return items;
  }, [validation.summaries, visibleMonth, activeBrush?.grantId]);

  const [yStr, mStr] = visibleMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const dim = daysInMonth(year, month);
  const firstDow = getDayOfWeek(`${visibleMonth}-01`);

  const cells: Array<string | null> = [];
  for (let i = 0; i < firstDow; i += 1) cells.push(null);
  for (let d = 1; d <= dim; d += 1) {
    cells.push(`${visibleMonth}-${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const handleCellTap = (iso: string) => {
    setSelectedDate(iso);

    if (activeBrush) {
      if (activeBrush.category === 'performance' && activeBrush.grantId) {
        const existing = state.dayEntries[iso];
        if (
          existing &&
          existing.category === 'performance' &&
          existing.grantId === activeBrush.grantId
        ) {
          removeEntriesByGrantId(activeBrush.grantId);
          showToast(`${activeBrush.label} 배치를 해제했습니다.`);
          return;
        }
        paintPerformanceTriple(iso, activeBrush.grantId);
        return;
      }
      if (activeBrush.label === '지우개') {
        removeDayEntry(iso);
        return;
      }
      const existing = state.dayEntries[iso];
      if (
        existing &&
        existing.category === activeBrush.category &&
        existing.grantId === activeBrush.grantId
      ) {
        removeDayEntry(iso);
        return;
      }

      if (activeBrush.category === 'outing' && activeBrush.grantId?.startsWith('visit:')) {
        if (!isWeekendOrHoliday(iso)) {
          showToast('면회외출은 주말·공휴일에만 사용할 수 있습니다.');
          return;
        }
        const grant = validation.summaryMap[activeBrush.grantId]?.grant;
        if (
          grant &&
          ((grant.usableFrom && iso < grant.usableFrom) || (grant.expiresOn && iso > grant.expiresOn))
        ) {
          showToast(`${grant.label} 사용 기간(${grant.usableFrom} ~ ${grant.expiresOn})을 벗어났습니다.`);
          return;
        }
      } else if (activeBrush.category === 'outing' && isWeekendOrHoliday(iso)) {
        showToast('일반 외출은 평일에만 사용할 수 있습니다. 주말·공휴일은 면회외출을 선택하세요.');
        return;
      }

      setDayEntry(iso, activeBrush.category, activeBrush.grantId);
      showToast(`${iso} · ${activeBrush.label}`);
      return;
    }

    onSelectDateMobile?.();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.pointerType === 'mouse') return;
    suppressClickRef.current = false;
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    clearGridInlineStyle();
    const width = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (e.clientX < SWIPE_EDGE_GUARD_PX || (width > 0 && e.clientX > width - SWIPE_EDGE_GUARD_PX)) {
      return;
    }
    swipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      axis: null,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const cur = swipeRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    const dx = e.clientX - cur.startX;
    const dy = e.clientY - cur.startY;
    if (Math.hypot(dx, dy) > SWIPE_MOVE_THRESHOLD_PX) {
      cur.moved = true;
      if (cur.axis === null) {
        cur.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      }
    }
    if (cur.axis === 'x' && gridRef.current && !prefersReducedMotion()) {
      const clamped = Math.max(-120, Math.min(120, dx * 0.65));
      gridRef.current.style.transition = 'none';
      gridRef.current.style.transform = `translateX(${clamped}px)`;
      gridRef.current.style.opacity = String(1 - Math.min(0.2, Math.abs(dx) / 500));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const cur = swipeRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    swipeRef.current = null;
    const dx = e.clientX - cur.startX;
    const dy = e.clientY - cur.startY;
    if (cur.moved || Math.hypot(dx, dy) > SWIPE_MOVE_THRESHOLD_PX) {
      suppressClickRef.current = true;
      scheduleSuppressReset();
    }
    const shouldSwitch =
      cur.axis !== 'y' &&
      Math.abs(dx) >= SWIPE_TRIGGER_PX &&
      Math.abs(dx) > Math.abs(dy) * 1.5;
    if (shouldSwitch) {
      clearGridInlineStyle();
      setVisibleMonth(addMonthsToYearMonth(visibleMonth, dx < 0 ? 1 : -1));
    } else if (cur.axis === 'x') {
      snapGridBack();
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const cur = swipeRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    swipeRef.current = null;
    if (cur.moved) {
      suppressClickRef.current = true;
      scheduleSuppressReset();
    }
    if (cur.axis === 'x') {
      snapGridBack();
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    suppressClickRef.current = false;
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }
  };

  const monthBtnClass =
    'flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors';

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4">
      {/* Month Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={monthBtnClass}
            onClick={() => setVisibleMonth(addMonthsToYearMonth(visibleMonth, -1))}
            aria-label="이전 달"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h2
            key={visibleMonth}
            className="min-w-[112px] text-center text-lg font-extrabold text-slate-900 dark:text-slate-100 sm:text-xl whitespace-nowrap animate-panel-in"
          >
            {formatYearMonthKR(visibleMonth)}
          </h2>
          <button
            type="button"
            className={monthBtnClass}
            onClick={() => setVisibleMonth(addMonthsToYearMonth(visibleMonth, 1))}
            aria-label="다음 달"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setVisibleMonth(toYearMonth(todayKST));
              setSelectedDate(todayKST);
            }}
            className="min-h-11 shrink-0 whitespace-nowrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            오늘
          </button>
          <button
            type="button"
            onClick={onOpenTripModal}
            className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            기간 출타 추가
          </button>
        </div>
      </div>

      {/* Service Month Jump Strip */}
      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {serviceMonths.map((ym) => {
          const active = ym === visibleMonth;
          return (
            <button
              key={ym}
              type="button"
              onClick={() => setVisibleMonth(ym)}
              className={`min-h-9 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {Number(ym.slice(5, 7))}월
              {ym.endsWith('-01') ? `(${ym.slice(2, 4)})` : ''}
            </button>
          );
        })}
      </div>

      {/* Quick 1-Tap Paint Brush Bar */}
      <div className="mb-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-2">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Paintbrush className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {activeBrush
              ? `칠하기 모드: ${activeBrush.label} (날짜 탭으로 적용${activeBrush.category === 'performance' ? ', 3일 자동 배치' : ''})`
              : '원탭 칠하기 (항목 선택 후 날짜 탭)'}
          </span>
          {activeBrush && (
            <button
              type="button"
              onClick={() => setActiveBrush(null)}
              className="shrink-0 whitespace-nowrap rounded-md bg-white dark:bg-slate-900 px-2 py-0.5 text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
            >
              해제
            </button>
          )}
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {quickBrushes.map((b) => {
            const isSelected =
              activeBrush?.label === b.label && activeBrush?.grantId === b.grantId;
            const isVisit = Boolean(b.grantId?.startsWith('visit:'));
            const bgHex = isVisit ? VISIT_OUTING_META.hex : CATEGORY_META[b.category].hex;
            const fgHex = isVisit ? VISIT_OUTING_META.textHex : CATEGORY_META[b.category].textHex;
            return (
              <button
                key={`${b.category}:${b.grantId ?? b.label}`}
                type="button"
                onClick={() => setActiveBrush(isSelected ? null : b)}
                className={`min-h-9 shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-xs font-bold transition-transform duration-100 active:scale-95 ${
                  isSelected
                    ? 'border-slate-900 dark:border-white ring-2 ring-slate-900/25 dark:ring-white/40'
                    : 'border-slate-200 dark:border-slate-700 opacity-95 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: bgHex,
                  color: fgHex,
                }}
              >
                {b.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() =>
              setActiveBrush(
                activeBrush?.label === '지우개'
                  ? null
                  : { category: 'off', label: '지우개' },
              )
            }
            className={`inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border px-2.5 text-xs font-bold ${
              activeBrush?.label === '지우개'
                ? 'border-red-600 dark:border-red-500 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 ring-2 ring-red-600/20'
                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Eraser className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            지우개
          </button>
        </div>
      </div>

      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 pb-1.5 text-center text-xs font-bold">
        {WEEKDAYS.map((wd, idx) => (
          <div
            key={wd}
            className={
              idx === 0
                ? 'text-red-600 dark:text-red-400'
                : idx === 6
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-400'
            }
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Calendar Grid (interactive finger-tracking swipe + slide animation) */}
      <div
        ref={gridRef}
        data-testid="calendar-grid"
        style={{ touchAction: 'pan-y pinch-zoom' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClickCapture={handleClickCapture}
        className="overflow-hidden"
      >
        <div
          key={visibleMonth}
          data-testid="calendar-month-panel"
          className={`grid grid-cols-7 gap-1 pt-1.5 ${
            monthAnim.dir === 'next'
              ? 'animate-slide-next'
              : monthAnim.dir === 'prev'
                ? 'animate-slide-prev'
                : ''
          }`}
        >
        {cells.map((iso, idx) => {
          if (!iso) {
            return <div key={`empty-${idx}`} className="min-h-[60px] sm:min-h-[76px]" />;
          }
          const dayNum = Number(iso.slice(8, 10));
          const col = idx % 7;
          const entry = state.dayEntries[iso];
          const resolved = validation.allocation.resolvedDays[iso];
          const resolvedGrant = resolved?.effectiveGrantId
            ? validation.summaryMap[resolved.effectiveGrantId]?.grant
            : undefined;
          const isVisitOuting =
            entry?.category === 'outing' && resolvedGrant?.kind === 'visit_outing';
          const holidayName = getKoreanHolidayName(iso);
          const isSelected = iso === selectedDate;
          const isToday = iso === todayKST;
          const errorTitle = errorDates.get(iso);
          const markers = markersByDate.get(iso) ?? [];
          const meta = entry ? CATEGORY_META[entry.category] : null;
          const badgeBg = isVisitOuting ? VISIT_OUTING_META.hex : meta?.hex;
          const badgeFg = isVisitOuting ? VISIT_OUTING_META.textHex : meta?.textHex;
          const outOfService =
            iso < schedule.enlistmentDate || iso > schedule.dischargeDate;

          let grantShort = isVisitOuting ? '면회' : meta?.shortLabel ?? '';
          if (entry && resolvedGrant) {
            if (resolvedGrant.kind === 'performance') grantShort = `성과${resolvedGrant.cycleIndex}`;
            else if (resolvedGrant.kind === 'crew')
              grantShort = `${Number(resolvedGrant.crewMonth!.slice(5, 7))}크루`;
            else if (resolvedGrant.kind === 'visit_outing')
              grantShort = resolvedGrant.cycleIndex ? `면회${resolvedGrant.cycleIndex}` : '면회';
            else if (resolvedGrant.kind === 'mileage')
              grantShort = `마일${resolvedGrant.rankOrdinal}`;
            else if (resolvedGrant.kind === 'custom') grantShort = resolvedGrant.label.slice(0, 4);
          }

          return (
            <button
              key={iso}
              type="button"
              onClick={() => handleCellTap(iso)}
              aria-label={`${iso}${holidayName ? ` ${holidayName}` : ''}${entry ? ` ${isVisitOuting ? VISIT_OUTING_META.label : meta?.label}` : ''}${errorTitle ? ` 경고: ${errorTitle}` : ''}`}
              aria-pressed={isSelected}
              className={`relative flex min-w-0 min-h-[60px] sm:min-h-[76px] flex-col items-stretch justify-start overflow-hidden rounded-xl border p-1 text-left transition-[background-color,border-color,transform] duration-100 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-blue-600 ${
                errorTitle
                  ? 'border-red-500 bg-red-50/50 dark:bg-red-950/35 ring-1 ring-red-400 dark:ring-red-700'
                  : isSelected
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/60 dark:bg-blue-950/40 ring-2 ring-blue-600/20'
                    : outOfService
                      ? 'border-slate-100 dark:border-slate-800/60 bg-slate-50/70 dark:bg-slate-900/50 opacity-60'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80'
              }`}
            >
              <div className="flex items-center justify-between gap-0.5 min-w-0">
                <span
                  className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-xs font-bold ${
                    isToday
                      ? 'bg-blue-600 text-white'
                      : col === 0 || holidayName
                        ? 'text-red-600 dark:text-red-400'
                        : col === 6
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {dayNum}
                </span>
                {errorTitle ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                ) : holidayName ? (
                  <span className="min-w-0 truncate text-[9px] font-bold text-red-600 dark:text-red-400">
                    {holidayName}
                  </span>
                ) : null}
              </div>

              {meta && badgeBg && badgeFg && (
                <span
                  key={`${entry.category}:${entry.grantId ?? ''}`}
                  className="mt-1 block truncate rounded-md px-1 py-0.5 text-center text-[11px] font-bold leading-tight sm:text-xs animate-badge-pop"
                  style={{ backgroundColor: badgeBg, color: badgeFg }}
                >
                  {grantShort}
                </span>
              )}

              {markers.length > 0 && (
                <div className="mt-auto flex flex-col gap-0.5 pt-0.5">
                  {markers.slice(0, 2).map((mk, mIdx) => (
                    <span
                      key={`${mk.label}-${mIdx}`}
                      className={`truncate rounded px-1 text-[9px] font-bold leading-tight sm:text-[10px] ${
                        mk.tone === 'blue'
                          ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                          : mk.tone === 'purple'
                            ? 'bg-purple-50 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300'
                            : mk.tone === 'teal'
                              ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                              : 'bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {mk.label}
                    </span>
                  ))}
                </div>
              )}
            </button>
          );
        })}
        </div>
      </div>
    </section>
  );
}
