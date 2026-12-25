import { useEffect, useRef, useState } from 'react';
import { Download, ImagePlus, RotateCcw, Smartphone, Upload } from 'lucide-react';
import { COHORT_PRESETS, getCohortPreset } from '../domain/cohorts';
import { isValidISODate, isValidYearMonth } from '../domain/date';
import { downloadBackupFile } from '../storage/backup';
import { parseAndValidateBackupJson } from '../storage/schema';
import { usePlannerStore } from '../state/usePlannerStore';

interface Props {
  onOpenImport: () => void;
}

export function SettingsPanel({ onOpenImport }: Props) {
  const { state, updateProfile, restoreFromBackup, resetAllData, showToast } = usePlannerStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(state.profile.name);
  const [crewStartMonth, setCrewStartMonth] = useState(state.profile.crewStartMonth ?? '');
  const [enlistmentDate, setEnlistmentDate] = useState(state.profile.enlistmentDate);
  const [graduationDate, setGraduationDate] = useState(state.profile.graduationDate);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Resync local form fields whenever profile changes externally (reset, undo, backup restore, import)
  useEffect(() => {
    setName(state.profile.name);
    setCrewStartMonth(state.profile.crewStartMonth ?? '');
    setEnlistmentDate(state.profile.enlistmentDate);
    setGraduationDate(state.profile.graduationDate);
    setProfileError(null);
  }, [
    state.profile.name,
    state.profile.cohort,
    state.profile.enlistmentDate,
    state.profile.graduationDate,
    state.profile.crewStartMonth,
  ]);

  const handleCohortChange = (val: string) => {
    if (val === 'manual') {
      updateProfile({ cohort: null });
      return;
    }
    const c = Number(val);
    const p = getCohortPreset(c);
    if (p) {
      setProfileError(null);
      setEnlistmentDate(p.enlistmentDate);
      setGraduationDate(p.graduationDate);
      updateProfile({
        cohort: c,
        enlistmentDate: p.enlistmentDate,
        graduationDate: p.graduationDate,
      });
    }
  };

  const handleSaveProfile = () => {
    if (!isValidISODate(enlistmentDate)) {
      setProfileError('입대일을 올바르게 입력해 주세요.');
      return;
    }
    if (!isValidISODate(graduationDate)) {
      setProfileError('훈련단 수료일을 올바르게 입력해 주세요.');
      return;
    }
    if (graduationDate < enlistmentDate) {
      setProfileError('훈련단 수료일은 입대일 이후여야 합니다.');
      return;
    }
    if (crewStartMonth && !isValidYearMonth(crewStartMonth)) {
      setProfileError('첫 크루 위로 월 형식을 확인해 주세요.');
      return;
    }

    // Clear preset cohort link if user diverged from preset dates
    const currentPreset = state.profile.cohort !== null ? getCohortPreset(state.profile.cohort) : undefined;
    const matchesPreset =
      currentPreset &&
      currentPreset.enlistmentDate === enlistmentDate &&
      currentPreset.graduationDate === graduationDate;

    setProfileError(null);
    updateProfile({
      name: name.trim(),
      cohort: matchesPreset ? state.profile.cohort : null,
      enlistmentDate,
      graduationDate,
      crewStartMonth: crewStartMonth ? crewStartMonth : null,
    });
  };

  const handleJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupError(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJson(text);
      if (!parsed.ok) {
        setBackupError(parsed.error);
      } else {
        restoreFromBackup(parsed.state);
      }
    } catch {
      setBackupError('백업 파일을 읽을 수 없습니다.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <section className="space-y-4">
      {/* Profile & crew month */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900">기본 정보 & 크루 위로 시작 월</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="set-name" className="block text-xs font-semibold text-slate-700 mb-1">
              이름
            </label>
            <input
              id="set-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="set-cohort" className="block text-xs font-semibold text-slate-700 mb-1">
              기수
            </label>
            <select
              id="set-cohort"
              value={state.profile.cohort ?? 'manual'}
              onChange={(e) => handleCohortChange(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              {COHORT_PRESETS.map((p) => (
                <option key={p.cohort} value={p.cohort}>
                  {p.cohort}기 ({p.enlistmentDate}{p.confirmed ? '' : ' · 잠정'})
                </option>
              ))}
              <option value="manual">입대일 직접 입력</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="set-enlist" className="block text-xs font-semibold text-slate-700 mb-1">
              입대일
            </label>
            <input
              id="set-enlist"
              type="date"
              required
              value={enlistmentDate}
              onChange={(e) => setEnlistmentDate(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="set-grad" className="block text-xs font-semibold text-slate-700 mb-1">
              훈련단 수료일 (성과제 기준)
            </label>
            <input
              id="set-grad"
              type="date"
              required
              value={graduationDate}
              onChange={(e) => setGraduationDate(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="set-crew" className="block text-xs font-semibold text-slate-700 mb-1">
            첫 크루 위로 시작 월 (비워두면 미생성)
          </label>
          <input
            id="set-crew"
            type="month"
            value={crewStartMonth}
            onChange={(e) => setCrewStartMonth(e.target.value)}
            className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-sm"
          />
          <p className="mt-1 text-xs text-slate-500">
            예: 2026-06 입력 시 6월 크루위로(7/1 출영 ~ 8/31)부터 전역 전월까지 매달 1일씩 자동 생성
          </p>
        </div>

        {profileError && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">
            {profileError}
          </p>
        )}

        <button
          type="button"
          onClick={handleSaveProfile}
          className="min-h-11 w-full rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700"
        >
          프로필 저장
        </button>
      </div>

      {/* Predy Import & JSON Backup */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
        <h3 className="text-sm font-extrabold text-slate-900">데이터 가져오기 · 백업</h3>
        <p className="text-xs text-slate-600">
          모든 데이터는 이 기기 브라우저에만 저장됩니다. 아이패드/아이폰 Safari 탭과 &quot;홈 화면에 추가&quot; 앱은 저장소가 분리될 수 있으니 주기적으로 JSON 백업을 권장합니다.
        </p>

        <button
          type="button"
          onClick={onOpenImport}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 text-sm font-bold text-blue-700 hover:bg-blue-100"
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          Predy 계획표 사진 불러오기
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              downloadBackupFile(state);
              showToast('JSON 백업 파일을 저장했습니다.');
            }}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            JSON 백업
          </button>
          <label className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50">
            <Upload className="h-4 w-4" aria-hidden="true" />
            JSON 복원
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleJsonUpload(e)}
              className="hidden"
            />
          </label>
        </div>

        {backupError && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">
            {backupError}
          </p>
        )}
      </div>

      {/* Offline PWA Guide */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1.5 text-xs text-slate-600">
        <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
          <Smartphone className="h-4 w-4 text-blue-600" aria-hidden="true" />
          아이패드 · 갤럭시 오프라인 앱 설치
        </div>
        <p>
          <strong>아이패드 / 아이폰 (Safari):</strong> 하단(상단) 공유 버튼 → <em>홈 화면에 추가</em>
        </p>
        <p>
          <strong>갤럭시 (Chrome / 삼성 인터넷):</strong> 우측 메뉴 → <em>홈 화면에 추가 / 앱 설치</em>
        </p>
        <p>한 번 설치하면 비행기 모드에서도 그대로 조회·수정·PNG 저장이 가능합니다.</p>
      </div>

      {/* Reset */}
      <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4">
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white text-xs font-bold text-red-700 hover:bg-red-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            모든 데이터 초기화
          </button>
        ) : (
          <div className="space-y-2">
            <p className="text-xs font-bold text-red-800">
              정말 모든 휴가 기록과 설정을 삭제할까요? (되돌릴 수 없음)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-10 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  void resetAllData();
                }}
                className="min-h-10 rounded-xl bg-red-600 text-xs font-bold text-white hover:bg-red-700"
              >
                초기화 실행
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
