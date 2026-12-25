import {
  addDays,
  addMonthsToYearMonth,
  daysInMonth,
  diffDays,
  getDayOfWeek,
  listMonthsBetween,
  toYearMonth,
} from '../domain/date';
import type { DayEntry, ISODate, LeaveCategory, YearMonth } from '../domain/types';
import {
  classifyColor,
  PREDY_CATEGORIES,
  PREDY_DEFAULT_PALETTE,
  type RGB,
} from './palette';

export interface ImageDataLike {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface PredyParseOptions {
  startYearMonth: YearMonth;
  graduationDate: ISODate;
  dischargeDate: ISODate;
}

export interface UncertainDay {
  date: ISODate;
  suggestedCategory: LeaveCategory;
  sampledRgb: RGB;
  confidence: number;
}

export interface PredyParseResult {
  entries: Record<ISODate, DayEntry>;
  countsByCategory: Record<LeaveCategory, number>;
  calibratedPalette: boolean;
  palette: Record<LeaveCategory, RGB>;
  detectedMonths: number;
  expectedMonthCount: number;
  monthCountMatch: boolean;
  missingMonthSlots: number[];
  hasDigitEvidence: boolean;
  uncertainDays: UncertainDay[];
  autoLinkedPerformanceCount: number;
  weekdayCheckOk: boolean;
  hasAlignmentWarning: boolean;
  warnings: string[];
}

function getPixel(img: ImageDataLike, x: number, y: number): RGB {
  const cx = Math.max(0, Math.min(img.width - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(img.height - 1, Math.round(y)));
  const idx = (cy * img.width + cx) * 4;
  return [img.data[idx], img.data[idx + 1], img.data[idx + 2]];
}

function isGridGray(rgb: RGB): boolean {
  const [r, g, b] = rgb;
  return r >= 120 && r <= 232 && Math.abs(r - g) < 18 && Math.abs(g - b) < 18 && Math.abs(r - b) < 18;
}

function isNearWhite(rgb: RGB): boolean {
  return rgb[0] > 235 && rgb[1] > 235 && rgb[2] > 235;
}

function luminance(rgb: RGB): number {
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
}

function medianRgb(pixels: RGB[]): RGB {
  const rs = pixels.map((p) => p[0]).sort((a, b) => a - b);
  const gs = pixels.map((p) => p[1]).sort((a, b) => a - b);
  const bs = pixels.map((p) => p[2]).sort((a, b) => a - b);
  const mid = Math.floor(pixels.length / 2);
  return [rs[mid], gs[mid], bs[mid]];
}

function chroma(rgb: RGB): number {
  return Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2]);
}

