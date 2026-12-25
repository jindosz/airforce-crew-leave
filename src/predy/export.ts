import {
  daysInMonth,
  getDayOfWeek,
  listMonthsBetween,
  toYearMonth,
} from '../domain/date';
import { isKoreanHoliday } from '../domain/holidays';
import { getRankInfo } from '../domain/service';
import type { LeaveCategory, PlannerState, ValidationResult } from '../domain/types';
import { computePredyExportLayout } from './layout';
import { CATEGORY_META, PREDY_CATEGORIES } from './palette';

const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
const FONT_FAMILY = "'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', system-ui, -apple-system, sans-serif";

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function renderPredyCanvas(
  state: PlannerState,
  validation: ValidationResult,
  referenceDate: string,
): HTMLCanvasElement {
  const { profile } = state;
  const { schedule } = validation;
  const months = listMonthsBetween(
    toYearMonth(schedule.enlistmentDate),
    toYearMonth(schedule.dischargeDate),
  );
  const layout = computePredyExportLayout(months.length);

  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 컨텍스트를 생성할 수 없습니다.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, layout.width, layout.height);

  // Header
  const rankInfo = getRankInfo(referenceDate, schedule);
  const cohortLabel = profile.cohort ? `${profile.cohort}기` : '직접 입력';
  const nameLabel = profile.name.trim() || '공군 병사';

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 34px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('공군 크루제 휴가 계획표', 37, 28);

  ctx.font = `700 22px ${FONT_FAMILY}`;
  ctx.fillStyle = '#1E293B';
  ctx.fillText(`${nameLabel} (${cohortLabel}) - ${rankInfo.displayLabel}`, 37, 78);
  ctx.font = `500 20px ${FONT_FAMILY}`;
  ctx.fillStyle = '#334155';
  ctx.fillText(`입대일: ${schedule.enlistmentDate}   수료일: ${schedule.graduationDate}`, 37, 108);
  ctx.fillText(`전역일: ${schedule.dischargeDate}   크루 시작: ${profile.crewStartMonth ?? '미설정'}`, 37, 136);

  // Warning summary stamp on top-right
  if (validation.counts.error > 0) {
    drawRoundedRect(ctx, layout.width - 310, 34, 270, 50, 12);
    ctx.fillStyle = '#FEE2E2';
    ctx.fill();
    ctx.fillStyle = '#B91C1C';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`짤림/위반 경고 ${validation.counts.error}건`, layout.width - 175, 59);
  }

  // Month tables
  const counts: Record<LeaveCategory, number> = {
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
  let visitOutingCount = 0;
  for (const entry of Object.values(state.dayEntries)) {
    if (entry.category === 'outing' && entry.grantId?.startsWith('visit:')) {
      visitOutingCount += 1;
    } else {
      counts[entry.category] += 1;
    }
  }

  const totalPerfDays = validation.grants
    .filter((g) => g.kind === 'performance' && !g.unusableShortWindow)
    .reduce((acc, g) => acc + g.totalDays, 0);

  months.forEach((ym, idx) => {
    const box = layout.months[idx];
    const [yStr, mStr] = ym.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const dim = daysInMonth(year, month);
    const firstDow = getDayOfWeek(`${ym}-01`);

    // Month title
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${year}년 ${month}월`, box.x + box.width / 2, box.tableTop - 8);

    // Horizontal lines (14 lines: header + 6 week pairs)
    const rowH = box.bodyRowHeight;
    const ys: number[] = [box.tableTop, box.tableTop + box.weekdayHeaderHeight];
    for (let w = 0; w < 6; w += 1) {
      ys.push(box.tableTop + box.weekdayHeaderHeight + w * 2 * rowH + rowH);
      ys.push(box.tableTop + box.weekdayHeaderHeight + (w + 1) * 2 * rowH);
    }

    ctx.strokeStyle = '#B4B4B4';
    ctx.lineWidth = 1;
    for (const y of ys) {
      ctx.beginPath();
      ctx.moveTo(box.x, y + 0.5);
      ctx.lineTo(box.x + box.width, y + 0.5);
      ctx.stroke();
    }
    const tableBot = ys[ys.length - 1];
    for (let c = 0; c <= 7; c += 1) {
      const x = box.x + c * box.cellWidth;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, box.tableTop);
      ctx.lineTo(Math.round(x) + 0.5, tableBot);
      ctx.stroke();
    }

    // Weekday header labels
    ctx.font = `700 14px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let c = 0; c < 7; c += 1) {
      ctx.fillStyle = c === 0 ? '#DC2626' : c === 6 ? '#D97706' : '#0F172A';
      ctx.fillText(
        WEEKDAY_LABELS[c],
        box.x + (c + 0.5) * box.cellWidth,
        box.tableTop + box.weekdayHeaderHeight / 2,
      );
    }

    // Days
    for (let day = 1; day <= dim; day += 1) {
      const iso = `${ym}-${String(day).padStart(2, '0')}`;
      const offset = firstDow + day - 1;
      const week = Math.floor(offset / 7);
      const col = offset % 7;
      const cx0 = box.x + col * box.cellWidth;
      const ny0 = ys[1 + week * 2];
      const by0 = ys[2 + week * 2];
      const by1 = ys[3 + week * 2];

      // Day number (Korean public holidays in red)
      ctx.fillStyle =
        col === 0 || isKoreanHoliday(iso) ? '#DC2626' : col === 6 ? '#D97706' : '#0F172A';
      ctx.font = `600 14px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(day), cx0 + box.cellWidth / 2, ny0 + rowH / 2);

      const entry = state.dayEntries[iso];
      if (entry) {
        const meta = CATEGORY_META[entry.category];
        const cellLabel =
          entry.category === 'outing' && entry.grantId?.startsWith('visit:')
            ? '면회'
            : meta.shortLabel;
        ctx.fillStyle = meta.hex;
        ctx.fillRect(cx0 + 1, by0 + 1, box.cellWidth - 2, by1 - by0 - 2);
        ctx.fillStyle = meta.textHex;
        ctx.font = `700 11px ${FONT_FAMILY}`;
        ctx.fillText(cellLabel, cx0 + box.cellWidth / 2, (by0 + by1) / 2);
      } else if (iso === schedule.enlistmentDate) {
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 12px ${FONT_FAMILY}`;
        ctx.fillText('입대', cx0 + box.cellWidth / 2, (by0 + by1) / 2);
      } else if (iso === schedule.graduationDate) {
        ctx.fillStyle = '#2563EB';
        ctx.font = `700 12px ${FONT_FAMILY}`;
        ctx.fillText('수료', cx0 + box.cellWidth / 2, (by0 + by1) / 2);
      } else if (iso === schedule.dischargeDate) {
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 12px ${FONT_FAMILY}`;
        ctx.fillText('전역', cx0 + box.cellWidth / 2, (by0 + by1) / 2);
      }
    }
  });

  // Footer legend & usage stats (Predy exact 11-pill order)
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('휴가 사용 현황', 37, layout.legendTitleY);

  const legendText: Record<LeaveCategory, string> = {
    annual_pfc: `일병연가 ${counts.annual_pfc}/${profile.annualQuotas.pfc}일`,
    annual_cpl: `상병연가 ${counts.annual_cpl}/${profile.annualQuotas.cpl}일`,
    annual_sgt: `병장연가 ${counts.annual_sgt}/${profile.annualQuotas.sgt}일`,
    performance: `성과제 ${counts.performance}/${totalPerfDays}일`,
    reward: `포상 ${counts.reward}일`,
    job: `구직 ${counts.job}/${profile.annualQuotas.job}일`,
    petition: `청원 ${counts.petition}일`,
    consolation: `위로 ${counts.consolation}일`,
    official: `공가 ${counts.official}일`,
    off: `OFF ${counts.off}일`,
    outing:
      visitOutingCount > 0
        ? `외출 ${counts.outing}(면회${visitOutingCount})`
        : `외출 ${counts.outing}일`,
  };

  PREDY_CATEGORIES.forEach((cat, idx) => {
    const pill = layout.legendPills[idx];
    const meta = CATEGORY_META[cat];
    drawRoundedRect(ctx, pill.x, pill.y, pill.width, pill.height, 8);
    ctx.fillStyle = meta.hex;
    ctx.fill();
    ctx.fillStyle = meta.textHex;
    ctx.font = `700 14px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(legendText[cat], pill.x + pill.width / 2, pill.y + pill.height / 2);
  });

  return canvas;
}

export async function exportSchedulePng(
  state: PlannerState,
  validation: ValidationResult,
  referenceDate: string,
): Promise<{ mode: 'shared' | 'canceled' | 'downloaded' | 'fallback'; dataUrl: string }> {
  const canvas = renderPredyCanvas(state, validation, referenceDate);
  const dataUrl = canvas.toDataURL('image/png');
  const safeName = state.profile.name.trim() || `${state.profile.cohort ?? 'custom'}기`;
  const filename = `airforce-crew-leave-${safeName}.png`;

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], filename, { type: 'image/png' });
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: '공군 크루제 휴가 계획표' });
        return { mode: 'shared', dataUrl };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { mode: 'canceled', dataUrl };
        }
        // Unsupported/failed share; fall through to download/preview
      }
    }
  }

  try {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return { mode: 'downloaded', dataUrl };
  } catch {
    return { mode: 'fallback', dataUrl };
  }
}
