import { addDays } from './date';
import type { CohortPreset, ISODate } from './types';

export const COHORT_PRESETS: CohortPreset[] = [
  { cohort: 860, enlistmentDate: '2024-08-05', graduationDate: '2024-09-06', confirmed: true },
  { cohort: 861, enlistmentDate: '2024-09-09', graduationDate: '2024-10-11', confirmed: true },
  { cohort: 862, enlistmentDate: '2024-10-14', graduationDate: '2024-11-15', confirmed: true },
  { cohort: 863, enlistmentDate: '2024-11-18', graduationDate: '2024-12-20', confirmed: true },
  { cohort: 864, enlistmentDate: '2024-12-23', graduationDate: '2025-01-24', confirmed: true },
  { cohort: 865, enlistmentDate: '2025-02-03', graduationDate: '2025-03-07', confirmed: true },
  { cohort: 866, enlistmentDate: '2025-03-10', graduationDate: '2025-04-11', confirmed: true },
  { cohort: 867, enlistmentDate: '2025-04-14', graduationDate: '2025-05-16', confirmed: true },
  { cohort: 868, enlistmentDate: '2025-05-19', graduationDate: '2025-06-20', confirmed: true },
  { cohort: 869, enlistmentDate: '2025-06-23', graduationDate: '2025-07-25', confirmed: true },
  { cohort: 870, enlistmentDate: '2025-07-28', graduationDate: '2025-08-29', confirmed: true },
  { cohort: 871, enlistmentDate: '2025-09-01', graduationDate: '2025-10-02', confirmed: true },
  {
    cohort: 872,
    enlistmentDate: '2025-10-13',
    graduationDate: '2025-11-14',
    confirmed: false,
    note: '추석 연휴 반영 확인 필요',
  },
  { cohort: 873, enlistmentDate: '2025-11-17', graduationDate: '2025-12-19', confirmed: true },
  { cohort: 874, enlistmentDate: '2025-12-22', graduationDate: '2026-01-23', confirmed: true },
  { cohort: 875, enlistmentDate: '2026-01-19', graduationDate: '2026-02-20', confirmed: true },
  { cohort: 876, enlistmentDate: '2026-02-23', graduationDate: '2026-03-27', confirmed: true },
  { cohort: 877, enlistmentDate: '2026-03-23', graduationDate: '2026-04-24', confirmed: true },
  { cohort: 878, enlistmentDate: '2026-04-20', graduationDate: '2026-05-22', confirmed: true },
  { cohort: 879, enlistmentDate: '2026-05-18', graduationDate: '2026-06-19', confirmed: true },
  { cohort: 880, enlistmentDate: '2026-06-22', graduationDate: '2026-07-24', confirmed: true },
  { cohort: 881, enlistmentDate: '2026-07-27', graduationDate: '2026-08-28', confirmed: true },
  { cohort: 882, enlistmentDate: '2026-08-31', graduationDate: '2026-10-02', confirmed: true },
  { cohort: 883, enlistmentDate: '2026-09-28', graduationDate: '2026-10-30', confirmed: true },
  { cohort: 884, enlistmentDate: '2026-10-26', graduationDate: '2026-11-27', confirmed: true },
  { cohort: 885, enlistmentDate: '2026-11-23', graduationDate: '2026-12-24', confirmed: true },
  { cohort: 886, enlistmentDate: '2026-12-21', graduationDate: '2027-01-22', confirmed: true },
  { cohort: 887, enlistmentDate: '2027-01-18', graduationDate: '2027-02-19', confirmed: true },
  { cohort: 888, enlistmentDate: '2027-02-15', graduationDate: '2027-03-19', confirmed: true },
  { cohort: 889, enlistmentDate: '2027-03-15', graduationDate: '2027-04-16', confirmed: true },
  { cohort: 890, enlistmentDate: '2027-04-12', graduationDate: '2027-05-14', confirmed: true },
  {
    cohort: 891,
    enlistmentDate: '2027-05-10',
    graduationDate: '2027-06-11',
    confirmed: false,
    note: '잠정 일정(병무청 확정 확인)',
  },
  {
    cohort: 892,
    enlistmentDate: '2027-06-07',
    graduationDate: '2027-07-09',
    confirmed: false,
    note: '잠정 일정(병무청 확정 확인)',
  },
  {
    cohort: 893,
    enlistmentDate: '2027-08-02',
    graduationDate: '2027-09-03',
    confirmed: false,
    note: '잠정 일정(병무청 확정 확인)',
  },
  {
    cohort: 894,
    enlistmentDate: '2027-08-30',
    graduationDate: '2027-10-01',
    confirmed: false,
    note: '잠정 일정(병무청 확정 확인)',
  },
];

export function getCohortPreset(cohort: number): CohortPreset | undefined {
  return COHORT_PRESETS.find((c) => c.cohort === cohort);
}

export function estimateGraduationDate(enlistmentDate: ISODate): ISODate {
  return addDays(enlistmentDate, 32);
}