function calibrateLegendPalette(img: ImageDataLike): {
  palette: Record<LeaveCategory, RGB>;
  calibrated: boolean;
} {
  const yStart = Math.floor(img.height * 0.9);
  const yEnd = img.height - 4;
  // Score scanlines by chromatic pixel count so gray footer divider lines never win
  let bestY = -1;
  let bestCount = 0;
  for (let y = yStart; y < yEnd; y += 2) {
    let cnt = 0;
    for (let x = 0; x < img.width; x += 4) {
      if (chroma(getPixel(img, x, y)) > 25) cnt += 1;
    }
    if (cnt > bestCount) {
      bestCount = cnt;
      bestY = y;
    }
  }

  if (bestY < 0 || bestCount < img.width * 0.06) {
    return { palette: { ...PREDY_DEFAULT_PALETTE }, calibrated: false };
  }

  // Find horizontal pill spans along bestY
  const minPillWidth = Math.max(12, Math.floor(img.width * 0.015));
  const spans: Array<[number, number]> = [];
  let inRun = false;
  let start = 0;
  for (let x = 0; x < img.width; x += 1) {
    const bg = isNearWhite(getPixel(img, x, bestY));
    if (!bg && !inRun) {
      inRun = true;
      start = x;
    } else if (bg && inRun) {
      if (x - start >= minPillWidth) {
        spans.push([start, x]);
      }
      inRun = false;
    }
  }
  if (inRun && img.width - start >= minPillWidth) {
    spans.push([start, img.width]);
  }

  if (spans.length !== PREDY_CATEGORIES.length) {
    return { palette: { ...PREDY_DEFAULT_PALETTE }, calibrated: false };
  }

  // Determine pill vertical top/bottom using first span center
  const sampleX = Math.floor((spans[0][0] + spans[0][1]) / 2);
  let pillTop = bestY;
  while (pillTop > yStart && !isNearWhite(getPixel(img, sampleX, pillTop - 1))) pillTop -= 1;
  let pillBot = bestY;
  while (pillBot < yEnd && !isNearWhite(getPixel(img, sampleX, pillBot + 1))) pillBot += 1;

  const pillH = Math.max(4, pillBot - pillTop + 1);
  const topBandStart = pillTop + Math.floor(pillH * 0.08);
  const topBandEnd = Math.max(topBandStart + 2, pillTop + Math.floor(pillH * 0.32));

  const calibratedPalette: Record<LeaveCategory, RGB> = { ...PREDY_DEFAULT_PALETTE };
  for (let i = 0; i < spans.length; i += 1) {
    const [x0, x1] = spans[i];
    const samples: RGB[] = [];
    const padX = Math.max(2, Math.floor((x1 - x0) * 0.06));
    for (let y = topBandStart; y <= topBandEnd; y += 1) {
      for (let x = x0 + padX; x < x1 - padX; x += 2) {
        const px = getPixel(img, x, y);
        if (!isNearWhite(px) && luminance(px) > 105) {
          samples.push(px);
        }
      }
    }
    if (samples.length < 4) {
      // Fallback to whole pill avoiding text
      for (let y = pillTop + 2; y < pillBot - 1; y += 2) {
        for (let x = x0 + padX; x < x1 - padX; x += 3) {
          const px = getPixel(img, x, y);
          if (!isNearWhite(px) && luminance(px) > 105) {
            samples.push(px);
          }
        }
      }
    }
    if (samples.length >= 4) {
      calibratedPalette[PREDY_CATEGORIES[i]] = medianRgb(samples);
    }
  }

  return { palette: calibratedPalette, calibrated: true };
}

function groupIndices(indices: number[], maxGap = 5): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < indices.length) {
    let j = i;
    while (j + 1 < indices.length && indices[j + 1] - indices[j] <= maxGap) {
      j += 1;
    }
    out.push(Math.round((indices[i] + indices[j]) / 2));
    i = j + 1;
  }
  return out;
}

interface DetectedBox {
  bandIndex: number;
  x0: number;
  x1: number;
  centerX: number;
  colSlot: number;
  hlines: number[];
}

function detectHorizontalLinesInSpan(
  img: ImageDataLike,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  ratio = 0.65,
): number[] {
  const spanW = x1 - x0;
  const threshold = spanW * ratio;
  const stepX = spanW > 200 ? 2 : 1;
  const hitRows: number[] = [];
  for (let y = y0; y <= y1; y += 1) {
    let hits = 0;
    for (let x = x0; x <= x1; x += stepX) {
      if (isGridGray(getPixel(img, x, y))) hits += stepX;
    }
    if (hits >= threshold) hitRows.push(y);
  }
  return groupIndices(hitRows, 5);
}

