import { useState } from 'react';
import { Award, CalendarClock, Plus, Trash2 } from 'lucide-react';
import { formatShortDate } from '../domain/date';
import type { CustomGrantCategory, GrantStatus, GrantSummary } from '../domain/types';
import { CATEGORY_META } from '../predy/palette';
import { usePlannerStore } from '../state/usePlannerStore';

type VaultSection = 'mileage' | 'custom' | 'crew' | 'performance' | 'annual';

const STATUS_BADGE: Record<GrantStatus, { label: string; className: string }> = {
  used: { label: '사용완료', className: 'bg-slate-100 text-slate-600' },
  assigned: { label: '배정됨', className: 'bg-blue-50 text-blue-700' },
  available: { label: '사용가능', className: 'bg-emerald-50 text-emerald-700' },
  imminent: { label: '임박', className: 'bg-amber-100 text-amber-900' },
  expired: { label: '짤림/소멸', className: 'bg-red-100 text-red-700' },
  invalid: { label: '규칙 위반', className: 'bg-red-100 text-red-700' },
  unusable_short_window: { label: '기간 부족', className: 'bg-slate-100 text-slate-600' },
  pending_next_rank_leave: { label: '첫 휴가 대기', className: 'bg-purple-50 text-purple-800' },
};

const CUSTOM_CATEGORY_OPTIONS: Array<{ value: CustomGrantCategory; label: string }> = [
  { value: 'reward', label: '포상 휴가' },
  { value: 'consolation', label: '위로 휴가' },
  { value: 'petition', label: '청원 휴가' },
  { value: 'official', label: '공가' },
  { value: 'job', label: '구직 휴가' },
];

interface Props {
  onJumpToDate: (date: string) => void;
}

