import { AlertTriangle, Clock, Moon, RotateCcw, ShieldAlert, Sun, Undo2 } from 'lucide-react';
import { usePlannerStore } from '../state/usePlannerStore';
import { useTheme } from '../state/useTheme';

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
  const { resolvedTheme, toggleTheme } = useTheme();

  const cohortText = state.profile.cohort ? `${state.profile.cohort}기` : '직접입력';
  const nameText = state.profile.name.trim() || '공군 병사';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur safe-top safe-x">
      <div className="mx-auto max-w-[1440px] px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Identity & rank */}
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-xs font-extrabold text-white">
              {cohortText.replace('기', '')}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">
                  {nameText}
                </span>
                <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {stats.rankInfo.displayLabel}
                </span>
                <span className="shrink-0 whitespace-nowrap rounded-md bg-blue-50 dark:bg-blue-950/70 px-1.5 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-300">
                  전역 D-{stats.remainingDays}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                <span className="whitespace-nowrap">복무율 {stats.progressPct.toFixed(1)}%</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  국방시계 {stats.militaryClock}
                </span>
                <span className="hidden sm:inline whitespace-nowrap">실근무 {stats.actualWorkDays}일</span>
                {stats.nextTripDDay !== null && (
                  <span className="whitespace-nowrap font-semibold text-blue-700 dark:text-blue-400">
                    다음 휴가 D-{stats.nextTripDDay}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Actions & warnings */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all active:scale-95"
              aria-label={resolvedTheme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
              title={resolvedTheme === 'dark' ? '라이트 모드' : '다크 모드'}
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {canUndo && (
              <button
                type="button"
                onClick={undoLastAction}
                className="flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all active:scale-95"
                aria-label="직전 변경 실행취소"
              >
                <Undo2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">실행취소</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenWarnings}
              className={`flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-all active:scale-95 ${
                validation.counts.error > 0
                  ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60'
                  : validation.counts.warning > 0
                    ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                    : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
              }`}
              aria-label={`짤림 경고 ${validation.counts.error}건, 임박 ${validation.counts.warning}건 보기`}
            >
              {validation.counts.error > 0 ? (
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {validation.counts.error > 0
                  ? `짤림 ${validation.counts.error}`
                  : validation.counts.warning > 0
                    ? `임박 ${validation.counts.warning}`
                    : '이상없음'}
              </span>
              {validation.counts.error > 0 && validation.counts.warning > 0 && (
                <span className="rounded bg-amber-100 dark:bg-amber-900/70 px-1 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                  임박 {validation.counts.warning}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Service progress bar + reference-date simulation strip */}
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <div className="h-2 min-w-[100px] flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
            <div
              className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(0, stats.progressPct))}%` }}
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 text-xs">
            <label htmlFor="ref-date-sim" className="hidden text-slate-600 dark:text-slate-400 md:inline">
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
              className={`inline-flex items-center w-auto max-w-full min-h-8 appearance-none rounded-lg border px-2.5 text-xs font-medium ${
                isSimulatingRefDate
                  ? 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            />
            {isSimulatingRefDate && (
              <button
                type="button"
                onClick={() => setReferenceDateSimulation(null)}
                className="inline-flex min-h-8 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg bg-amber-100 dark:bg-amber-900/70 px-2 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-800/70"
              >
                <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                오늘
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
