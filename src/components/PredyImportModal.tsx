import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ImagePlus, ShieldAlert, Upload, X } from 'lucide-react';
import { COHORT_PRESETS, getCohortPreset } from '../domain/cohorts';
import { isValidYearMonth, toYearMonth } from '../domain/date';
import { buildServiceSchedule } from '../domain/service';
import type { LeaveCategory } from '../domain/types';
import { CATEGORY_META, PREDY_CATEGORIES } from '../predy/palette';
import { parsePredyImageFile, type PredyParseResult } from '../predy/parse';
import { usePlannerStore } from '../state/usePlannerStore';

interface Props {
  open: boolean;
  onClose: () => void;
  onImported?: () => void;
}

export function PredyImportModal({ open, onClose, onImported }: Props) {
  const { state, importPredyEntries } = usePlannerStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sourceChoice, setSourceChoice] = useState<'current' | number>('current');
  const [startYM, setStartYM] = useState(() => toYearMonth(state.profile.enlistmentDate));
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mode, setMode] = useState<'merge' | 'overwrite'>('merge');
  const [applyProfileChange, setApplyProfileChange] = useState(false);
  const [confirmAlignmentRisk, setConfirmAlignmentRisk] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PredyParseResult | null>(null);
  const [overrides, setOverrides] = useState<Record<string, LeaveCategory | 'ignore'>>({});

  // Sync with the latest profile every time the modal opens
  useEffect(() => {
    if (!open) return;
    setSourceChoice('current');
    setStartYM(toYearMonth(state.profile.enlistmentDate));
    setSelectedFile(null);
    setMode('merge');
    setApplyProfileChange(false);
    setConfirmAlignmentRisk(false);
    setError(null);
    setResult(null);
    setOverrides({});
  }, [open, state.profile.enlistmentDate, state.profile.graduationDate, state.profile.cohort]);

  const runParse = useCallback(
    async (file: File, nextChoice: 'current' | number, nextStartYM: string) => {
      if (!isValidYearMonth(nextStartYM)) {
        setError('입대월 형식이 올바르지 않습니다.');
        return;
      }
      setParsing(true);
      setError(null);
      setResult(null);
      setOverrides({});
      setConfirmAlignmentRisk(false);

      try {
        const preset = nextChoice !== 'current' ? getCohortPreset(nextChoice) : undefined;
        const enlistmentDate = preset?.enlistmentDate ?? state.profile.enlistmentDate;
        const graduationDate = preset?.graduationDate ?? state.profile.graduationDate;
        const schedule = buildServiceSchedule(enlistmentDate, graduationDate);
        const parsed = await parsePredyImageFile(file, {
          startYearMonth: nextStartYM,
          graduationDate,
          dischargeDate: schedule.dischargeDate,
        });
        setResult(parsed);
      } catch (err) {
        setError(err instanceof Error ? err.message : '이미지 분석 중 오류가 발생했습니다.');
      } finally {
        setParsing(false);
      }
    },
    [state.profile.enlistmentDate, state.profile.graduationDate],
  );

  if (!open) return null;

  const handleCohortPick = (val: string) => {
    if (parsing) return;
    let nextChoice: 'current' | number;
    let nextStartYM: string;
    if (val === 'current') {
      nextChoice = 'current';
      nextStartYM = toYearMonth(state.profile.enlistmentDate);
      setApplyProfileChange(false);
    } else {
      const c = Number(val);
      nextChoice = c;
      const p = getCohortPreset(c);
      nextStartYM = p ? toYearMonth(p.enlistmentDate) : startYM;
    }
    setSourceChoice(nextChoice);
    setStartYM(nextStartYM);
    setResult(null);
    setOverrides({});
    setConfirmAlignmentRisk(false);
    setError(null);
    if (selectedFile) {
      void runParse(selectedFile, nextChoice, nextStartYM);
    }
  };

  const handleStartMonthChange = (nextYM: string) => {
    if (parsing) return;
    setStartYM(nextYM);
    setResult(null);
    setOverrides({});
    setConfirmAlignmentRisk(false);
    setError(null);
    if (selectedFile && isValidYearMonth(nextYM)) {
      void runParse(selectedFile, sourceChoice, nextYM);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
    void runParse(file, sourceChoice, startYM);
  };

  const handleApply = () => {
    if (!result) return;
    if (result.hasAlignmentWarning && !confirmAlignmentRisk) return;

    const pickedPreset = sourceChoice !== 'current' ? getCohortPreset(sourceChoice) : undefined;
    const isForeignCohortWithoutProfileUpdate =
      sourceChoice !== 'current' &&
      sourceChoice !== state.profile.cohort &&
      !applyProfileChange;

    const finalEntries = { ...result.entries };
    for (const [date, cat] of Object.entries(overrides)) {
      if (cat === 'ignore') {
        delete finalEntries[date];
      } else {
        finalEntries[date] = { date, category: cat };
      }
    }

    // Drop perf:k links parsed against a different cohort when keeping the current profile
    if (isForeignCohortWithoutProfileUpdate) {
      for (const [date, entry] of Object.entries(finalEntries)) {
        if (entry.category === 'performance' && entry.grantId) {
          finalEntries[date] = { date, category: entry.category };
        }
      }
    }

    const profilePatch =
      applyProfileChange && pickedPreset
        ? {
            cohort: pickedPreset.cohort,
            enlistmentDate: pickedPreset.enlistmentDate,
            graduationDate: pickedPreset.graduationDate,
          }
        : undefined;

    importPredyEntries(finalEntries, mode, profilePatch);
    setResult(null);
    setSelectedFile(null);
    setOverrides({});
    onClose();
    onImported?.();
  };

  const totalFound = result ? Object.keys(result.entries).length : 0;
  const isDifferentPreset =
    sourceChoice !== 'current' &&
    sourceChoice !== state.profile.cohort;

  const inputClass =
    'w-full min-w-0 min-h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/50 disabled:text-slate-500';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 dark:bg-black/75 p-0 sm:p-4 animate-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200 dark:border-slate-800 safe-bottom space-y-4 animate-modal-in">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ImagePlus className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 id="import-modal-title" className="truncate text-lg font-bold text-slate-900 dark:text-slate-100">
              Predy 계획표 사진 불러오기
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

        <p className="text-xs text-slate-600 dark:text-slate-400">
          &apos;공군 병사 휴가 계획(Predy)&apos; 앱에서 저장한 전체 계획표 이미지(PNG/JPG)를 올리면 <strong>기기 안에서 오프라인으로</strong> 모든 휴가 기록을 자동 추출합니다. (포상·위로 연결은 가져오기 후 경고 탭에서 진행)
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="imp-cohort" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              계획표 기수 기준
            </label>
            <select
              id="imp-cohort"
              disabled={parsing}
              value={sourceChoice === 'current' ? 'current' : String(sourceChoice)}
              onChange={(e) => handleCohortPick(e.target.value)}
              className={inputClass}
            >
              <option value="current">
                현재 프로필 ({state.profile.cohort ? `${state.profile.cohort}기` : '직접 입력'} · {state.profile.enlistmentDate})
              </option>
              {COHORT_PRESETS.map((p) => (
                <option key={p.cohort} value={String(p.cohort)}>
                  {p.cohort}기 ({p.enlistmentDate})
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="imp-start" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              첫 번째 달 (입대월)
            </label>
            <input
              id="imp-start"
              type="month"
              disabled={parsing}
              value={startYM}
              onChange={(e) => handleStartMonthChange(e.target.value)}
              className={`${inputClass} flex items-center appearance-none`}
            />
          </div>
        </div>

        {isDifferentPreset && (
          <label className="flex items-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-2 text-xs font-semibold text-blue-900 dark:text-blue-200 cursor-pointer">
            <input
              type="checkbox"
              disabled={parsing}
              checked={applyProfileChange}
              onChange={(e) => setApplyProfileChange(e.target.checked)}
            />
            선택한 {sourceChoice}기로 내 프로필(입대일·수료일)도 함께 변경
          </label>
        )}

        <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-300 dark:border-blue-700 bg-blue-50/50 dark:bg-blue-950/30 p-4 text-center transition-colors hover:bg-blue-50 dark:hover:bg-blue-950/50">
          <Upload className="h-6 w-6 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span className="text-sm font-bold text-blue-800 dark:text-blue-200">
            {parsing
              ? '계획표 분석 중...'
              : selectedFile
                ? `다른 사진 선택 (${selectedFile.name})`
                : '여기를 눌러 계획표 사진 선택'}
          </span>
          <span className="text-xs text-slate-600 dark:text-slate-400">PNG · JPG 지원 (외부 서버 전송 없음)</span>
          <input
            ref={fileInputRef}
            type="file"
            disabled={parsing}
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {error && (
          <p
            className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300"
            role="alert"
          >
            {error}
          </p>
        )}

        {result && (
          <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                감지: {result.detectedMonths}/{result.expectedMonthCount}개월 · 추출: {totalFound}일
              </span>
              <div className="flex flex-wrap gap-1">
                <span
                  className={`rounded-md px-1.5 py-0.5 font-bold ${
                    result.calibratedPalette
                      ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {result.calibratedPalette ? '색상 보정 OK' : '기본 색상표'}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-bold ${
                    result.hasAlignmentWarning
                      ? 'bg-red-100 dark:bg-red-950/70 text-red-800 dark:text-red-300'
                      : result.hasDigitEvidence
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {result.hasAlignmentWarning
                    ? '정렬 확인 필요'
                    : result.hasDigitEvidence
                      ? '정렬 검증 OK'
                      : '요일 미확인'}
                </span>
              </div>
            </div>

            {result.hasAlignmentWarning && (
              <div className="space-y-2 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-3 text-xs text-red-900 dark:text-red-200">
                <div className="flex items-start gap-1.5 font-bold">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                  <span>달 수 또는 요일 정렬이 선택한 기수/입대월과 맞지 않습니다. 날짜가 어긋날 수 있습니다.</span>
                </div>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmAlignmentRisk}
                    onChange={(e) => setConfirmAlignmentRisk(e.target.checked)}
                  />
                  날짜 어긋남 가능성을 확인했으며 계속 적용하겠습니다
                </label>
              </div>
            )}

            {result.warnings.length > 0 && (
              <div className="space-y-1">
                {result.warnings.map((w, i) => (
                  <p key={i} className="flex items-start gap-1.5 text-xs text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    {w}
                  </p>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {PREDY_CATEGORIES.map((cat) => {
                const count = result.countsByCategory[cat];
                if (count === 0) return null;
                const meta = CATEGORY_META[cat];
                return (
                  <span
                    key={cat}
                    className="rounded-lg px-2 py-1 text-xs font-bold"
                    style={{ backgroundColor: meta.hex, color: meta.textHex }}
                  >
                    {meta.label} {count}일
                  </span>
                );
              })}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              성과제 3일 블록 <strong>{result.autoLinkedPerformanceCount}개</strong> 자동 연결됨 ·{' '}
              병합 시 같은 종류의 기존 마일리지/크루 연결과 메모는 유지됩니다.
            </p>

            {result.uncertainDays.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 p-2.5">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  색상이 애매한 날짜 {result.uncertainDays.length}일 확인
                </p>
                {result.uncertainDays.map((u) => (
                  <div key={u.date} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{u.date}</span>
                    <select
                      aria-label={`${u.date} 종류 수정`}
                      value={overrides[u.date] ?? u.suggestedCategory}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [u.date]: e.target.value as LeaveCategory | 'ignore',
                        }))
                      }
                      className="min-h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="ignore">제외 (휴가 아님)</option>
                      {PREDY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORY_META[cat].label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('merge')}
                className={`min-h-10 rounded-xl border text-xs font-bold ${
                  mode === 'merge'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                기존 기록에 병합
              </button>
              <button
                type="button"
                onClick={() => setMode('overwrite')}
                className={`min-h-10 rounded-xl border text-xs font-bold ${
                  mode === 'overwrite'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                전체 덮어쓰기
              </button>
            </div>

            <button
              type="button"
              disabled={totalFound === 0 || (result.hasAlignmentWarning && !confirmAlignmentRisk)}
              onClick={handleApply}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
            >
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              {totalFound}일 기록 적용하기
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