function detectMonthRowBands(img: ImageDataLike): Array<[number, number]> {
  const yStart = Math.floor(img.height * 0.06);
  const yEnd = Math.floor(img.height * 0.92);
  const stepX = Math.max(1, Math.floor(img.width / 500));
  const minGridPixels = Math.floor((img.width / stepX) * 0.08);
  const activeYs: number[] = [];

  for (let y = yStart; y < yEnd; y += 1) {
    let cnt = 0;
    for (let x = 0; x < img.width; x += stepX) {
      if (isGridGray(getPixel(img, x, y))) cnt += 1;
    }
    if (cnt >= minGridPixels) activeYs.push(y);
  }

  const maxBandGap = Math.max(18, Math.floor(img.height * 0.02));
  const minBandHeight = Math.max(90, Math.floor(img.height * 0.08));
  const bands: Array<[number, number]> = [];
  let start = -1;
  let prev = -1;
  for (const y of activeYs) {
    if (start < 0) {
      start = y;
      prev = y;
    } else if (y - prev <= maxBandGap) {
      prev = y;
    } else {
      if (prev - start >= minBandHeight) bands.push([start, prev]);
      start = y;
      prev = y;
    }
  }
  if (start >= 0 && prev - start >= minBandHeight) {
    bands.push([start, prev]);
  }
  return bands;
}

function normalizeTo14HorizontalLines(rawLines: number[]): number[] {
  if (rawLines.length === 14) return rawLines;
  const top = rawLines[0];
  const bottom = rawLines[rawLines.length - 1];
  const totalH = bottom - top;
  if (totalH <= 0) return rawLines;

  // Predy table proportion: header = 27, 12 body rows = 24 each => sum = 315
  const unitHeader = totalH * (27 / 315);
  const unitBody = totalH * (24 / 315);
  const out: number[] = [];
  for (let i = 0; i < 14; i += 1) {
    const expected = i === 0 ? top : top + unitHeader + (i - 1) * unitBody;
    let best = expected;
    let bestDiff = 6;
    for (const candidate of rawLines) {
      const diff = Math.abs(candidate - expected);
      if (diff <= bestDiff) {
        bestDiff = diff;
        best = candidate;
      }
    }
    out.push(Math.round(best));
  }
  return out;
}

function detectColumnBoxesInBand(
  img: ImageDataLike,
  y0: number,
  y1: number,
  bandIndex: number,
): DetectedBox[] {
  const bandH = y1 - y0;
  const colHits: number[] = [];
  const stepY = 2;
  const threshold = bandH * 0.36;
  for (let x = 0; x < img.width; x += 1) {
    let cnt = 0;
    for (let y = y0; y <= y1; y += stepY) {
      if (isGridGray(getPixel(img, x, y))) cnt += stepY;
    }
    if (cnt >= threshold) colHits.push(x);
  }
  const vlines = groupIndices(colHits, 5);
  if (vlines.length < 8) return [];

  const boxes: DetectedBox[] = [];
  let i = 0;
  while (i + 7 < vlines.length) {
    const candX0 = vlines[i];
    const candX1 = vlines[i + 7];
    const rawHlines = detectHorizontalLinesInSpan(
      img,
      candX0,
      candX1,
      Math.max(0, y0 - 8),
      Math.min(img.height - 1, y1 + 8),
      0.52,
    );
    if (rawHlines.length >= 10) {
      const firstCellH = detectHorizontalLinesInSpan(
        img,
        vlines[i],
        vlines[i + 1],
        Math.max(0, rawHlines[0] - 2),
        Math.min(img.height - 1, rawHlines[rawHlines.length - 1] + 2),
        0.5,
      );
      if (firstCellH.length >= 8) {
        boxes.push({
          bandIndex,
          x0: candX0,
          x1: candX1,
          centerX: (candX0 + candX1) / 2,
          colSlot: 0,
          hlines: normalizeTo14HorizontalLines(rawHlines),
        });
        i += 8;
        continue;
      }
    }
    i += 1;
  }

  return boxes;
}

function assignGridColumnSlots(boxes: DetectedBox[]): number {
  if (boxes.length === 0) return 0;
  const widths = boxes.map((b) => b.x1 - b.x0).sort((a, b) => a - b);
  const medianW = widths[Math.floor(widths.length / 2)];
  const centers = boxes.map((b) => b.centerX).sort((a, b) => a - b);
  const colCenters: number[] = [];
  for (const cx of centers) {
    const existing = colCenters.find((c) => Math.abs(c - cx) < medianW * 0.45);
    if (!existing) colCenters.push(cx);
  }
  colCenters.sort((a, b) => a - b);

  for (const box of boxes) {
    let bestCol = 0;
    let bestDist = Infinity;
    for (let c = 0; c < colCenters.length; c += 1) {
      const d = Math.abs(box.centerX - colCenters[c]);
      if (d < bestDist) {
        bestDist = d;
        bestCol = c;
      }
    }
    box.colSlot = bestCol;
  }
  return colCenters.length;
}

