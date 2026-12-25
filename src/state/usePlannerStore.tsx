import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, getTodayKST, isValidISODate, isValidYearMonth, toYearMonth } from '../domain/date';
import { getServiceStats } from '../domain/service';
import { validatePlan } from '../domain/validate';
import type {
  CustomGrantCategory,
  DayEntry,
  ISODate,
  LeaveCategory,
  PlannerState,
  Profile,
  RecommendedAllocation,
  ServiceStats,
  ValidationResult,
  YearMonth,
} from '../domain/types';
import {
  clearAllStoredState,
  hasUndoSnapshot,
  loadLatestStateResult,
  persistState,
  popUndoSnapshot,
  pushUndoSnapshot,
} from '../storage/backup';
import { requestPersistentStorage } from '../storage/mirror';
import { createDefaultState } from '../storage/schema';

export interface ActiveBrush {
  category: LeaveCategory;
  grantId?: string;
  label: string;
}

export interface CorruptedBackupInfo {
  rawText: string;
  error: string;
}

interface PlannerContextValue {
  hydrated: boolean;
  needsOnboarding: boolean;
  corruptedBackup: CorruptedBackupInfo | null;
  state: PlannerState;
  todayKST: ISODate;
  referenceDate: ISODate;
  isSimulatingRefDate: boolean;
  selectedDate: ISODate;
  visibleMonth: YearMonth;
  activeBrush: ActiveBrush | null;
  canUndo: boolean;
  toast: string | null;
  validation: ValidationResult;
  stats: ServiceStats;

  setSelectedDate: (date: ISODate) => void;
  setVisibleMonth: (ym: YearMonth) => void;
  jumpToDate: (date: ISODate) => void;
  setActiveBrush: (brush: ActiveBrush | null) => void;
  setReferenceDateSimulation: (date: ISODate | null) => void;
  clearToast: () => void;
  showToast: (msg: string) => void;

  completeOnboarding: (profile: Profile, openImportAfter?: boolean) => void;
  updateProfile: (patch: Partial<Profile>) => boolean;
  setDayEntry: (date: ISODate, category: LeaveCategory, grantId?: string, note?: string) => void;
  setMultipleDayEntries: (entries: DayEntry[], saveUndo?: boolean) => void;
  removeDayEntry: (date: ISODate) => void;
  removeDayEntries: (dates: ISODate[]) => void;
  removeEntriesByGrantId: (grantId: string) => void;
  paintPerformanceTriple: (startDate: ISODate, grantId: string) => void;
  applyRecommendedTrip: (allocations: RecommendedAllocation[]) => void;

  addMileage: (convertedDate: ISODate, memo?: string) => string;
  deleteMileage: (mileageId: string) => void;

  addCustomGrant: (input: {
    title: string;
    category: CustomGrantCategory;
    totalDays: number;
    usableFrom?: ISODate;
    expiresOn?: ISODate;
    memo?: string;
  }) => string;
  updateCustomGrant: (
    id: string,
    patch: Partial<{
      title: string;
      category: CustomGrantCategory;
      totalDays: number;
      usableFrom: ISODate | undefined;
      expiresOn: ISODate | undefined;
      memo: string | undefined;
    }>,
  ) => void;
  deleteCustomGrant: (id: string) => void;

