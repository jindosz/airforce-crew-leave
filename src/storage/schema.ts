import { isValidISODate, isValidYearMonth } from '../domain/date';
import { getCohortPreset } from '../domain/cohorts';
import type {
  CustomGrantCategory,
  CustomGrantEntry,
  DayEntry,
  LeaveCategory,
  MileageEntry,
  PlannerState,
  Profile,
} from '../domain/types';

export const SCHEMA_VERSION = 1;

const VALID_CATEGORIES = new Set<LeaveCategory>([
  'annual_pfc',
  'annual_cpl',
  'annual_sgt',
  'performance',
  'reward',
  'consolation',
  'job',
  'petition',
  'official',
  'off',
  'outing',
]);

const VALID_CUSTOM_CATEGORIES = new Set<CustomGrantCategory>([
  'reward',
  'consolation',
  'petition',
  'official',
  'job',
]);

export function createDefaultState(): PlannerState {
  const preset878 = getCohortPreset(878)!;
  return {
    schemaVersion: SCHEMA_VERSION,
    revision: 0,
    updatedAt: new Date().toISOString(),
    profile: {
      name: '',
      cohort: preset878.cohort,
      enlistmentDate: preset878.enlistmentDate,
      graduationDate: preset878.graduationDate,
      crewStartMonth: null,
      visitOutingStartMonth: null,
      annualQuotas: { pfc: 10, cpl: 8, sgt: 10, job: 2 },
    },
    dayEntries: {},
    mileages: [],
    customGrants: [],
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateProfile(raw: unknown): Profile | null {
  if (!isObject(raw)) return null;
  if (typeof raw.name !== 'string') return null;
  if (raw.cohort !== null && (typeof raw.cohort !== 'number' || !Number.isInteger(raw.cohort))) {
    return null;
  }
  if (typeof raw.enlistmentDate !== 'string' || !isValidISODate(raw.enlistmentDate)) return null;
  if (typeof raw.graduationDate !== 'string' || !isValidISODate(raw.graduationDate)) return null;
  if (
    raw.crewStartMonth !== null &&
    (typeof raw.crewStartMonth !== 'string' || !isValidYearMonth(raw.crewStartMonth))
  ) {
    return null;
  }
  const rawVisit = raw.visitOutingStartMonth ?? null;
  if (rawVisit !== null && (typeof rawVisit !== 'string' || !isValidYearMonth(rawVisit))) {
    return null;
  }
  if (!isObject(raw.annualQuotas)) return null;
  const { pfc, cpl, sgt, job } = raw.annualQuotas;
  if (
    typeof pfc !== 'number' ||
    typeof cpl !== 'number' ||
    typeof sgt !== 'number' ||
    typeof job !== 'number' ||
    !Number.isFinite(pfc) ||
    !Number.isFinite(cpl) ||
    !Number.isFinite(sgt) ||
    !Number.isFinite(job) ||
    pfc < 0 ||
    cpl < 0 ||
    sgt < 0 ||
    job < 0
  ) {
    return null;
  }

  return {
    name: raw.name.slice(0, 40),
    cohort: raw.cohort,
    enlistmentDate: raw.enlistmentDate,
    graduationDate: raw.graduationDate,
    crewStartMonth: raw.crewStartMonth,
    visitOutingStartMonth: rawVisit,
    annualQuotas: {
      pfc: Math.floor(pfc),
      cpl: Math.floor(cpl),
      sgt: Math.floor(sgt),
      job: Math.floor(job),
    },
  };
}

export function validatePlannerState(raw: unknown): { ok: true; state: PlannerState } | { ok: false; error: string } {
  if (!isObject(raw)) return { ok: false, error: '올바른 JSON 객체가 아닙니다.' };

  // Support wrapper { app, state } or direct PlannerState
  const candidate = isObject(raw.state) ? raw.state : raw;

  const profile = validateProfile(candidate.profile);
  if (!profile) return { ok: false, error: '프로필(기수/입대일/수료일/크루 시작월) 형식이 올바르지 않습니다.' };

  const schemaVersion =
    typeof candidate.schemaVersion === 'number' && Number.isInteger(candidate.schemaVersion)
      ? candidate.schemaVersion
      : SCHEMA_VERSION;
  const revision =
    typeof candidate.revision === 'number' && Number.isInteger(candidate.revision) && candidate.revision >= 0
      ? candidate.revision
      : 1;
  const updatedAt =
    typeof candidate.updatedAt === 'string' ? candidate.updatedAt : new Date().toISOString();

  if (!isObject(candidate.dayEntries)) {
    return { ok: false, error: '일자별 휴가 기록(dayEntries) 형식이 올바르지 않습니다.' };
  }
  const dayEntries: Record<string, DayEntry> = {};
  for (const [key, val] of Object.entries(candidate.dayEntries)) {
    if (!isValidISODate(key) || !isObject(val)) {
      return { ok: false, error: `잘못된 일자 기록이 포함되어 있습니다 (${key}).` };
    }
    if (typeof val.category !== 'string' || !VALID_CATEGORIES.has(val.category as LeaveCategory)) {
      return { ok: false, error: `알 수 없는 휴가 종류가 포함되어 있습니다 (${key}: ${String(val.category)}).` };
    }
    if (val.grantId !== undefined && typeof val.grantId !== 'string') {
      return { ok: false, error: `잘못된 휴가 연결 ID가 있습니다 (${key}).` };
    }
    dayEntries[key] = {
      date: key,
      category: val.category as LeaveCategory,
      grantId: typeof val.grantId === 'string' && val.grantId.length > 0 ? val.grantId : undefined,
      note: typeof val.note === 'string' ? val.note.slice(0, 200) : undefined,
    };
  }

  if (!Array.isArray(candidate.mileages)) {
    return { ok: false, error: '마일리지 목록(mileages) 형식이 올바르지 않습니다.' };
  }
  const mileages: MileageEntry[] = [];
  for (const item of candidate.mileages) {
    if (!isObject(item) || typeof item.id !== 'string' || typeof item.convertedDate !== 'string') {
      return { ok: false, error: '마일리지 항목 형식이 올바르지 않습니다.' };
    }
    if (!isValidISODate(item.convertedDate)) {
      return { ok: false, error: `잘못된 마일리지 변환일자가 있습니다 (${item.convertedDate}).` };
    }
    mileages.push({
      id: item.id,
      convertedDate: item.convertedDate,
      memo: typeof item.memo === 'string' ? item.memo.slice(0, 200) : undefined,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : updatedAt,
    });
  }

  if (!Array.isArray(candidate.customGrants)) {
    return { ok: false, error: '기타 휴가 목록(customGrants) 형식이 올바르지 않습니다.' };
  }
  const customGrants: CustomGrantEntry[] = [];
  for (const item of candidate.customGrants) {
    if (
      !isObject(item) ||
      typeof item.id !== 'string' ||
      typeof item.title !== 'string' ||
      typeof item.category !== 'string' ||
      !VALID_CUSTOM_CATEGORIES.has(item.category as CustomGrantCategory) ||
      typeof item.totalDays !== 'number' ||
      item.totalDays < 1
    ) {
      return { ok: false, error: '기타 휴가 항목 형식이 올바르지 않습니다.' };
    }
    if (item.usableFrom !== undefined && (typeof item.usableFrom !== 'string' || !isValidISODate(item.usableFrom))) {
      return { ok: false, error: `기타 휴가 시작일이 올바르지 않습니다 (${item.title}).` };
    }
    if (item.expiresOn !== undefined && (typeof item.expiresOn !== 'string' || !isValidISODate(item.expiresOn))) {
      return { ok: false, error: `기타 휴가 만료일이 올바르지 않습니다 (${item.title}).` };
    }
    customGrants.push({
      id: item.id,
      title: item.title.slice(0, 60),
      category: item.category as CustomGrantCategory,
      totalDays: Math.floor(item.totalDays),
      usableFrom: typeof item.usableFrom === 'string' ? item.usableFrom : undefined,
      expiresOn: typeof item.expiresOn === 'string' ? item.expiresOn : undefined,
      memo: typeof item.memo === 'string' ? item.memo.slice(0, 200) : undefined,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : updatedAt,
    });
  }

  return {
    ok: true,
    state: {
      schemaVersion: Math.max(schemaVersion, SCHEMA_VERSION),
      revision,
      updatedAt,
      profile,
      dayEntries,
      mileages,
      customGrants,
    },
  };
}

export function serializeBackupJson(state: PlannerState): string {
  return JSON.stringify(
    {
      app: 'airforce-crew-leave',
      exportedAt: new Date().toISOString(),
      schemaVersion: SCHEMA_VERSION,
      state,
    },
    null,
    2,
  );
}

export function parseAndValidateBackupJson(
  text: string,
): { ok: true; state: PlannerState } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON 파일을 파싱할 수 없습니다. 파일이 손상되었는지 확인해 주세요.' };
  }
  return validatePlannerState(parsed);
}
