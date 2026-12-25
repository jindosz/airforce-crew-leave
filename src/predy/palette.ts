import type { LeaveCategory } from '../domain/types';

export type RGB = readonly [number, number, number];

export const PREDY_CATEGORIES: readonly LeaveCategory[] = [
  'annual_pfc',
  'annual_cpl',
  'annual_sgt',
  'performance',
  'reward',
  'job',
  'petition',
  'consolation',
  'official',
  'off',
  'outing',
] as const;

export const PREDY_DEFAULT_PALETTE: Record<LeaveCategory, RGB> = {
  annual_pfc: [79, 194, 248],
  annual_cpl: [128, 199, 131],
  annual_sgt: [255, 182, 78],
  performance: [184, 105, 198],
  reward: [226, 116, 117],
  job: [240, 97, 146],
  petition: [255, 212, 77],
  consolation: [76, 181, 172],
  official: [121, 134, 203],
  off: [189, 189, 189],
  outing: [77, 208, 226],
};

export const CATEGORY_META: Record<
  LeaveCategory,
  { label: string; shortLabel: string; hex: string; textHex: string }
> = {
  annual_pfc: { label: '일병 연가', shortLabel: '일병', hex: '#4FC2F8', textHex: '#0F172A' },
  annual_cpl: { label: '상병 연가', shortLabel: '상병', hex: '#80C783', textHex: '#0F172A' },
  annual_sgt: { label: '병장 연가', shortLabel: '병장', hex: '#FFB64E', textHex: '#0F172A' },
  performance: { label: '성과제', shortLabel: '성과', hex: '#B869C6', textHex: '#FFFFFF' },
  reward: { label: '포상 휴가', shortLabel: '포상', hex: '#E27475', textHex: '#0F172A' },
  job: { label: '구직 휴가', shortLabel: '구직', hex: '#F06192', textHex: '#0F172A' },
  petition: { label: '청원 휴가', shortLabel: '청원', hex: '#FFD44D', textHex: '#0F172A' },
  consolation: { label: '위로 휴가', shortLabel: '위로', hex: '#4CB5AC', textHex: '#0F172A' },
  official: { label: '공가', shortLabel: '공가', hex: '#7986CB', textHex: '#FFFFFF' },
  off: { label: '근무 OFF', shortLabel: 'OFF', hex: '#BDBDBD', textHex: '#0F172A' },
  outing: { label: '외출', shortLabel: '외출', hex: '#4DD0E2', textHex: '#0F172A' },
};

export const VISIT_OUTING_META = {
  label: '면회외출',
  shortLabel: '면회',
  hex: '#0E7490',
  textHex: '#FFFFFF',
} as const;

export function rgbDistance(a: RGB, b: RGB): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export function classifyColor(
  rgb: RGB,
  palette: Record<LeaveCategory, RGB>,
  maxDistance = 60,
): { category: LeaveCategory; distance: number; confidence: number; ambiguous: boolean } | null {
  // Ignore near-white background
  if (rgb[0] > 235 && rgb[1] > 235 && rgb[2] > 235) return null;

  let bestCat: LeaveCategory | null = null;
  let bestDist = Infinity;
  let secondDist = Infinity;

  for (const cat of PREDY_CATEGORIES) {
    const d = rgbDistance(rgb, palette[cat]);
    if (d < bestDist) {
      secondDist = bestDist;
      bestDist = d;
      bestCat = cat;
    } else if (d < secondDist) {
      secondDist = d;
    }
  }

  if (!bestCat || bestDist > maxDistance) return null;
  const confidence = Math.max(0, Math.min(1, 1 - bestDist / (maxDistance * 1.15)));
  const ambiguous = bestDist > 34 || secondDist - bestDist < 3;
  return { category: bestCat, distance: bestDist, confidence, ambiguous };
}
