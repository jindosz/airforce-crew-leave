import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, ImagePlus, X } from 'lucide-react';
import { daysInMonth, getDayOfWeek, listMonthsBetween, toYearMonth } from '../domain/date';
import { isKoreanHoliday } from '../domain/holidays';
import type { LeaveCategory } from '../domain/types';
import { exportSchedulePng } from '../predy/export';
import { CATEGORY_META, PREDY_CATEGORIES, VISIT_OUTING_META } from '../predy/palette';
import { usePlannerStore } from '../state/usePlannerStore';

interface Props {
  onOpenImport: () => void;
  onJumpToMonth: (ym: string) => void;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function FullScheduleView({ onOpenImport, onJumpToMonth }: Props) {
  const { state, validation, referenceDate, showToast } = usePlannerStore();
  const { schedule } = validation;
  const [exporting, setExporting] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const months = useMemo(
    () =>
      listMonthsBetween(
        toYearMonth(schedule.enlistmentDate),
        toYearMonth(schedule.dischargeDate),
      ),
    [schedule.enlistmentDate, schedule.dischargeDate],
  );

  const { counts, visitOutingCount } = useMemo(() => {
    const c: Record<LeaveCategory, number> = {
      annual_pfc: 0,
      annual_cpl: 0,
      annual_sgt: 0,
      performance: 0,
      reward: 0,
      consolation: 0,
      job: 0,
      petition: 0,
      official: 0,
      off: 0,
      outing: 0,
    };
    let visitCount = 0;
    for (const e of Object.values(state.dayEntries)) {
      if (e.category === 'outing' && e.grantId?.startsWith('visit:')) {
        visitCount += 1;
      } else {
        c[e.category] += 1;
      }
    }
    return { counts: c, visitOutingCount: visitCount };
  }, [state.dayEntries]);

  const totalPerfDays = validation.grants
    .filter((g) => g.kind === 'performance' && !g.unusableShortWindow)
    .reduce((acc, g) => acc + g.totalDays, 0);

  const handleExport = async () => {
    setExporting(true);
    try {
      const result = await exportSchedulePng(state, validation, referenceDate);
      if (result.mode === 'shared') {
        showToast('계획표 이미지를 공유했습니다.');
      } else if (result.mode === 'canceled') {
        // User intentionally dismissed the share sheet; do nothing
      } else if (result.mode === 'downloaded') {
        showToast('계획표 PNG 파일을 저장했습니다.');
        setPreviewUrl(result.dataUrl);
      } else {
        setPreviewUrl(result.dataUrl);
      }
    } catch {
      showToast('이미지 생성 중 오류가 발생했습니다.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">전체 복무 계획표</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            입대 {schedule.enlistmentDate} · 수료 {schedule.graduationDate} · 전역 {schedule.dischargeDate}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60"
          >
            <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            Predy 사진 불러오기
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700 disabled:bg-slate-400 dark:disabled:bg-slate-700"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            {exporting ? '생성 중...' : 'PNG 저장/공유'}
          </button>
        </div>
      </div>

      {/* Responsive Predy-style multi-month grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {months.map((ym) => {
          const [yStr, mStr] = ym.split('-');
          const year = Number(yStr);
          const month = Number(mStr);
          const dim = daysInMonth(year, month);
          const firstDow = getDayOfWeek(`${ym}-01`);
          const cells: Array<number | null> = [];
          for (let i = 0; i < firstDow; i += 1) cells.push(null);
          for (let d = 1; d <= dim; d += 1) cells.push(d);
          while (cells.length % 7 !== 0) cells.push(null);

          return (
            <button
              key={ym}
              type="button"
              onClick={() => onJumpToMonth(ym)}
              className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 text-left transition-colors hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50/20 dark:hover:bg-blue-950/30"
            >
              <div className="mb-1 text-center text-xs font-extrabold text-slate-900 dark:text-slate-100">
                {year}년 {month}월
              </div>
              <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 pb-0.5 text-center text-[10px] font-bold">
                {WEEKDAYS.map((wd, i) => (
                  <span
                    key={wd}
                    className={
                      i === 0
                        ? 'text-red-600 dark:text-red-400'
                        : i === 6
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-600 dark:text-slate-400'
                    }
                  >
                    {wd}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-px pt-0.5">
                {cells.map((day, idx) => {
                  if (day === null) return <div key={`e-${idx}`} className="h-8" />;
                  const iso = `${ym}-${String(day).padStart(2, '0')}`;
                  const entry = state.dayEntries[iso];
                  const isVisitOuting = Boolean(
                    entry && entry.category === 'outing' && entry.grantId?.startsWith('visit:'),
                  );
                  const badgeMeta = isVisitOuting
                    ? VISIT_OUTING_META
                    : entry
                      ? CATEGORY_META[entry.category]
                      : null;
                  const holiday = isKoreanHoliday(iso);
                  const col = idx % 7;
                  const specialLabel =
                    iso === schedule.enlistmentDate
                      ? '입대'
                      : iso === schedule.graduationDate
                        ? '수료'
                        : iso === schedule.dischargeDate
                          ? '전역'
                          : null;

                  return (
                    <div key={iso} className="flex h-8 min-w-0 flex-col items-center justify-start overflow-hidden">
                      <span
                        className={`text-[10px] leading-tight font-semibold ${
                          col === 0 || holiday
                            ? 'text-red-600 dark:text-red-400'
                            : col === 6
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {day}
                      </span>
                      {badgeMeta ? (
                        <span
                          className="w-full truncate rounded-[3px] px-0.5 text-center text-[9px] font-bold leading-3.5"
                          style={{ backgroundColor: badgeMeta.hex, color: badgeMeta.textHex }}
                        >
                          {badgeMeta.shortLabel}
                        </span>
                      ) : specialLabel ? (
                        <span className="text-[9px] font-bold text-blue-700 dark:text-blue-400 leading-3.5">
                          {specialLabel}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom 11-category summary pills + 면회외출 */}
      <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
        <div className="mb-2 text-xs font-extrabold text-slate-800 dark:text-slate-200">휴가 사용 현황</div>
        <div className="flex flex-wrap gap-1.5">
          {PREDY_CATEGORIES.map((cat) => {
            const meta = CATEGORY_META[cat];
            const val = counts[cat];
            const suffix =
              cat === 'annual_pfc'
                ? `${val}/${state.profile.annualQuotas.pfc}일`
                : cat === 'annual_cpl'
                  ? `${val}/${state.profile.annualQuotas.cpl}일`
                  : cat === 'annual_sgt'
                    ? `${val}/${state.profile.annualQuotas.sgt}일`
                    : cat === 'performance'
                      ? `${val}/${totalPerfDays}일`
                      : cat === 'job'
                        ? `${val}/${state.profile.annualQuotas.job}일`
                        : `${val}일`;
            return (
              <span
                key={cat}
                className="rounded-lg px-2.5 py-1 text-xs font-bold"
                style={{ backgroundColor: meta.hex, color: meta.textHex }}
              >
                {meta.label}: {suffix}
              </span>
            );
          })}
          <span
            className="rounded-lg px-2.5 py-1 text-xs font-bold"
            style={{ backgroundColor: VISIT_OUTING_META.hex, color: VISIT_OUTING_META.textHex }}
          >
            {VISIT_OUTING_META.label}: {visitOutingCount}일
          </span>
        </div>
      </div>

      {/* Preview Modal (portaled to document.body to avoid ancestor containing-block issues) */}
      {previewUrl &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/80 p-4 animate-backdrop-in"
            role="dialog"
            aria-modal="true"
            aria-label="계획표 이미지 미리보기"
          >
            <div className="w-full max-w-4xl max-h-[90vh] overflow-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 animate-modal-in">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  아이패드·아이폰에서는 이미지를 길게 눌러 &quot;사진 앱에 저장&quot;할 수 있습니다.
                </p>
                <button
                  type="button"
                  onClick={() => setPreviewUrl(null)}
                  aria-label="미리보기 닫기"
                  className="flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <img
                src={previewUrl}
                alt="공군 크루제 휴가 계획표 PNG"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white"
              />
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
