import { describe, expect, it } from 'vitest';
import { PREDY_CATEGORIES, PREDY_DEFAULT_PALETTE, classifyColor } from './palette';
import { computePredyExportLayout } from './layout';
import { parsePredyImageData } from './parse';
import { getDayOfWeek, daysInMonth, addMonthsToYearMonth } from '../domain/date';
import type { ISODate, LeaveCategory } from '../domain/types';

function makeBlankImage(w: number, h: number) {
  const data = new Uint8ClampedArray(w * h * 4);
  data.fill(255);
  return { width: w, height: h, data };
}

function fillRect(
  img: { width: number; height: number; data: Uint8ClampedArray },
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: readonly [number, number, number],
) {
  const sx = Math.max(0, Math.floor(x0));
  const ex = Math.min(img.width, Math.ceil(x1));
  const sy = Math.max(0, Math.floor(y0));
  const ey = Math.min(img.height, Math.ceil(y1));
  for (let y = sy; y < ey; y += 1) {
    for (let x = sx; x < ex; x += 1) {
      const idx = (y * img.width + x) * 4;
      img.data[idx] = rgb[0];
      img.data[idx + 1] = rgb[1];
      img.data[idx + 2] = rgb[2];
      img.data[idx + 3] = 255;
    }
  }
}

function drawSyntheticPredy(
  startYM: string,
  monthCount: number,
  entries: Record<ISODate, LeaveCategory>,
) {
  const layout = computePredyExportLayout(monthCount);
  const img = makeBlankImage(layout.width, layout.height);
  const lineGray: [number, number, number] = [180, 180, 180];

  for (let mIdx = 0; mIdx < monthCount; mIdx += 1) {
    const box = layout.months[mIdx];
    const ym = addMonthsToYearMonth(startYM, mIdx);
    const [yStr, mStr] = ym.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const dim = daysInMonth(year, month);
    const firstDow = getDayOfWeek(`${ym}-01`);

    // Horizontal lines (header + 6 week pairs = 14 lines)
    const rowH = box.bodyRowHeight;
    const ys: number[] = [box.tableTop, box.tableTop + box.weekdayHeaderHeight];
    for (let w = 0; w < 6; w += 1) {
      ys.push(box.tableTop + box.weekdayHeaderHeight + w * 2 * rowH + rowH);
      ys.push(box.tableTop + box.weekdayHeaderHeight + (w + 1) * 2 * rowH);
    }
    for (const y of ys) {
      fillRect(img, box.x, y, box.x + box.width + 1, y + 1, lineGray);
    }
    // Vertical lines (8 lines)
    const tableBottom = ys[ys.length - 1];
    for (let c = 0; c <= 7; c += 1) {
      const x = box.x + c * box.cellWidth;
      fillRect(img, x, box.tableTop, x + 1, tableBottom + 1, lineGray);
    }

    // Draw day-number ink in week 0..5 odd rows and leave entries on badge rows
    for (let day = 1; day <= dim; day += 1) {
      const iso = `${ym}-${String(day).padStart(2, '0')}`;
      const offset = firstDow + day - 1;
      const week = Math.floor(offset / 7);
      const col = offset % 7;
      const cx0 = box.x + col * box.cellWidth + 2;
      const cx1 = box.x + (col + 1) * box.cellWidth - 1;
      const ny0 = box.tableTop + box.weekdayHeaderHeight + week * 2 * rowH + 6;
      const ny1 = ny0 + 10;
      fillRect(img, cx0 + 12, ny0, cx0 + 22, ny1, [30, 30, 30]);

      const cat = entries[iso];
      if (!cat) continue;
      const by0 = box.tableTop + box.weekdayHeaderHeight + week * 2 * rowH + rowH + 2;
      const by1 = box.tableTop + box.weekdayHeaderHeight + (week + 1) * 2 * rowH - 1;
      fillRect(img, cx0, by0, cx1, by1, PREDY_DEFAULT_PALETTE[cat]);
      // Simulate black text label in middle
      fillRect(img, cx0 + 8, (by0 + by1) / 2 - 2, cx1 - 8, (by0 + by1) / 2 + 2, [20, 20, 20]);
    }
  }

  // Draw bottom 11 legend pills
  for (let i = 0; i < layout.legendPills.length; i += 1) {
    const pill = layout.legendPills[i];
    const cat = PREDY_CATEGORIES[i];
    fillRect(img, pill.x, pill.y, pill.x + pill.width, pill.y + pill.height, PREDY_DEFAULT_PALETTE[cat]);
    fillRect(img, pill.x + 12, pill.y + 12, pill.x + pill.width - 12, pill.y + pill.height - 12, [15, 15, 15]);
  }

  return img;
}

