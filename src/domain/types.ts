export type ISODate = string; // 'YYYY-MM-DD'
export type YearMonth = string; // 'YYYY-MM'

export type Rank = 'pvt' | 'pfc' | 'cpl' | 'sgt';

export type LeaveCategory =
  | 'annual_pfc'
  | 'annual_cpl'
  | 'annual_sgt'
  | 'performance'
  | 'reward'
  | 'consolation'
  | 'job'
  | 'petition'
  | 'official'
  | 'off'
  | 'outing';

export type CustomGrantCategory = 'reward' | 'consolation' | 'petition' | 'official' | 'job';

export type GrantKind =
  | 'performance'
  | 'crew'
  | 'annual'
  | 'job'
  | 'mileage'
  | 'custom'
  | 'visit_outing';

export type WarningSeverity = 'error' | 'warning' | 'info';

export type GrantStatus =
  | 'used'
  | 'assigned'
  | 'available'
  | 'imminent'
  | 'expired'
  | 'invalid'
  | 'unusable_short_window'
  | 'pending_next_rank_leave';

export interface CohortPreset {
  cohort: number;
  enlistmentDate: ISODate;
  graduationDate: ISODate;
  confirmed: boolean;
  note?: string;
}

export interface Profile {
  name: string;
  cohort: number | null;
  enlistmentDate: ISODate;
  graduationDate: ISODate;
  crewStartMonth: YearMonth | null;
  visitOutingStartMonth: YearMonth | null;
  annualQuotas: {
    pfc: number;
    cpl: number;
    sgt: number;
    job: number;
  };
}

export interface DayEntry {
  date: ISODate;
  category: LeaveCategory;
  grantId?: string;
  note?: string;
}

export interface MileageEntry {
  id: string;
  convertedDate: ISODate;
  memo?: string;
  createdAt: string;
}

export interface CustomGrantEntry {
  id: string;
  title: string;
  category: CustomGrantCategory;
  totalDays: number;
  usableFrom?: ISODate;
  expiresOn?: ISODate;
  memo?: string;
  createdAt: string;
}

export interface PlannerState {
  schemaVersion: number;
  revision: number;
  updatedAt: string;
  profile: Profile;
  dayEntries: Record<ISODate, DayEntry>;
  mileages: MileageEntry[];
  customGrants: CustomGrantEntry[];
}

export interface ServiceSchedule {
  enlistmentDate: ISODate;
  graduationDate: ISODate;
  baseRankDate: ISODate;
  pfcDate: ISODate;
  cplDate: ISODate;
  sgtDate: ISODate;
  dischargeDate: ISODate;
  totalServiceDays: number;
}

export interface RankInfo {
  rank: Rank;
  rankLabel: string;
  step: number; // pvt: 0..2, pfc: 1..6, cpl: 1..6, sgt: 1..7
  displayLabel: string; // e.g. '일병 6호봉', '병장 7호봉', '훈련병(이병)'
  rankStart: ISODate;
  rankEnd: ISODate;
}

export interface ServiceStats {
  referenceDate: ISODate;
  rankInfo: RankInfo;
  totalServiceDays: number;
  elapsedDays: number;
  remainingDays: number; // discharge D-Day
  progressPct: number; // 0..100
  militaryClock: string; // 'HH:MM'
  totalLeaveDays: number; // excludes off & outing
  actualWorkDays: number;
  nextTripStart: ISODate | null;
  nextTripDDay: number | null;
}

export interface LeaveBlock {
  id: string;
  startDate: ISODate;
  endDate: ISODate;
  dates: ISODate[];
  categories: LeaveCategory[];
  hasRegularVacation: boolean;
}

export interface ComputedGrant {
  id: string;
  kind: GrantKind;
  category: LeaveCategory;
  label: string;
  totalDays: number;
  generatedOn?: ISODate;
  usableFrom?: ISODate;
  requiresBlockStartOnOrAfter?: ISODate;
  expiresOn?: ISODate;
  cycleIndex?: number;
  crewMonth?: YearMonth;
  rank?: Rank;
  step?: number;
  rankOrdinal?: number;
  isSixthStep?: boolean;
  unusableShortWindow?: boolean;
  memo?: string;
}

export interface ResolvedDayEntry {
  date: ISODate;
  category: LeaveCategory;
  explicitGrantId?: string;
  effectiveGrantId?: string;
  suggested?: boolean;
  note?: string;
}

export interface GrantSummary {
  grant: ComputedGrant;
  assignedDates: ISODate[];
  usedDays: number;
  remainingDays: number;
  status: GrantStatus;
  nextRankFirstBlock?: LeaveBlock | null;
  effectiveDeadline?: ISODate | null;
  statusNote?: string;
}

export interface LeaveWarning {
  id: string;
  severity: WarningSeverity;
  code:
    | 'perf_expired'
    | 'perf_imminent'
    | 'perf_split'
    | 'perf_window'
    | 'perf_quota'
    | 'perf_unassigned'
    | 'perf_unmatched'
    | 'perf_short_window'
    | 'crew_expired'
    | 'crew_imminent'
    | 'crew_block_start'
    | 'crew_window'
    | 'crew_quota'
    | 'crew_unassigned'
    | 'annual_expired'
    | 'annual_imminent'
    | 'annual_window'
    | 'annual_quota'
    | 'annual_unassigned'
    | 'mileage_expired'
    | 'mileage_imminent'
    | 'mileage_window'
    | 'mileage_sixth_missed'
    | 'mileage_sixth_pending'
    | 'mileage_quota'
    | 'mileage_unassigned'
    | 'custom_expired'
    | 'custom_imminent'
    | 'custom_window'
    | 'custom_quota'
    | 'custom_unassigned'
    | 'job_quota'
    | 'out_of_service'
    | 'orphan_grant'
    | 'unlinked_reward'
    | 'unlinked_consolation'
    | 'crew_start_unset'
    | 'visit_start_unset'
    | 'visit_expired'
    | 'visit_imminent'
    | 'visit_window'
    | 'visit_non_holiday'
    | 'visit_quota'
    | 'visit_unassigned'
    | 'visit_short_window'
    | 'outing_non_weekday';
  title: string;
  message: string;
  grantId?: string;
  date?: ISODate;
  dates?: ISODate[];
}

export interface AllocationResult {
  resolvedDays: Record<ISODate, ResolvedDayEntry>;
  grantAssignments: Record<string, ISODate[]>;
  unlinkedPerformanceDates: ISODate[];
  unlinkedRewardDates: ISODate[];
  unlinkedConsolationDates: ISODate[];
  orphanLinks: { date: ISODate; grantId: string; category: LeaveCategory }[];
}

export interface ValidationResult {
  schedule: ServiceSchedule;
  absenceBlocks: LeaveBlock[];
  regularVacationBlocks: LeaveBlock[];
  grants: ComputedGrant[];
  allocation: AllocationResult;
  summaries: GrantSummary[];
  summaryMap: Record<string, GrantSummary>;
  warnings: LeaveWarning[];
  weekendPlainOutingDates: ISODate[];
  counts: { error: number; warning: number; info: number };
}

export interface RecommendedAllocation {
  grantId: string;
  category: LeaveCategory;
  label: string;
  dates: ISODate[];
}
