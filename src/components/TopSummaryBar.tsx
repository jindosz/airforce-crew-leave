import { AlertTriangle, Clock, RotateCcw, ShieldAlert, Undo2 } from 'lucide-react';
import { usePlannerStore } from '../state/usePlannerStore';

interface Props {
  onOpenWarnings: () => void;
}

export function TopSummaryBar({ onOpenWarnings }: Props) {
  const {
    state,
    stats,
    validation,
    todayKST,
    referenceDate,
    isSimulatingRefDate,
    setReferenceDateSimulation,
    canUndo,
    undoLastAction,
  } = usePlannerStore();

  const cohortText = state.profile.cohort ? `${state.profile.cohort}기` : '직접입력';
  const nameText = state.profile.name.trim() || '공군 병사';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur safe-top safe-x">
      <div className="mx-auto max-w-[1440px] px-3 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Identity & rank */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-xs font-extrabold text-white">
              {cohortText.replace('기', '')}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-bold text-slate-900 sm:text-base">
                  {nameText}
                </span>
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">
                  {stats.rankInfo.displayLabel}
                </span>
                <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-xs font-bold text-blue-700">
                  전역 D-{stats.remainingDays}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600">
                <span>복무율 {stats.progressPct.toFixed(1)}%</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  국방시계 {stats.militaryClock}
                </span>
                <span className="hidden sm:inline">실근무 {stats.actualWorkDays}일</span>
                {stats.nextTripDDay !== null && (
                  <span className="font-semibold text-blue-700">
                    다음 휴가 D-{stats.nextTripDDay}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Actions & warnings */}
          <div className="flex items-center gap-1.5">
            {canUndo && (
              <button
                type="button"
                onClick={undoLastAction}
                className="flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                aria-label="직전 변경 실행취소"
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">실행취소</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenWarnings}
              className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                validation.counts.error > 0
                  ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                  : validation.counts.warning > 0
                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
              aria-label={`짤림 경고 ${validation.counts.error}건, 임박 ${validation.counts.warning}건 보기`}
            >
              {validation.counts.error > 0 ? (
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {validation.counts.error > 0
                  ? `짤림 ${validation.counts.error}`
                  : validation.counts.warning > 0
                    ? `임박 ${validation.counts.warning}`
                    : '이상없음'}
              </span>
              {validation.counts.error > 0 && validation.counts.warning > 0 && (
                <span className="rounded bg-amber-100 px-1 py-0.5 text-[11px] font-semibold text-amber-800">
                  임박 {validation.counts.warning}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Service progress bar + reference-date simulation strip */}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="h-2 min-w-[120px] flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(0, stats.progressPct))}%` }}
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <label htmlFor="ref-date-sim" className="hidden text-slate-600 md:inline">
              기준일:
            </label>
            <input
              id="ref-date-sim"
              type="date"
              value={referenceDate}
              onChange={(e) => {
                const v = e.target.value;
                setReferenceDateSimulation(v && v !== todayKST ? v : null);
              }}
              aria-label="경고 계산 기준일 시뮬레이션"
              className={`min-h-8 rounded-lg border px-2 text-xs font-medium ${
                isSimulatingRefDate
                  ? 'border-amber-400 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            />
            {isSimulatingRefDate && (
              <button
                type="button"
                onClick={() => setReferenceDateSimulation(null)}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-amber-100 px-2 text-xs font-semibold text-amber-900 hover:bg-amber-200"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                오늘
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
