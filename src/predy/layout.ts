import { PREDY_CATEGORIES } from './palette';

export interface MonthBoxLayout {
  index: number;
  row: number;
  col: number;
  x: number;
  titleY: number;
  tableTop: number;
  width: number;
  cellWidth: number;
  weekdayHeaderHeight: number;
  bodyRowHeight: number;
  tableHeight: number;
}

export interface LegendPillLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PredyExportLayout {
  width: number;
  height: number;
  headerHeight: number;
  cols: number;
  rows: number;
  months: MonthBoxLayout[];
  legendTitleY: number;
  legendPills: LegendPillLayout[];
}

export function computePredyExportLayout(monthCount: number): PredyExportLayout {
  const cols = 6;
  const rows = Math.max(1, Math.ceil(monthCount / cols));
  const width = 2000;
  const marginX = 64;
  const gapX = 40;
  const boxWidth = 279; // 6*279 + 5*40 + 2*63 = 2000
  const cellWidth = boxWidth / 7;
  const weekdayHeaderHeight = 27;
  const bodyRowHeight = 24;
  const tableHeight = weekdayHeaderHeight + 12 * bodyRowHeight; // 315
  const titleOffset = 34;
  const rowStride = 388;
  const headerHeight = 198;

  const months: MonthBoxLayout[] = [];
  for (let i = 0; i < monthCount; i += 1) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const x = marginX + col * (boxWidth + gapX);
    const titleY = headerHeight + row * rowStride;
    const tableTop = titleY + titleOffset;
    months.push({
      index: i,
      row,
      col,
      x,
      titleY,
      tableTop,
      width: boxWidth,
      cellWidth,
      weekdayHeaderHeight,
      bodyRowHeight,
      tableHeight,
    });
  }

  const lastRowBottom = headerHeight + (rows - 1) * rowStride + titleOffset + tableHeight;
  const legendTitleY = lastRowBottom + 86;
  const legendY = legendTitleY + 28;
  const legendHeight = 40;
  const count = PREDY_CATEGORIES.length;
  const pillGap = 22;
  const availW = width - 74;
  const pillW = Math.floor((availW - pillGap * (count - 1)) / count);
  const legendPills: LegendPillLayout[] = [];
  for (let i = 0; i < count; i += 1) {
    legendPills.push({
      x: 37 + i * (pillW + pillGap),
      y: legendY,
      width: pillW,
      height: legendHeight,
    });
  }

  const height = legendY + legendHeight + 36;
  return {
    width,
    height,
    headerHeight,
    cols,
    rows,
    months,
    legendTitleY,
    legendPills,
  };
}