describe('predy palette, layout, and offline parser', () => {
  it('classifies all 11 Predy categories accurately and ignores pure white', () => {
    for (const cat of PREDY_CATEGORIES) {
      const rgb = PREDY_DEFAULT_PALETTE[cat];
      const match = classifyColor(rgb, PREDY_DEFAULT_PALETTE);
      expect(match?.category).toBe(cat);
      expect(match?.confidence).toBeGreaterThan(0.95);
    }
    expect(classifyColor([255, 255, 255], PREDY_DEFAULT_PALETTE)).toBeNull();
  });

  it('round-trips all 11 leave categories from a synthetic Predy schedule image', () => {
    const entries: Record<ISODate, LeaveCategory> = {
      '2026-07-10': 'annual_pfc',
      '2026-08-08': 'performance',
      '2026-08-09': 'performance',
      '2026-08-10': 'performance',
      '2026-09-15': 'reward',
      '2026-09-16': 'consolation',
      '2026-10-05': 'job',
      '2026-11-12': 'petition',
      '2026-12-03': 'official',
      '2026-12-20': 'off',
      '2026-12-24': 'outing',
      '2027-02-14': 'annual_cpl',
      '2027-08-10': 'annual_sgt',
    };

    const img = drawSyntheticPredy('2026-04', 22, entries);
    const parsed = parsePredyImageData(img, {
      startYearMonth: '2026-04',
      graduationDate: '2026-05-22',
      dischargeDate: '2028-01-19',
    });

    expect(parsed.calibratedPalette).toBe(true);
    expect(parsed.detectedMonths).toBe(22);
    expect(parsed.monthCountMatch).toBe(true);
    expect(parsed.hasDigitEvidence).toBe(true);
    expect(parsed.weekdayCheckOk).toBe(true);
    expect(parsed.hasAlignmentWarning).toBe(false);
    expect(parsed.uncertainDays).toHaveLength(0);

    for (const [date, cat] of Object.entries(entries)) {
      expect(parsed.entries[date]?.category).toBe(cat);
    }
    expect(Object.keys(parsed.entries)).toHaveLength(Object.keys(entries).length);

    // Performance 3-day block auto-linked to perf:1
    expect(parsed.entries['2026-08-08'].grantId).toBe('perf:1');
    expect(parsed.entries['2026-08-09'].grantId).toBe('perf:1');
    expect(parsed.entries['2026-08-10'].grantId).toBe('perf:1');
    // Reward / consolation left unlinked for user matching wizard
    expect(parsed.entries['2026-09-15'].grantId).toBeUndefined();
    expect(parsed.entries['2026-09-16'].grantId).toBeUndefined();
  });

  it('ignores dark-text-only marker cells (e.g. 입대/전역 anti-aliased fringe) instead of classifying as off', () => {
    const img = drawSyntheticPredy('2026-04', 22, { '2026-12-20': 'off' });
    const layout = computePredyExportLayout(22);
    // Draw a sparse light-gray fringe mimicking JPEG-compressed '전역' text on 2028-01-19 (last month, index 21)
    const box = layout.months[21];
    const firstDow = getDayOfWeek('2028-01-01');
    const offset = firstDow + 19 - 1;
    const week = Math.floor(offset / 7);
    const col = offset % 7;
    const cx0 = box.x + col * box.cellWidth;
    const by0 = box.tableTop + box.weekdayHeaderHeight + week * 2 * box.bodyRowHeight + box.bodyRowHeight;
    // Sparse gray pixels covering ~32% of the cell (< 50% fill threshold)
    fillRect(img, cx0 + 10, by0 + 6, cx0 + 26, by0 + 18, [212, 212, 171]);
    fillRect(img, cx0 + 14, by0 + 9, cx0 + 22, by0 + 15, [25, 25, 25]);

    const parsed = parsePredyImageData(img, {
      startYearMonth: '2026-04',
      graduationDate: '2026-05-22',
      dischargeDate: '2028-01-19',
    });

    expect(parsed.entries['2026-12-20']?.category).toBe('off');
    expect(parsed.entries['2028-01-19']).toBeUndefined();
  });

  it('flags weekday mismatch and alignment warning when given wrong startYearMonth', () => {
    const img = drawSyntheticPredy('2026-04', 22, {});
    const parsed = parsePredyImageData(img, {
      startYearMonth: '2026-05',
      graduationDate: '2026-06-19',
      dischargeDate: '2028-02-20',
    });
    expect(parsed.hasDigitEvidence).toBe(true);
    expect(parsed.weekdayCheckOk).toBe(false);
    expect(parsed.hasAlignmentWarning).toBe(true);
  });
});
