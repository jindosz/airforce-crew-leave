import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, getTodayKST, toYearMonth } from '../domain/date';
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
  loadLatestState,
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

interface PlannerContextValue {
  hydrated: boolean;
  needsOnboarding: boolean;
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
  updateProfile: (patch: Partial<Profile>) => void;
  setDayEntry: (date: ISODate, category: LeaveCategory, grantId?: string, note?: string) => void;
  setMultipleDayEntries: (entries: DayEntry[], saveUndo?: boolean) => void;
  removeDayEntry: (date: ISODate) => void;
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

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const todayKST = useMemo(() => getTodayKST(), []);
  const [hydrated, setHydrated] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [dismissOnboardingFlag, setDismissOnboardingFlag] = useState(false);
  const [state, setState] = useState<PlannerState>(() => createDefaultState());
  const [selectedDate, setSelectedDate] = useState<ISODate>(todayKST);
  const [visibleMonth, setVisibleMonth] = useState<YearMonth>(toYearMonth(todayKST));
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
    }, 3200);
  }, []);

  const clearToast = useCallback(() => {
    setToast(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      requestPersistentStorage().catch(() => {});
      const loaded = await loadLatestState();
      if (!active) return;
      if (loaded) {
        setState(loaded);
        setNeedsOnboarding(false);
        const startYM = toYearMonth(loaded.profile.enlistmentDate);
        const currYM = toYearMonth(todayKST);
        setVisibleMonth(currYM >= startYM ? currYM : startYM);
        setSelectedDate(
          todayKST >= loaded.profile.enlistmentDate ? todayKST : loaded.profile.enlistmentDate,
        );
      } else {
        setNeedsOnboarding(true);
      }
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, [todayKST]);

  const commitState = useCallback(
    (updater: (prev: PlannerState) => PlannerState, options?: { saveUndo?: boolean }) => {
      setState((prev) => {
        if (options?.saveUndo) {
          pushUndoSnapshot(prev);
          setCanUndo(true);
        }
        const nextBase = updater(prev);
        const next: PlannerState = {
          ...nextBase,
          revision: prev.revision + 1,
          updatedAt: new Date().toISOString(),
        };
        void persistState(next);
        return next;
      });
    },
    [],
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
      commitState((prev) => ({
        ...prev,
        profile,
      }));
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
    (patch: Partial<Profile>) => {
      commitState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
          annualQuotas: patch.annualQuotas
            ? { ...prev.profile.annualQuotas, ...patch.annualQuotas }
            : prev.profile.annualQuotas,
        },
      }));
      showToast('프로필을 업데이트했습니다.');
    },
    [commitState, showToast],
  );

  const setDayEntry = useCallback(
    (date: ISODate, category: LeaveCategory, grantId?: string, note?: string) => {
      commitState((prev) => ({
        ...prev,
        dayEntries: {
          ...prev.dayEntries,
          [date]: { date, category, grantId, note },
        },
      }));
    },
    [commitState],
  );

  const setMultipleDayEntries = useCallback(
    (entries: DayEntry[], saveUndo = false) => {
      commitState(
        (prev) => {
          const nextEntries = { ...prev.dayEntries };
          for (const e of entries) {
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
        const nextEntries = { ...prev.dayEntries };
        delete nextEntries[date];
        return { ...prev, dayEntries: nextEntries };
      });
    },
    [commitState],
  );

  const paintPerformanceTriple = useCallback(
    (startDate: ISODate, grantId: string) => {
      const triple: ISODate[] = [startDate, addDays(startDate, 1), addDays(startDate, 2)];
      commitState(
        (prev) => {
          const nextEntries = { ...prev.dayEntries };
          // Remove previous assignment for the same performance grant so it moves cleanly
          for (const [k, v] of Object.entries(nextEntries)) {
            if (v.grantId === grantId) {
              delete nextEntries[k];
            }
          }
          for (const d of triple) {
            nextEntries[d] = { date: d, category: 'performance', grantId };
          }
          return { ...prev, dayEntries: nextEntries };
        },
        { saveUndo: true },
      );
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
      setMultipleDayEntries(entries, true);
      if (entries.length > 0) {
        jumpToDate(entries[0].date);
      }
      showToast(`출타 ${entries.length}일을 자동 조합으로 등록했습니다.`);
    },
    [jumpToDate, setMultipleDayEntries, showToast],
  );

  const addMileage = useCallback(
    (convertedDate: ISODate, memo?: string) => {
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
      commitState(
        (prev) => ({
          ...prev,
          mileages: prev.mileages.filter((m) => m.id !== rawId),
        }),
        { saveUndo: true },
      );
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
            usableFrom: input.usableFrom || undefined,
            expiresOn: input.expiresOn || undefined,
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
      commitState(
        (prev) => ({
          ...prev,
          customGrants: prev.customGrants.filter((g) => g.id !== rawId),
        }),
        { saveUndo: true },
      );
      showToast('기타 휴가를 삭제했습니다.');
    },
    [commitState, showToast],
  );

  const linkDatesToGrant = useCallback(
    (dates: ISODate[], grantId: string, category: LeaveCategory) => {
      commitState(
        (prev) => {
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
        },
        { saveUndo: true },
      );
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
      commitState(
        (prev) => ({
          ...prev,
          profile: profilePatch ? { ...prev.profile, ...profilePatch } : prev.profile,
          dayEntries:
            mode === 'overwrite'
              ? { ...entries }
              : { ...prev.dayEntries, ...entries },
        }),
        { saveUndo: true },
      );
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
      commitState(() => backupState, { saveUndo: true });
      setNeedsOnboarding(false);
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
      void persistState(next);
      return next;
    });
    showToast('직전 변경을 되돌렸습니다.');
  }, [showToast]);

  const resetAllData = useCallback(async () => {
    await clearAllStoredState();
    setState(createDefaultState());
    setCanUndo(false);
    setSimulatedRefDate(null);
    setActiveBrush(null);
    setNeedsOnboarding(true);
    showToast('모든 데이터를 초기화했습니다.');
  }, [showToast]);

  const value: PlannerContextValue = {
    hydrated,
    needsOnboarding,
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