  linkDatesToGrant: (dates: ISODate[], grantId: string, category: LeaveCategory) => void;
  importPredyEntries: (
    entries: Record<ISODate, DayEntry>,
    mode: 'merge' | 'overwrite',
    profilePatch?: Partial<Profile>,
  ) => void;
  restoreFromBackup: (backupState: PlannerState) => void;
  undoLastAction: () => void;
  resetAllData: () => Promise<void>;
  dismissCorruptedAndReset: () => Promise<void>;
  dismissOnboardingFlag: boolean;
  setDismissOnboardingFlag: (v: boolean) => void;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function msUntilNextKSTMidnight(): number {
  const now = new Date();
  const kstOffsetMs = 9 * 60 * 60 * 1000;
  const kstNow = now.getTime() + kstOffsetMs;
  const dayMs = 24 * 60 * 60 * 1000;
  const nextMidnight = (Math.floor(kstNow / dayMs) + 1) * dayMs;
  return Math.max(1000, nextMidnight - kstNow + 500);
}

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [todayKST, setTodayKST] = useState<ISODate>(() => getTodayKST());
  const [hydrated, setHydrated] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [corruptedBackup, setCorruptedBackup] = useState<CorruptedBackupInfo | null>(null);
  const [dismissOnboardingFlag, setDismissOnboardingFlag] = useState(false);
  const [state, setState] = useState<PlannerState>(() => createDefaultState());
  const [selectedDate, setSelectedDate] = useState<ISODate>(() => getTodayKST());
  const [visibleMonth, setVisibleMonth] = useState<YearMonth>(() => toYearMonth(getTodayKST()));
  const [simulatedRefDate, setSimulatedRefDate] = useState<ISODate | null>(null);
  const [activeBrush, setActiveBrush] = useState<ActiveBrush | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3600);
  }, []);

  const clearToast = useCallback(() => {
    setToast(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  // Refresh todayKST on PWA resume, window focus, and KST midnight without re-hydrating
  useEffect(() => {
    const syncToday = () => {
      const next = getTodayKST();
      setTodayKST((prev) => (prev === next ? prev : next));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncToday();
    };

    let timerId: number;
    const scheduleMidnightTick = () => {
      timerId = window.setTimeout(() => {
        syncToday();
        scheduleMidnightTick();
      }, msUntilNextKSTMidnight());
    };
    scheduleMidnightTick();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pageshow', syncToday);
    window.addEventListener('focus', syncToday);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pageshow', syncToday);
      window.removeEventListener('focus', syncToday);
    };
  }, []);

  // Hydrate once on mount (never re-run on todayKST changes)
  useEffect(() => {
    let active = true;
    const initialToday = getTodayKST();
    (async () => {
      requestPersistentStorage().catch(() => {});
      const result = await loadLatestStateResult();
      if (!active) return;
      if (result.status === 'ok') {
        setState(result.state);
        setNeedsOnboarding(false);
        const startYM = toYearMonth(result.state.profile.enlistmentDate);
        const currYM = toYearMonth(initialToday);
        setVisibleMonth(currYM >= startYM ? currYM : startYM);
        setSelectedDate(
          initialToday >= result.state.profile.enlistmentDate
            ? initialToday
            : result.state.profile.enlistmentDate,
        );
      } else if (result.status === 'corrupted') {
        setCorruptedBackup({ rawText: result.rawText, error: result.error });
        setNeedsOnboarding(false);
      } else {
        setNeedsOnboarding(true);
      }
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const persistWithWarning = useCallback(
    (next: PlannerState) => {
      void persistState(next).then((ok) => {
        if (!ok) {
          showToast('저장 공간이 부족하거나 차단되어 기기에 저장하지 못했습니다. JSON 백업을 권장합니다.');
        }
      });
    },
    [showToast],
  );

  const commitState = useCallback(
    (updater: (prev: PlannerState) => PlannerState, options?: { saveUndo?: boolean }) => {
      const saveUndo = options?.saveUndo ?? true;
      setState((prev) => {
        const nextBase = updater(prev);
        if (nextBase === prev) return prev;
        if (saveUndo && prev.revision > 0) {
          pushUndoSnapshot(prev);
          setCanUndo(true);
        }
        const next: PlannerState = {
          ...nextBase,
          revision: prev.revision + 1,
          updatedAt: new Date().toISOString(),
        };
        persistWithWarning(next);
        return next;
      });
    },
    [persistWithWarning],
  );

  const referenceDate = simulatedRefDate ?? todayKST;
  const isSimulatingRefDate = simulatedRefDate !== null;

  const validation = useMemo(
    () => validatePlan(state, referenceDate),
    [state, referenceDate],
  );

  const stats = useMemo(() => {
    const totalLeaveDays = validation.absenceBlocks.reduce((acc, b) => acc + b.dates.length, 0);
    return getServiceStats(validation.schedule, referenceDate, validation.absenceBlocks, totalLeaveDays);
  }, [validation, referenceDate]);

  const jumpToDate = useCallback((date: ISODate) => {
    setSelectedDate(date);
    setVisibleMonth(toYearMonth(date));
  }, []);

  const setReferenceDateSimulation = useCallback((date: ISODate | null) => {
    setSimulatedRefDate(date);
  }, []);

  const completeOnboarding = useCallback(
    (profile: Profile, openImportAfter = false) => {
      if (!isValidISODate(profile.enlistmentDate) || !isValidISODate(profile.graduationDate)) {
        showToast('입대일과 수료일을 올바르게 입력해 주세요.');
        return;
      }
      if (profile.graduationDate < profile.enlistmentDate) {
        showToast('훈련단 수료일은 입대일 이후여야 합니다.');
        return;
      }
      if (profile.visitOutingStartMonth !== null && !isValidYearMonth(profile.visitOutingStartMonth)) {
        showToast('첫 면회외출 시작 월을 올바르게 선택해 주세요.');
        return;
      }
      commitState(
        (prev) => ({
          ...prev,
          profile,
        }),
        { saveUndo: false },
      );
      setNeedsOnboarding(false);
      setDismissOnboardingFlag(openImportAfter);
      const target =
        todayKST >= profile.enlistmentDate ? todayKST : profile.enlistmentDate;
      setSelectedDate(target);
      setVisibleMonth(toYearMonth(target));
      showToast('설정이 저장되었습니다.');
    },
    [commitState, showToast, todayKST],
  );

  const updateProfile = useCallback(
    (patch: Partial<Profile>): boolean => {
      const mergedEnlist = patch.enlistmentDate ?? state.profile.enlistmentDate;
      const mergedGrad = patch.graduationDate ?? state.profile.graduationDate;
      const mergedCrew =
        patch.crewStartMonth !== undefined ? patch.crewStartMonth : state.profile.crewStartMonth;
      const mergedVisit =
        patch.visitOutingStartMonth !== undefined
          ? patch.visitOutingStartMonth
          : state.profile.visitOutingStartMonth;

      if (!isValidISODate(mergedEnlist)) {
        showToast('입대일을 올바르게 입력해 주세요.');
        return false;
      }
      if (!isValidISODate(mergedGrad)) {
        showToast('훈련단 수료일을 올바르게 입력해 주세요.');
        return false;
      }
      if (mergedGrad < mergedEnlist) {
        showToast('훈련단 수료일은 입대일 이후여야 합니다.');
        return false;
      }
      if (mergedCrew !== null && !isValidYearMonth(mergedCrew)) {
        showToast('첫 크루 위로 시작 월을 올바르게 선택해 주세요.');
        return false;
      }
      if (mergedVisit !== null && !isValidYearMonth(mergedVisit)) {
        showToast('첫 면회외출 시작 월을 올바르게 선택해 주세요.');
        return false;
      }

      commitState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
          enlistmentDate: mergedEnlist,
          graduationDate: mergedGrad,
          crewStartMonth: mergedCrew,
          visitOutingStartMonth: mergedVisit,
          annualQuotas: patch.annualQuotas
            ? { ...prev.profile.annualQuotas, ...patch.annualQuotas }
            : prev.profile.annualQuotas,
        },
      }));
      showToast('프로필을 업데이트했습니다.');
      return true;
    },
    [
      commitState,
      showToast,
      state.profile.crewStartMonth,
      state.profile.visitOutingStartMonth,
      state.profile.enlistmentDate,
      state.profile.graduationDate,
    ],
  );

  const setDayEntry = useCallback(
    (date: ISODate, category: LeaveCategory, grantId?: string, note?: string) => {
      if (!isValidISODate(date)) return;
      commitState((prev) => {
        const nextEntries = { ...prev.dayEntries };
        const existing = prev.dayEntries[date];
        // Replacing a day inside a linked 성과제 triple clears the entire triple in one undoable commit
        if (
          existing &&
          existing.category === 'performance' &&
          existing.grantId &&
          (category !== 'performance' || existing.grantId !== grantId)
        ) {
          for (const [k, v] of Object.entries(nextEntries)) {
            if (v.grantId === existing.grantId) {
              delete nextEntries[k];
            }
          }
        }
        nextEntries[date] = { date, category, grantId, note };
        return {
          ...prev,
          dayEntries: nextEntries,
        };
      });
    },
    [commitState],
  );

  const setMultipleDayEntries = useCallback(
    (entries: DayEntry[], saveUndo = true) => {
      commitState(
        (prev) => {
          const nextEntries = { ...prev.dayEntries };
          for (const e of entries) {
            if (!isValidISODate(e.date)) continue;
            nextEntries[e.date] = e;
          }
          return { ...prev, dayEntries: nextEntries };
        },
        { saveUndo },
      );
    },
    [commitState],
  );

  const removeDayEntry = useCallback(
    (date: ISODate) => {
      commitState((prev) => {
        if (!prev.dayEntries[date]) return prev;
        const nextEntries = { ...prev.dayEntries };
        delete nextEntries[date];
        return { ...prev, dayEntries: nextEntries };
      });
    },
    [commitState],
  );

  const removeDayEntries = useCallback(
    (dates: ISODate[]) => {
      if (dates.length === 0) return;
      commitState((prev) => {
        let changed = false;
        const nextEntries = { ...prev.dayEntries };
        for (const d of dates) {
          if (nextEntries[d]) {
            delete nextEntries[d];
            changed = true;
          }
        }
        return changed ? { ...prev, dayEntries: nextEntries } : prev;
      });
    },
    [commitState],
  );

  const removeEntriesByGrantId = useCallback(
    (grantId: string) => {
      if (!grantId) return;
      commitState((prev) => {
        let changed = false;
        const nextEntries = { ...prev.dayEntries };
        for (const [k, v] of Object.entries(nextEntries)) {
          if (v.grantId === grantId) {
            delete nextEntries[k];
            changed = true;
          }
        }
        return changed ? { ...prev, dayEntries: nextEntries } : prev;
      });
    },
    [commitState],
  );

  const paintPerformanceTriple = useCallback(
    (startDate: ISODate, grantId: string) => {
      if (!isValidISODate(startDate)) return;
      const triple: ISODate[] = [startDate, addDays(startDate, 1), addDays(startDate, 2)];
      commitState((prev) => {
        const nextEntries = { ...prev.dayEntries };
        for (const [k, v] of Object.entries(nextEntries)) {
          if (v.grantId === grantId) {
            delete nextEntries[k];
          }
        }
        for (const d of triple) {
          nextEntries[d] = { date: d, category: 'performance', grantId };
        }
        return { ...prev, dayEntries: nextEntries };
      });
      showToast(`${startDate}부터 3일 연속 성과제를 배치했습니다.`);
    },
    [commitState, showToast],
  );

  const applyRecommendedTrip = useCallback(
    (allocations: RecommendedAllocation[]) => {
      const entries: DayEntry[] = [];
      for (const alloc of allocations) {
        for (const d of alloc.dates) {
          entries.push({ date: d, category: alloc.category, grantId: alloc.grantId });
        }
      }
      if (entries.length === 0) return;
      setMultipleDayEntries(entries, true);
      jumpToDate(entries[0].date);
      showToast(`출타 ${entries.length}일을 자동 조합으로 등록했습니다.`);
    },
    [jumpToDate, setMultipleDayEntries, showToast],
  );

  const addMileage = useCallback(
    (convertedDate: ISODate, memo?: string) => {
      if (!isValidISODate(convertedDate)) {
        showToast('올바른 변환일자를 선택해 주세요.');
        return '';
      }
      const id = makeId('m');
      commitState((prev) => ({
        ...prev,
        mileages: [
          ...prev.mileages,
          { id, convertedDate, memo: memo?.trim() || undefined, createdAt: new Date().toISOString() },
        ],
      }));
      showToast('마일리지 포상 휴가(1일)를 기록했습니다.');
      return `mileage:${id}`;
    },
    [commitState, showToast],
  );

  const deleteMileage = useCallback(
    (mileageId: string) => {
      const rawId = mileageId.replace(/^mileage:/, '');
      commitState((prev) => ({
        ...prev,
        mileages: prev.mileages.filter((m) => m.id !== rawId),
      }));
      showToast('마일리지 기록을 삭제했습니다. 연결된 날짜는 경고 탭에서 확인하세요.');
    },
    [commitState, showToast],
  );

  const addCustomGrant = useCallback(
    (input: {
      title: string;
      category: CustomGrantCategory;
      totalDays: number;
      usableFrom?: ISODate;
      expiresOn?: ISODate;
      memo?: string;
    }) => {
      const id = makeId('c');
      commitState((prev) => ({
        ...prev,
        customGrants: [
          ...prev.customGrants,
          {
            id,
            title: input.title.trim() || '기타 휴가',
            category: input.category,
            totalDays: Math.max(1, Math.floor(input.totalDays)),
            usableFrom: input.usableFrom && isValidISODate(input.usableFrom) ? input.usableFrom : undefined,
            expiresOn: input.expiresOn && isValidISODate(input.expiresOn) ? input.expiresOn : undefined,
            memo: input.memo?.trim() || undefined,
            createdAt: new Date().toISOString(),
          },
        ],
      }));
      showToast(`'${input.title.trim() || '기타 휴가'}' (${input.totalDays}일)를 추가했습니다.`);
      return `custom:${id}`;
    },
    [commitState, showToast],
  );

  const updateCustomGrant = useCallback(
    (
      id: string,
      patch: Partial<{
        title: string;
        category: CustomGrantCategory;
        totalDays: number;
        usableFrom: ISODate | undefined;
        expiresOn: ISODate | undefined;
        memo: string | undefined;
      }>,
    ) => {
      const rawId = id.replace(/^custom:/, '');
      commitState((prev) => ({
        ...prev,
        customGrants: prev.customGrants.map((g) => (g.id === rawId ? { ...g, ...patch } : g)),
      }));
      showToast('휴가 정보를 수정했습니다.');
    },
    [commitState, showToast],
  );

  const deleteCustomGrant = useCallback(
    (id: string) => {
      const rawId = id.replace(/^custom:/, '');
      commitState((prev) => ({
        ...prev,
        customGrants: prev.customGrants.filter((g) => g.id !== rawId),
      }));
      showToast('기타 휴가를 삭제했습니다.');
    },
    [commitState, showToast],
  );

  const linkDatesToGrant = useCallback(
    (dates: ISODate[], grantId: string, category: LeaveCategory) => {
      if (!grantId) return;
      commitState((prev) => {
        const nextEntries = { ...prev.dayEntries };
        for (const d of dates) {
          nextEntries[d] = {
            ...(nextEntries[d] ?? { date: d, category }),
            date: d,
            category,
            grantId,
          };
        }
        return { ...prev, dayEntries: nextEntries };
      });
      showToast(`${dates.length}일을 선택한 휴가 항목에 연결했습니다.`);
    },
    [commitState, showToast],
  );

  const importPredyEntries = useCallback(
    (
      entries: Record<ISODate, DayEntry>,
      mode: 'merge' | 'overwrite',
      profilePatch?: Partial<Profile>,
    ) => {
      commitState((prev) => {
        let nextDayEntries: Record<ISODate, DayEntry>;
        if (mode === 'overwrite') {
          nextDayEntries = { ...entries };
        } else {
          // Preserve existing grantId and note when the imported category matches
          nextDayEntries = { ...prev.dayEntries };
          for (const [date, incoming] of Object.entries(entries)) {
            const existing = prev.dayEntries[date];
            if (existing && existing.category === incoming.category) {
              nextDayEntries[date] = {
                ...incoming,
                grantId: incoming.grantId ?? existing.grantId,
                note: existing.note,
              };
            } else {
              nextDayEntries[date] = incoming;
            }
          }
        }
        return {
          ...prev,
          profile: profilePatch ? { ...prev.profile, ...profilePatch } : prev.profile,
          dayEntries: nextDayEntries,
        };
      });
      setNeedsOnboarding(false);
      const dates = Object.keys(entries).sort();
      if (dates.length > 0) {
        jumpToDate(dates[0]);
      }
      showToast(`Predy 계획표에서 ${dates.length}일을 가져왔습니다. (실행취소 가능)`);
    },
    [commitState, jumpToDate, showToast],
  );

  const restoreFromBackup = useCallback(
    (backupState: PlannerState) => {
      commitState(() => backupState);
      setNeedsOnboarding(false);
      setCorruptedBackup(null);
      showToast('백업 파일을 복원했습니다.');
    },
    [commitState, showToast],
  );

  const undoLastAction = useCallback(() => {
    const prev = popUndoSnapshot();
    setCanUndo(hasUndoSnapshot());
    if (!prev) return;
    setState((curr) => {
      const next: PlannerState = {
        ...prev,
        revision: curr.revision + 1,
        updatedAt: new Date().toISOString(),
      };
      persistWithWarning(next);
      return next;
    });
    showToast('직전 변경을 되돌렸습니다.');
  }, [persistWithWarning, showToast]);

  const resetAllData = useCallback(async () => {
    await clearAllStoredState();
    setState(createDefaultState());
    setCanUndo(false);
    setSimulatedRefDate(null);
    setActiveBrush(null);
    setCorruptedBackup(null);
    setNeedsOnboarding(true);
    showToast('모든 데이터를 초기화했습니다.');
  }, [showToast]);

  const dismissCorruptedAndReset = useCallback(async () => {
    await resetAllData();
  }, [resetAllData]);

  const value: PlannerContextValue = {
    hydrated,
    needsOnboarding,
    corruptedBackup,
    state,
    todayKST,
    referenceDate,
    isSimulatingRefDate,
    selectedDate,
    visibleMonth,
    activeBrush,
    canUndo,
    toast,
    validation,
    stats,
    setSelectedDate,
    setVisibleMonth,
    jumpToDate,
    setActiveBrush,
    setReferenceDateSimulation,
    clearToast,
    showToast,
    completeOnboarding,
    updateProfile,
    setDayEntry,
    setMultipleDayEntries,
    removeDayEntry,
    removeDayEntries,
    removeEntriesByGrantId,
    paintPerformanceTriple,
    applyRecommendedTrip,
    addMileage,
    deleteMileage,
    addCustomGrant,
    updateCustomGrant,
    deleteCustomGrant,
    linkDatesToGrant,
    importPredyEntries,
    restoreFromBackup,
    undoLastAction,
    resetAllData,
    dismissCorruptedAndReset,
    dismissOnboardingFlag,
    setDismissOnboardingFlag,
  };

  return <PlannerContext.Provider value={value}>{children}</PlannerContext.Provider>;
}

export function usePlannerStore(): PlannerContextValue {
  const ctx = useContext(PlannerContext);
  if (!ctx) throw new Error('usePlannerStore must be used inside PlannerProvider');
  return ctx;
}