export function GrantVaultPanel({ onJumpToDate }: Props) {
  const {
    state,
    validation,
    todayKST,
    addMileage,
    deleteMileage,
    addCustomGrant,
    deleteCustomGrant,
    setActiveBrush,
    showToast,
  } = usePlannerStore();

  const [section, setSection] = useState<VaultSection>('mileage');

  // Mileage add form
  const [milDate, setMilDate] = useState(todayKST);
  const [milMemo, setMilMemo] = useState('');

  // Custom grant add form
  const [customTitle, setCustomTitle] = useState('');
  const [customCategory, setCustomCategory] = useState<CustomGrantCategory>('reward');
  const [customDays, setCustomDays] = useState(1);
  const [customStart, setCustomStart] = useState('');
  const [customExpiry, setCustomExpiry] = useState('');
  const [noExpiry, setNoExpiry] = useState(false);
  const [customMemo, setCustomMemo] = useState('');

  const annuals = validation.summaries.filter((s) => s.grant.kind === 'annual' || s.grant.kind === 'job');
  const perfs = validation.summaries.filter((s) => s.grant.kind === 'performance');
  const crews = validation.summaries.filter((s) => s.grant.kind === 'crew');
  const mileages = validation.summaries.filter((s) => s.grant.kind === 'mileage');
  const customs = validation.summaries.filter((s) => s.grant.kind === 'custom');

  const handleAddMileage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!milDate) return;
    addMileage(milDate, milMemo);
    setMilMemo('');
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) {
      showToast('휴가 이름을 입력해 주세요.');
      return;
    }
    addCustomGrant({
      title: customTitle,
      category: customCategory,
      totalDays: Math.max(1, Number(customDays) || 1),
      usableFrom: customStart || undefined,
      expiresOn: noExpiry ? undefined : customExpiry || undefined,
      memo: customMemo,
    });
    setCustomTitle('');
    setCustomDays(1);
    setCustomStart('');
    setCustomExpiry('');
    setCustomMemo('');
  };

  const tabs: Array<{ id: VaultSection; label: string; count: number }> = [
    { id: 'mileage', label: '마일리지', count: mileages.length },
    { id: 'custom', label: '기타 추가', count: customs.length },
    { id: 'crew', label: '크루위로', count: crews.length },
    { id: 'performance', label: '성과제', count: perfs.length },
    { id: 'annual', label: '연가/구직', count: annuals.length },
  ];

  const renderCard = (s: GrantSummary, extra?: React.ReactNode) => {
    const g = s.grant;
    const badge = STATUS_BADGE[s.status];
    const meta = CATEGORY_META[g.category];
    const targetDate = s.assignedDates[0] ?? g.usableFrom ?? g.expiresOn ?? validation.schedule.enlistmentDate;

    return (
      <div key={g.id} className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: meta.hex }}
                aria-hidden="true"
              />
              <span className="text-sm font-bold text-slate-900">{g.label}</span>
              {g.isSixthStep && (
                <span className="rounded-md bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                  6호봉 예외
                </span>
              )}
              <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${badge.className}`}>
                {badge.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {g.kind === 'crew'
                ? `${g.requiresBlockStartOnOrAfter} 출영 ~ ${g.expiresOn}`
                : g.kind === 'mileage' && g.isSixthStep
                  ? `변환일 ${g.generatedOn} · ${s.nextRankFirstBlock ? `첫 휴가 ${formatShortDate(s.nextRankFirstBlock.startDate)}~${formatShortDate(s.nextRankFirstBlock.endDate)}` : '다음 계급 첫 휴가까지'}`
                  : g.usableFrom || g.expiresOn
                    ? `${g.usableFrom ?? '제한없음'} ~ ${g.expiresOn ?? '기한없음'}`
                    : '기한 없음'}
            </p>
            {s.assignedDates.length > 0 && (
              <p className="mt-0.5 text-xs font-medium text-blue-700">
                배정: {s.assignedDates.map(formatShortDate).join(', ')}
              </p>
            )}
            {g.memo && <p className="mt-0.5 text-xs text-slate-500">메모: {g.memo}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <span className="text-xs font-bold text-slate-800">
              {s.usedDays}/{g.totalDays}일
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onJumpToDate(targetDate);
                  if (!g.unusableShortWindow && s.remainingDays > 0 && g.kind !== 'annual') {
                    setActiveBrush({
                      category: g.category,
                      grantId: g.id,
                      label: g.kind === 'performance' ? `${g.label}(3일)` : g.label,
                    });
                    showToast(`${g.label} 칠하기 모드를 켰습니다. 달력 날짜를 탭하세요.`);
                  }
                }}
                className="min-h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                {s.remainingDays > 0 && !g.unusableShortWindow ? '배치' : '보기'}
              </button>
              {extra}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-3">
      {/* Sub-tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id)}
            className={`min-h-10 shrink-0 rounded-xl border px-3 text-xs font-bold transition-colors ${
              section === t.id
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      {/* MILEAGE */}
      {section === 'mileage' && (
        <div className="space-y-3">
          <form onSubmit={handleAddMileage} className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Award className="h-4 w-4 text-rose-500" aria-hidden="true" />
              마일리지 포상 휴가 변환 기록 (1일)
            </div>
            <p className="text-xs text-slate-600">
              변환일자를 입력하면 해당 계급의 몇 번째 마일리지인지 자동 계산됩니다. 6호봉 변환분은 다음 계급 첫 휴가까지 유효합니다.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label htmlFor="mil-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  변환일자
                </label>
                <input
                  id="mil-date"
                  type="date"
                  value={milDate}
                  onChange={(e) => setMilDate(e.target.value)}
                  required
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="mil-memo" className="block text-xs font-semibold text-slate-700 mb-1">
                  메모 (선택)
                </label>
                <input
                  id="mil-memo"
                  type="text"
                  value={milMemo}
                  onChange={(e) => setMilMemo(e.target.value)}
                  placeholder="예: 주말 대근 적립"
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              마일리지 변환 기록 추가
            </button>
          </form>

          {mileages.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              아직 기록된 마일리지 포상 휴가가 없습니다.
            </p>
          ) : (
            <div className="space-y-2">
              {mileages.map((s) =>
                renderCard(
                  s,
                  <button
                    type="button"
                    onClick={() => deleteMileage(s.grant.id)}
                    aria-label={`${s.grant.label} 삭제`}
                    className="flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>,
                ),
              )}
            </div>
          )}
        </div>
      )}

      {/* CUSTOM GRANTS */}
      {section === 'custom' && (
        <div className="space-y-3">
          <form onSubmit={handleAddCustom} className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <CalendarClock className="h-4 w-4 text-blue-600" aria-hidden="true" />
              새로 받은 기타 휴가 추가 (기한 설정 가능)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label htmlFor="cg-title" className="block text-xs font-semibold text-slate-700 mb-1">
                  휴가명
                </label>
                <input
                  id="cg-title"
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="예: 특급전사 포상, 대대장 위로"
                  required
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="cg-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                    분류
                  </label>
                  <select
                    id="cg-cat"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as CustomGrantCategory)}
                    className="w-full min-h-10 rounded-xl border border-slate-300 bg-white px-2 text-sm"
                  >
                    {CUSTOM_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="cg-days" className="block text-xs font-semibold text-slate-700 mb-1">
                    일수
                  </label>
                  <input
                    id="cg-days"
                    type="number"
                    min={1}
                    max={30}
                    value={customDays}
                    onChange={(e) => setCustomDays(Number(e.target.value))}
                    className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label htmlFor="cg-start" className="block text-xs font-semibold text-slate-700 mb-1">
                  사용 시작일 (선택)
                </label>
                <input
                  id="cg-start"
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="cg-exp" className="text-xs font-semibold text-slate-700">
                    만료 기한
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={noExpiry}
                      onChange={(e) => setNoExpiry(e.target.checked)}
                    />
                    기한 없음
                  </label>
                </div>
                <input
                  id="cg-exp"
                  type="date"
                  disabled={noExpiry}
                  value={customExpiry}
                  onChange={(e) => setCustomExpiry(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cg-memo" className="block text-xs font-semibold text-slate-700 mb-1">
                메모 (선택)
              </label>
              <input
                id="cg-memo"
                type="text"
                value={customMemo}
                onChange={(e) => setCustomMemo(e.target.value)}
                placeholder="수령 사유 등"
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>

            <button
              type="submit"
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              휴가 추가하기
            </button>
          </form>

          {customs.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              추가된 기타 휴가가 없습니다.
            </p>
          ) : (
            <div className="space-y-2">
              {customs.map((s) =>
                renderCard(
                  s,
                  <button
                    type="button"
                    onClick={() => deleteCustomGrant(s.grant.id)}
                    aria-label={`${s.grant.label} 삭제`}
                    className="flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>,
                ),
              )}
            </div>
          )}
        </div>
      )}

      {/* CREW CONSOLATION */}
      {section === 'crew' && (
        <div className="space-y-2">
          {!state.profile.crewStartMonth ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              설정 탭에서 <strong>첫 크루 위로 시작 월</strong>을 지정하면 매달 1일씩 자동 생성됩니다.
            </div>
          ) : (
            crews.map((s) => renderCard(s))
          )}
        </div>
      )}

      {/* PERFORMANCE */}
      {section === 'performance' && (
        <div className="space-y-2">
          <p className="text-xs text-slate-600 px-1">
            훈련단 수료일({validation.schedule.graduationDate}) 기준 6주(42일)마다 3일 발생 · 다음 성과제 전 3일 전부 연속 종료 필요
          </p>
          {perfs.map((s) => renderCard(s))}
        </div>
      )}

      {/* ANNUAL / JOB */}
      {section === 'annual' && (
        <div className="space-y-2">
          <p className="text-xs text-slate-600 px-1">
            계급별 연가는 <strong>이월 없이</strong> 해당 계급 진급 전날까지 전부 소진해야 합니다.
          </p>
          {annuals.map((s) => {
            const pct =
              s.grant.totalDays > 0
                ? Math.min(100, (s.usedDays / s.grant.totalDays) * 100)
                : 0;
            const meta = CATEGORY_META[s.grant.category];
            return (
              <div key={s.grant.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-bold text-slate-900">{s.grant.label}</span>
                    <span className="ml-2 text-xs text-slate-500">
                      {s.grant.usableFrom} ~ {s.grant.expiresOn}
                    </span>
                  </div>
                  <span className="text-xs font-extrabold text-slate-800">
                    {s.usedDays}/{s.grant.totalDays}일
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: meta.hex }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