function checkMonthWeek0Digits(
  img: ImageDataLike,
  box: DetectedBox,
  firstDow: number,
): { hasAnyInk: boolean; matches: boolean } {
  if (box.hlines.length < 3) return { hasAnyInk: false, matches: true };
  const ny0 = box.hlines[1];
  const ny1 = box.hlines[2];
  const cellW = (box.x1 - box.x0) / 7;
  const colInk: boolean[] = [];

  for (let col = 0; col < 7; col += 1) {
    const sx = Math.floor(box.x0 + col * cellW) + 3;
    const ex = Math.ceil(box.x0 + (col + 1) * cellW) - 3;
    const sy = Math.floor(ny0) + 3;
    const ey = Math.ceil(ny1) - 3;
    let inkPixels = 0;
    for (let y = sy; y < ey; y += 1) {
      for (let x = sx; x < ex; x += 1) {
        const px = getPixel(img, x, y);
        // Dark or strongly colored digit ink (Sunday red, Saturday orange/blue, weekday dark)
        if (luminance(px) < 190 || chroma(px) > 50) {
          inkPixels += 1;
        }
      }
    }
    colInk.push(inkPixels >= 4);
  }

  const hasAnyInk = colInk.some(Boolean);
  if (!hasAnyInk) return { hasAnyInk: false, matches: true };

  // Leading empty cells before firstDow must have NO digit ink; cells >= firstDow must have ink
  for (let col = 0; col < 7; col += 1) {
    const expectedFilled = col >= firstDow;
    if (colInk[col] !== expectedFilled) {
      return { hasAnyInk: true, matches: false };
    }
  }
  return { hasAnyInk: true, matches: true };
}

