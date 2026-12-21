import { StarcastError } from './errors.js';
import type { Period } from './types.js';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function resolveAutoPeriods(now: Date): Period[] {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const periods: Period[] = ['week'];
  if (day >= 1 && day <= 10) {
    periods.push('month');
  }
  if ((month === 12 && day >= 15) || (month === 1 && day <= 10)) {
    periods.push('year');
  }
  return periods;
}

const EXCLUDE_COMMON = ['每日', '今日', '生肖', '感情', '爱情运势', '塔罗测试', '新月许愿', '满月'];

function isExcludedTitle(title: string, period: Period): boolean {
  for (const kw of EXCLUDE_COMMON) {
    if (title.includes(kw)) return true;
  }
  if (period === 'month') {
    if (title.includes('本周') || title.includes('一周') || title.includes('周运')) return true;
  }
  if (period === 'year') {
    // Allow 全年, exclude 月 unless title is clearly annual (e.g. 2027年...全年/运势 without 12月)
    if (/\d{1,2}月/.test(title) && !title.includes('全年')) return true;
    if (title.includes('本周') || title.includes('一周') || title.includes('周运')) return true;
  }
  return false;
}

export interface ParsedWeekRange {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
  dateRange: string; // M.D-M.D
  periodKey: string; // week:YYYY-MM-DD_MM-DD
}

export function parseWeekRangeFromTitle(
  title: string,
  referenceDate: Date,
): ParsedWeekRange | null {
  // Match patterns like 12.21-12.27, 12.21~12.27, 12.28-1.3, 12月21日-12月27日, 12月28日-1月3日
  const m =
    title.match(/(\d{1,2})月(\d{1,2})日?\s*[-~～—–至]\s*(\d{1,2})月(\d{1,2})日?/) ??
    title.match(/(\d{1,2})\.(\d{1,2})\s*[-~～—–至]\s*(\d{1,2})\.(\d{1,2})/) ??
    title.match(/(\d{1,2})\/(\d{1,2})\s*[-~～—–至]\s*(\d{1,2})\/(\d{1,2})/);

  if (!m) return null;

  const sm = Number(m[1]);
  const sd = Number(m[2]);
  const em = Number(m[3]);
  const ed = Number(m[4]);

  if (sm < 1 || sm > 12 || em < 1 || em > 12 || sd < 1 || sd > 31 || ed < 1 || ed > 31) {
    return null;
  }

  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;

  let startYear = refYear;
  let endYear = refYear;

  if (sm > em) {
    // Cross-year range like 12.28-1.3
    if (refMonth <= 2) {
      startYear = refYear - 1;
      endYear = refYear;
    } else {
      startYear = refYear;
      endYear = refYear + 1;
    }
  } else {
    // Handle boundary where referenceDate is early Jan inspecting late Dec, or vice versa
    if (refMonth === 1 && sm === 12) {
      startYear = refYear - 1;
      endYear = refYear - 1;
    } else if (refMonth === 12 && sm === 1) {
      startYear = refYear + 1;
      endYear = refYear + 1;
    }
  }

  const start = `${startYear}-${pad2(sm)}-${pad2(sd)}`;
  const end = `${endYear}-${pad2(em)}-${pad2(ed)}`;

  // Sanity check span (weekly range should be 4..10 days)
  const startMs = Date.UTC(startYear, sm - 1, sd);
  const endMs = Date.UTC(endYear, em - 1, ed);
  const spanDays = (endMs - startMs) / 86_400_000;
  if (spanDays < 4 || spanDays > 10) {
    return null;
  }

  const dateRange = `${sm}.${sd}-${em}.${ed}`;
  const periodKey = `week:${start}_${pad2(em)}-${pad2(ed)}`;
  return { start, end, dateRange, periodKey };
}

export function getTargetMonth(
  now: Date,
  next?: boolean,
): { year: number; month: number; periodKey: string } {
  let year = now.getFullYear();
  let month = now.getMonth() + 1;
  if (next) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return { year, month, periodKey: `month:${year}-${pad2(month)}` };
}

export function getTargetYear(now: Date, explicitYear?: number): { year: number; periodKey: string } {
  const year = explicitYear ?? (now.getMonth() + 1 >= 11 ? now.getFullYear() + 1 : now.getFullYear());
  return { year, periodKey: `year:${year}` };
}

export function matchesPeriodTitle(
  title: string,
  period: Period,
  now: Date,
  opts?: { next?: boolean; year?: number },
): { matched: boolean; periodKey?: string; dateRange?: string } {
  const cleanTitle = title.replace(/\s+/g, ' ').trim();
  if (!cleanTitle || isExcludedTitle(cleanTitle, period)) {
    return { matched: false };
  }

  if (period === 'week') {
    const range = parseWeekRangeFromTitle(cleanTitle, now);
    if (!range) return { matched: false };
    const today = formatLocalDate(now);
    const hasWeekCue =
      cleanTitle.includes('周') ||
      cleanTitle.includes('本周') ||
      cleanTitle.includes('一周') ||
      cleanTitle.includes('运势');
    if (!hasWeekCue) return { matched: false };
    if (today >= range.start && today <= range.end) {
      return {
        matched: true,
        periodKey: range.periodKey,
        dateRange: range.dateRange,
      };
    }
    return { matched: false };
  }

  if (period === 'month') {
    const target = getTargetMonth(now, opts?.next);
    const re = new RegExp(`${target.year}年0?${target.month}月`);
    if (!re.test(cleanTitle)) return { matched: false };
    if (!cleanTitle.includes('运势') && !cleanTitle.includes('月运')) {
      return { matched: false };
    }
    return {
      matched: true,
      periodKey: target.periodKey,
      dateRange: `${target.year}年${target.month}月`,
    };
  }

  if (period === 'year') {
    const target = getTargetYear(now, opts?.year);
    const hasYear = cleanTitle.includes(`${target.year}年`) || cleanTitle.includes(`${target.year}红羊年`);
    if (!hasYear) return { matched: false };
    const hasForecastWord =
      cleanTitle.includes('运势') || cleanTitle.includes('年运') || cleanTitle.includes('指南');
    if (!hasForecastWord) return { matched: false };
    return {
      matched: true,
      periodKey: target.periodKey,
      dateRange: `${target.year}年`,
    };
  }

  throw new StarcastError('INVALID_SIGN', `Unsupported period: ${String(period)}`);
}

export function titleMatchesBlogger(title: string, aliases: string[]): boolean {
  const lower = title.toLowerCase();
  return aliases.some((a) => lower.includes(a.toLowerCase()));
}
