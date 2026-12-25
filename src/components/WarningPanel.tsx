import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Link2, ShieldAlert } from 'lucide-react';
import { formatShortDate } from '../domain/date';
import type { WarningSeverity } from '../domain/types';
import { usePlannerStore } from '../state/usePlannerStore';

interface Props {
  onJumpToDate: (date: string) => void;
}

export function WarningPanel({ onJumpToDate }: Props) {
  const { validation, linkDatesToGrant, addMileage, showToast } = usePlannerStore();
  const [filter, setFilter] = useState<'all' | WarningSeverity>('all');
  const [conversionDates, setConversionDates] = useState<Record<string, string>>({});

  const unlinkedRewards = validation.allocation.unlinkedRewardDates;
  const unlinkedConsolations = validation.allocation.unlinkedConsolationDates;

  const availableMileages = validation.summaries.filter(
    (s) => s.grant.kind === 'mileage' && s.remainingDays > 0,
  );
  const availableCustomRewards = validation.summaries.filter(
    (s) => s.grant.kind === 'custom' && s.grant.category === 'reward' && s.remainingDays > 0,
  );
  const availableCrews = validation.summaries.filter(
    (s) => s.grant.kind === 'crew' && s.remainingDays > 0,
  );
  const availableCustomCrews = validation.summaries.filter(
    (s) => s.grant.kind === 'custom' && s.grant.category === 'consolation' && s.remainingDays > 0,
  );

  const visibleWarnings =
    filter === 'all'
      ? validation.warnings
      : validation.warnings.filter((w) => w.severity === filter);

  return (
    <section className="space-y-3">
      {/* Unlinked Predy reward / consolation helper */}
      {(unlinkedRewards.length > 0 || unlinkedConsolations.length > 0) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            가져온 포상·위로 날짜 연결하기
          </div>

          {unlinkedRewards.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-amber-900">
                미연결 포상 휴가 ({unlinkedRewards.length}일)
              </p>
              {unlinkedRewards.map((d) => (
                <div
                  key={d}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onJumpToDate(d)}
                    className="font-bold text-slate-900 hover:text-blue-700"
                  >
                    {d}
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {availableMileages.concat(availableCustomRewards).map((s) => (
                      <button
                        key={s.grant.id}
                        type="button"
                        onClick={() => linkDatesToGrant([d], s.grant.id, 'reward')}
                        className="rounded-md bg-rose-50 border border-rose-200 px-2 py-1 font-bold text-rose-800 hover:bg-rose-100"
                      >
                        {s.grant.label} 연결
                      </button>
                    ))}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                        변환일
                        <input
                          type="date"
                          aria-label={`${d} 마일리지 변환일`}
                          value={conversionDates[d] ?? d}
                          onChange={(e) =>
                            setConversionDates((prev) => ({ ...prev, [d]: e.target.value }))
                          }
                          className="min-h-8 rounded-md border border-slate-300 px-1.5 text-[11px] text-slate-800"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const convDate = conversionDates[d] ?? d;
                          const newId = addMileage(convDate, 'Predy 가져오기 연결');
                          if (!newId) return;
                          linkDatesToGrant([d], newId, 'reward');
                          showToast(`${formatShortDate(convDate)} 변환 마일리지로 생성·연결했습니다.`);
                        }}
                        className="rounded-md bg-blue-600 px-2 py-1 font-bold text-white hover:bg-blue-700"
                      >
                        새 마일리지 연결
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {unlinkedConsolations.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-amber-900">
                미연결 위로 휴가 ({unlinkedConsolations.length}일)
              </p>
              {unlinkedConsolations.map((d) => {
                const block = validation.absenceBlocks.find((b) => d >= b.startDate && d <= b.endDate);
                const eligibleCrews = availableCrews.filter((s) => {
                  const g = s.grant;
                  const startOk = !g.requiresBlockStartOnOrAfter || !block || block.startDate >= g.requiresBlockStartOnOrAfter;
                  const endOk = !g.expiresOn || d <= g.expiresOn;
                  return startOk && endOk;
                });
                return (
                  <div
                    key={d}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToDate(d)}
                      className="font-bold text-slate-900 hover:text-blue-700"
                    >
                      {d}
                      {block ? ` (출영 ${formatShortDate(block.startDate)})` : ''}
                    </button>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {eligibleCrews.concat(availableCustomCrews).slice(0, 3).map((s) => (
                        <button
                          key={s.grant.id}
                          type="button"
                          onClick={() => linkDatesToGrant([d], s.grant.id, 'consolation')}
                          className="rounded-md bg-teal-50 border border-teal-200 px-2 py-1 font-bold text-teal-800 hover:bg-teal-100"
                        >
                          {s.grant.label}
                        </button>
                      ))}
                      {eligibleCrews.length === 0 && availableCustomCrews.length === 0 && (
                        <span className="text-[11px] text-slate-500">
                          휴가함에서 크루 시작월/기타 위로를 추가하세요
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Filter pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          { id: 'all' as const, label: `전체 ${validation.warnings.length}` },
          { id: 'error' as const, label: `짤림·위반 ${validation.counts.error}` },
          { id: 'warning' as const, label: `임박 ${validation.counts.warning}` },
          { id: 'info' as const, label: `예정·안내 ${validation.counts.info}` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`min-h-9 shrink-0 rounded-xl border px-3 text-xs font-bold transition-colors ${
              filter === item.id
                ? item.id === 'error'
                  ? 'border-red-600 bg-red-600 text-white'
                  : item.id === 'warning'
                    ? 'border-amber-600 bg-amber-600 text-white'
                    : 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Warning list */}
      {visibleWarnings.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center text-emerald-800">
          <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          <p className="text-sm font-bold">해당하는 경고가 없습니다.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {visibleWarnings.map((w) => (
            <li key={w.id}>
              <button
                type="button"
                onClick={() => {
                  if (w.date) onJumpToDate(w.date);
                }}
                className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                  w.severity === 'error'
                    ? 'border-red-200 bg-red-50/70 hover:bg-red-50 text-red-900'
                    : w.severity === 'warning'
                      ? 'border-amber-200 bg-amber-50/70 hover:bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                }`}
              >
                {w.severity === 'error' ? (
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
                ) : w.severity === 'warning' ? (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                ) : (
                  <Info className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-sm font-bold">{w.title}</span>
                    {w.date && (
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        {w.date}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs opacity-90">{w.message}</p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