function sampleBadgeRgb(
  img: ImageDataLike,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { rgb: RGB; nonWhiteRatio: number; isChromatic: boolean } | null {
  const padX = Math.max(2, Math.floor((x1 - x0) * 0.08));
  const padY = Math.max(2, Math.floor((y1 - y0) * 0.1));
  const sx = Math.floor(x0) + padX;
  const ex = Math.ceil(x1) - padX;
  const sy = Math.floor(y0) + padY;
  const ey = Math.ceil(y1) - padY;
  if (ex <= sx || ey <= sy) return null;

  let total = 0;
  const nonWhite: RGB[] = [];
  const chromatic: RGB[] = [];
  for (let y = sy; y < ey; y += 1) {
    for (let x = sx; x < ex; x += 1) {
      total += 1;
      const px = getPixel(img, x, y);
      // Exclude white background and dark label text
      if (!isNearWhite(px) && luminance(px) >= 105) {
        nonWhite.push(px);
        if (chroma(px) > 25) {
          chromatic.push(px);
        }
      }
    }
  }
  const nonWhiteRatio = total > 0 ? nonWhite.length / total : 0;
  if (total === 0 || nonWhite.length < Math.max(6, total * 0.22)) {
    return null;
  }

  // For chromatic badges, sample the most saturated 35% to reject JPEG text-edge chroma bleed
  if (chromatic.length >= Math.max(6, nonWhite.length * 0.45)) {
    const sorted = [...chromatic].sort((a, b) => chroma(b) - chroma(a));
    const take = Math.max(6, Math.floor(sorted.length * 0.35));
    return { rgb: medianRgb(sorted.slice(0, take)), nonWhiteRatio, isChromatic: true };
  }

  // Neutral gray badge (e.g. 근무 OFF #BDBDBD): require high fill ratio to ignore text-only markers like 입대/전역
  return { rgb: medianRgb(nonWhite), nonWhiteRatio, isChromatic: false };
}

function buildPerformanceWindows(graduationDate: ISODate, dischargeDate: ISODate) {
  const windows: Array<{ id: string; start: ISODate; end: ISODate }> = [];
  for (let k = 1; k <= 30; k += 1) {
    const start = addDays(graduationDate, 42 * k);
    if (start > dischargeDate) break;
    const nextStart = addDays(graduationDate, 42 * (k + 1));
    const rawEnd = addDays(nextStart, -1);
    const end = rawEnd <= dischargeDate ? rawEnd : dischargeDate;
    windows.push({ id: `perf:${k}`, start, end });
  }
  return windows;
}

export function parsePredyImageData(
  img: ImageDataLike,
  options: PredyParseOptions,
): PredyParseResult {
  const warnings: string[] = [];
  const { palette, calibrated } = calibrateLegendPalette(img);
  if (!calibrated) {
    warnings.push('하단 범례 자동 보정에 실패해 Predy 기본 색상표를 사용했습니다. 미리보기에서 결과를 확인해 주세요.');
  }

  const expectedMonths = listMonthsBetween(
    options.startYearMonth,
    toYearMonth(options.dischargeDate),
  );
  const expectedMonthCount = expectedMonths.length;

  const bands = detectMonthRowBands(img);
  const allBoxes: DetectedBox[] = [];
  for (let bandIdx = 0; bandIdx < bands.length; bandIdx += 1) {
    const [y0, y1] = bands[bandIdx];
    const rowBoxes = detectColumnBoxesInBand(img, y0, y1, bandIdx);
    for (const b of rowBoxes) allBoxes.push(b);
  }

  const colCount = assignGridColumnSlots(allBoxes);
  const gridCols = Math.max(6, colCount);

  const countsByCategory: Record<LeaveCategory, number> = {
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
  const entries: Record<ISODate, DayEntry> = {};
  const uncertainDays: UncertainDay[] = [];

  if (allBoxes.length === 0) {
    warnings.push('이미지에서 달력 격자를 찾지 못했습니다. Predy 앱에서 내보낸 원본 계획표 이미지인지 확인해 주세요.');
    return {
      entries,
      countsByCategory,
      calibratedPalette: calibrated,
      palette,
      detectedMonths: 0,
      expectedMonthCount,
      monthCountMatch: false,
      missingMonthSlots: expectedMonths.map((_, i) => i),
      hasDigitEvidence: false,
      uncertainDays,
      autoLinkedPerformanceCount: 0,
      weekdayCheckOk: false,
      hasAlignmentWarning: true,
      warnings,
    };
  }

  const boxBySlot = new Map<number, DetectedBox>();
  for (const box of allBoxes) {
    const slot = box.bandIndex * gridCols + box.colSlot;
    boxBySlot.set(slot, box);
  }

  const missingMonthSlots: number[] = [];
  for (let slot = 0; slot < expectedMonthCount; slot += 1) {
    if (!boxBySlot.has(slot)) missingMonthSlots.push(slot);
  }

  const monthCountMatch = allBoxes.length === expectedMonthCount && missingMonthSlots.length === 0;
  if (!monthCountMatch) {
    warnings.push(
      `감지된 달 수(${allBoxes.length}개월)가 예상 복무 개월 수(${expectedMonthCount}개월)와 다릅니다. 입대월/기수를 확인하세요.`,
    );
  }

  let hasDigitEvidence = false;
  let digitMismatchCount = 0;

  for (const [slot, box] of Array.from(boxBySlot.entries()).sort((a, b) => a[0] - b[0])) {
    const ym = addMonthsToYearMonth(options.startYearMonth, slot);
    const [yStr, mStr] = ym.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const dim = daysInMonth(year, month);
    const firstDow = getDayOfWeek(`${ym}-01`);

    const digitCheck = checkMonthWeek0Digits(img, box, firstDow);
    if (digitCheck.hasAnyInk) {
      hasDigitEvidence = true;
      if (!digitCheck.matches) digitMismatchCount += 1;
    }

    const hlines = box.hlines;
    const cellW = (box.x1 - box.x0) / 7;

    for (let day = 1; day <= dim; day += 1) {
      const offset = firstDow + day - 1;
      const week = Math.floor(offset / 7);
      const col = offset % 7;
      const badgeTopLineIdx = 2 + week * 2;
      if (badgeTopLineIdx + 1 >= hlines.length) continue;

      const by0 = hlines[badgeTopLineIdx];
      const by1 = hlines[badgeTopLineIdx + 1];
      const cx0 = box.x0 + col * cellW;
      const cx1 = box.x0 + (col + 1) * cellW;

      const sampled = sampleBadgeRgb(img, cx0, by0, cx1, by1);
      if (!sampled) continue;

      const classified = classifyColor(sampled.rgb, palette);
      if (!classified) continue;

      // Reject plain text-only markers (e.g. 입대/전역) masquerading as gray 근무 OFF
      if (classified.category === 'off' && (sampled.nonWhiteRatio < 0.5 || luminance(sampled.rgb) > 205)) {
        continue;
      }

      const iso = `${ym}-${String(day).padStart(2, '0')}`;
      entries[iso] = {
        date: iso,
        category: classified.category,
      };
      countsByCategory[classified.category] += 1;

      if (classified.ambiguous) {
        uncertainDays.push({
          date: iso,
          suggestedCategory: classified.category,
          sampledRgb: sampled.rgb,
          confidence: classified.confidence,
        });
      }
    }
  }

  // Auto-link consecutive 3-day performance chunks to matching performance cycles
  const perfWindows = buildPerformanceWindows(options.graduationDate, options.dischargeDate);
  const perfDates = Object.values(entries)
    .filter((e) => e.category === 'performance')
    .map((e) => e.date)
    .sort();
  const usedPerfIds = new Set<string>();
  let autoLinkedPerformanceCount = 0;

  const perfRuns: ISODate[][] = [];
  for (const d of perfDates) {
    const last = perfRuns[perfRuns.length - 1];
    if (!last || diffDays(last[last.length - 1], d) !== 1) {
      perfRuns.push([d]);
    } else {
      last.push(d);
    }
  }

  for (const run of perfRuns) {
    for (let i = 0; i < run.length; i += 3) {
      const chunk = run.slice(i, i + 3);
      if (chunk.length !== 3) continue;
      const first = chunk[0];
      const last = chunk[2];
      const match = perfWindows.find(
        (w) => !usedPerfIds.has(w.id) && first >= w.start && last <= w.end,
      );
      if (match) {
        usedPerfIds.add(match.id);
        for (const d of chunk) {
          entries[d].grantId = match.id;
        }
        autoLinkedPerformanceCount += 1;
      }
    }
  }

  const weekdayCheckOk = digitMismatchCount === 0;
  if (!weekdayCheckOk) {
    warnings.push(
      `요일 정렬 불일치 ${digitMismatchCount}개월 감지: 선택한 기수/입대월이 이미지와 다를 수 있습니다.`,
    );
  }
  const hasAlignmentWarning = !monthCountMatch || !weekdayCheckOk;

  return {
    entries,
    countsByCategory,
    calibratedPalette: calibrated,
    palette,
    detectedMonths: allBoxes.length,
    expectedMonthCount,
    monthCountMatch,
    missingMonthSlots,
    hasDigitEvidence,
    uncertainDays,
    autoLinkedPerformanceCount,
    weekdayCheckOk,
    hasAlignmentWarning,
    warnings,
  };
}

export async function parsePredyImageFile(
  file: File,
  options: PredyParseOptions,
): Promise<PredyParseResult> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('이미지를 불러올 수 없습니다. PNG/JPG 파일인지 확인해 주세요.'));
      el.src = bitmapUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('브라우저 Canvas를 초기화할 수 없습니다.');
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    return parsePredyImageData(
      { width: imageData.width, height: imageData.height, data: imageData.data },
      options,
    );
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
