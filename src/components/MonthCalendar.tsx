import { useMemo } from 'react';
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
import { CATEGORY_META } from '../predy/palette';
import { usePlannerStore, type ActiveBrush } from '../state/usePlannerStore';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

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
    paintPerformanceTriple,
    showToast,
  } = usePlannerStore();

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
      { category: 'outing', label: '외출' },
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
          s.remainingDays > 0 &&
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

    return items;
  }, [validation.summaries, visibleMonth]);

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
      } else {
        setDayEntry(iso, activeBrush.category, activeBrush.grantId);
        showToast(`${iso} · ${activeBrush.label}`);
      }
      return;
    }

    onSelectDateMobile?.();
  };

  const monthBtnClass =
    'flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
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
          <h2 className="min-w-[116px] text-center text-lg font-extrabold text-slate-900 sm:text-xl">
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
            className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            오늘
          </button>
          <button
            type="button"
            onClick={onOpenTripModal}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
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
              className={`min-h-9 shrink-0 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {Number(ym.slice(5, 7))}월
              {ym.endsWith('-01') ? `(${ym.slice(2, 4)})` : ''}
            </button>
          );
        })}
      </div>

      {/* Quick 1-Tap Paint Brush Bar */}
      <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-2">
        <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
            <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
            {activeBrush
              ? `칠하기 모드: ${activeBrush.label} (날짜 탭으로 적용${activeBrush.category === 'performance' ? ', 3일 자동 배치' : ''})`
              : '원탭 칠하기 (항목 선택 후 날짜 탭)'}
          </span>
          {activeBrush && (
            <button
              type="button"
              onClick={() => setActiveBrush(null)}
              className="rounded-md bg-white px-2 py-0.5 text-xs font-bold text-slate-700 border border-slate-200"
            >
              해제
            </button>
          )}
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {quickBrushes.map((b) => {
            const isSelected =
              activeBrush?.label === b.label && activeBrush?.grantId === b.grantId;
            const meta = CATEGORY_META[b.category];
            return (
              <button
                key={`${b.category}:${b.grantId ?? b.label}`}
                type="button"
                onClick={() => setActiveBrush(isSelected ? null : b)}
                className={`min-h-9 shrink-0 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                  isSelected
                    ? 'border-slate-900 ring-2 ring-slate-900/20'
                    : 'border-slate-200 opacity-95 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: meta.hex,
                  color: meta.textHex,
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
            className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold ${
              activeBrush?.label === '지우개'
                ? 'border-red-600 bg-red-50 text-red-700 ring-2 ring-red-600/20'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            지우개
          </button>
        </div>
      </div>

      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-slate-200 pb-1.5 text-center text-xs font-bold">
        {WEEKDAYS.map((wd, idx) => (
          <div
            key={wd}
            className={
              idx === 0 ? 'text-red-600' : idx === 6 ? 'text-blue-600' : 'text-slate-600'
            }
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-1 pt-1.5">
        {cells.map((iso, idx) => {
          if (!iso) {
            return <div key={`empty-${idx}`} className="min-h-[60px] sm:min-h-[76px]" />;
          }
          const dayNum = Number(iso.slice(8, 10));
          const col = idx % 7;
          const entry = state.dayEntries[iso];
          const resolved = validation.allocation.resolvedDays[iso];
          const isSelected = iso === selectedDate;
          const isToday = iso === todayKST;
          const errorTitle = errorDates.get(iso);
          const markers = markersByDate.get(iso) ?? [];
          const meta = entry ? CATEGORY_META[entry.category] : null;
          const outOfService =
            iso < schedule.enlistmentDate || iso > schedule.dischargeDate;

          let grantShort = meta?.shortLabel ?? '';
          if (entry && resolved?.effectiveGrantId) {
            const g = validation.summaryMap[resolved.effectiveGrantId]?.grant;
            if (g?.kind === 'performance') grantShort = `성과${g.cycleIndex}`;
            else if (g?.kind === 'crew') grantShort = `${Number(g.crewMonth!.slice(5, 7))}크루`;
            else if (g?.kind === 'mileage') grantShort = `마일${g.rankOrdinal}`;
            else if (g?.kind === 'custom') grantShort = g.label.slice(0, 4);
          }

          return (
            <button
              key={iso}
              type="button"
              onClick={() => handleCellTap(iso)}
              aria-label={`${iso}${entry ? ` ${meta?.label}` : ''}${errorTitle ? ` 경고: ${errorTitle}` : ''}`}
              aria-pressed={isSelected}
              className={`relative flex min-h-[60px] sm:min-h-[76px] flex-col items-stretch justify-start rounded-xl border p-1 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                errorTitle
                  ? 'border-red-500 bg-red-50/50 ring-1 ring-red-400'
                  : isSelected
                    ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20'
                    : outOfService
                      ? 'border-slate-100 bg-slate-50/70 opacity-60'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-0.5">
                <span
                  className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold ${
                    isToday
                      ? 'bg-blue-600 text-white'
                      : col === 0
                        ? 'text-red-600'
                        : col === 6
                          ? 'text-blue-600'
                          : 'text-slate-800'
                  }`}
                >
                  {dayNum}
                </span>
                {errorTitle && (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
                )}
              </div>

              {meta && (
                <span
                  className="mt-1 block truncate rounded-md px-1 py-0.5 text-center text-[11px] font-bold leading-tight sm:text-xs"
                  style={{ backgroundColor: meta.hex, color: meta.textHex }}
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
                          ? 'bg-blue-50 text-blue-700'
                          : mk.tone === 'purple'
                            ? 'bg-purple-50 text-purple-700'
                            : mk.tone === 'teal'
                              ? 'bg-teal-50 text-teal-800'
                              : 'bg-amber-50 text-amber-800'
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
    </section>
  );
}
