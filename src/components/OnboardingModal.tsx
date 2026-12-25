import { useState } from 'react';
import { CalendarDays, ImagePlus, Plane } from 'lucide-react';
import { COHORT_PRESETS, estimateGraduationDate, getCohortPreset } from '../domain/cohorts';
import { addMonthsToYearMonth, isValidISODate, isValidYearMonth, toYearMonth } from '../domain/date';
import { usePlannerStore } from '../state/usePlannerStore';

interface Props {
  onRequestImport: () => void;
}

export function OnboardingModal({ onRequestImport }: Props) {
  const { completeOnboarding } = usePlannerStore();
  const defaultPreset = getCohortPreset(878)!;
  const defaultStartYM = addMonthsToYearMonth(toYearMonth(defaultPreset.graduationDate), 1);

  const [name, setName] = useState('');
  const [cohortMode, setCohortMode] = useState<'preset' | 'manual'>('preset');
  const [cohort, setCohort] = useState<number>(878);
  const [enlistmentDate, setEnlistmentDate] = useState(defaultPreset.enlistmentDate);
  const [graduationDate, setGraduationDate] = useState(defaultPreset.graduationDate);
  const [crewStartMonth, setCrewStartMonth] = useState(defaultStartYM);
  const [skipCrew, setSkipCrew] = useState(false);
  const [visitOutingStartMonth, setVisitOutingStartMonth] = useState(defaultStartYM);
  const [skipVisitOuting, setSkipVisitOuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPreset = cohortMode === 'preset' ? getCohortPreset(cohort) : undefined;

  const handleCohortChange = (nextCohort: number) => {
    setCohort(nextCohort);
    const p = getCohortPreset(nextCohort);
    if (p) {
      const nextStart = addMonthsToYearMonth(toYearMonth(p.graduationDate), 1);
      setEnlistmentDate(p.enlistmentDate);
      setGraduationDate(p.graduationDate);
      setCrewStartMonth(nextStart);
      setVisitOutingStartMonth(nextStart);
    }
  };

  const handleManualEnlistment = (value: string) => {
    setEnlistmentDate(value);
    if (isValidISODate(value)) {
      const est = estimateGraduationDate(value);
      const nextStart = addMonthsToYearMonth(toYearMonth(est), 1);
      setGraduationDate(est);
      setCrewStartMonth(nextStart);
      setVisitOutingStartMonth(nextStart);
    }
  };

  const handleSubmit = (openImportAfter: boolean) => {
    if (!isValidISODate(enlistmentDate)) {
      setError('입대일을 올바르게 입력해 주세요.');
      return;
    }
    if (!isValidISODate(graduationDate)) {
      setError('훈련단 수료일을 올바르게 입력해 주세요.');
      return;
    }
    if (graduationDate < enlistmentDate) {
      setError('훈련단 수료일은 입대일 이후여야 합니다.');
      return;
    }
    if (!skipCrew && !isValidYearMonth(crewStartMonth)) {
      setError('첫 크루 위로 시작 월을 선택해 주세요.');
      return;
    }
    if (!skipVisitOuting && !isValidYearMonth(visitOutingStartMonth)) {
      setError('첫 면회외출 시작 월을 선택해 주세요.');
      return;
    }
    setError(null);
    completeOnboarding(
      {
        name: name.trim(),
        cohort: cohortMode === 'preset' ? cohort : null,
        enlistmentDate,
        graduationDate,
        crewStartMonth: skipCrew ? null : crewStartMonth,
        visitOutingStartMonth: skipVisitOuting ? null : visitOutingStartMonth,
        annualQuotas: { pfc: 10, cpl: 8, sgt: 10, job: 2 },
      },
      openImportAfter,
    );
    if (openImportAfter) {
      onRequestImport();
    }
  };

  const inputClass =
    'w-full max-w-full min-w-0 min-h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-base text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20';
  const dateInputClass = `${inputClass} flex items-center appearance-none`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/75 p-4 safe-top safe-bottom animate-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 p-5 sm:p-6 border border-slate-200 dark:border-slate-800 animate-modal-in">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Plane className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 id="onboarding-title" className="text-xl font-bold text-slate-900 dark:text-slate-100">
              공군 크루제 휴가 계획
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              오프라인 지원 · 기기 내 안전 저장 · Predy 계획표 사진 불러오기
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="onb-name" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
              이름 (선택)
            </label>
            <input
              id="onb-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 홍길동"
              className={inputClass}
            />
          </div>

          <div>
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">기수 입력 방식</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setCohortMode('preset');
                  handleCohortChange(cohort);
                }}
                className={`min-h-11 min-w-0 rounded-xl border px-2 text-xs sm:text-sm leading-tight font-semibold transition-colors ${
                  cohortMode === 'preset'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                기수 선택 (860~894기)
              </button>
              <button
                type="button"
                onClick={() => setCohortMode('manual')}
                className={`min-h-11 min-w-0 rounded-xl border px-2 text-xs sm:text-sm leading-tight font-semibold transition-colors ${
                  cohortMode === 'manual'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                입대일 직접 입력
              </button>
            </div>
          </div>

          {cohortMode === 'preset' ? (
            <div>
              <label htmlFor="onb-cohort" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                기수 선택
              </label>
              <select
                id="onb-cohort"
                value={cohort}
                onChange={(e) => handleCohortChange(Number(e.target.value))}
                className={inputClass}
              >
                {COHORT_PRESETS.map((p) => (
                  <option key={p.cohort} value={p.cohort}>
                    {p.cohort}기 ({p.enlistmentDate} 입대{p.confirmed ? '' : ' · 잠정'})
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                입대 {enlistmentDate} · 훈련단 수료 {graduationDate}
                {selectedPreset?.note ? ` · ${selectedPreset.note}` : ''}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="onb-enlist" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  입대일
                </label>
                <input
                  id="onb-enlist"
                  type="date"
                  value={enlistmentDate}
                  onChange={(e) => handleManualEnlistment(e.target.value)}
                  className={dateInputClass}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="onb-grad" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  훈련단 수료일
                </label>
                <input
                  id="onb-grad"
                  type="date"
                  value={graduationDate}
                  onChange={(e) => setGraduationDate(e.target.value)}
                  className={dateInputClass}
                />
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="onb-crew" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                첫 크루 위로 시작 월
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 min-h-8 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={skipCrew}
                  onChange={(e) => setSkipCrew(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                나중에 설정
              </label>
            </div>
            {!skipCrew && (
              <>
                <input
                  id="onb-crew"
                  type="month"
                  value={crewStartMonth}
                  onChange={(e) => setCrewStartMonth(e.target.value)}
                  className={dateInputClass}
                />
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                  예: 2026-06 선택 시 6월 크루위로(7/1 출영 ~ 8/31)부터 매달 1일씩 자동 추가됩니다.
                </p>
              </>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="onb-visit" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                첫 면회외출 시작 월
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 min-h-8 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={skipVisitOuting}
                  onChange={(e) => setSkipVisitOuting(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                나중에 설정
              </label>
            </div>
            {!skipVisitOuting && (
              <>
                <input
                  id="onb-visit"
                  type="month"
                  value={visitOutingStartMonth}
                  onChange={(e) => setVisitOutingStartMonth(e.target.value)}
                  className={dateInputClass}
                />
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                  3개월마다 1일씩 자동 생성되며 주말·공휴일에만 사용할 수 있습니다.
                </p>
              </>
            )}
          </div>

          {error && (
            <p
              className="rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 px-3 py-2 text-sm font-medium text-red-700 dark:text-red-300"
              role="alert"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-base font-bold text-white transition-colors hover:bg-blue-700"
            >
              <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />
              바로 시작하기
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(true)}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-4 text-sm font-semibold text-blue-700 dark:text-blue-300 transition-colors hover:bg-blue-100 dark:hover:bg-blue-900/60"
            >
              <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              기존 Predy 계획표 사진으로 바로 불러오기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
