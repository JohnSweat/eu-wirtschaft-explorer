import { z } from 'zod';

export const PERIOD_REGEX = /^\d{4}(-(0[1-9]|1[0-2])|-Q[1-4])?$/;

export const PeriodSchema = z
  .string()
  .regex(PERIOD_REGEX, 'Expected period in YYYY, YYYY-MM, or YYYY-Q1..Q4 format');

export function isValidPeriod(raw: string): boolean {
  return PERIOD_REGEX.test(raw.trim());
}

/**
 * Converts YYYY, YYYY-MM, or YYYY-Q[1-4] into inclusive numeric month indices (year * 12 + month)
 * so cross-granularity period comparisons (e.g. '2025-Q1' vs '2025-01') work reliably.
 */
export function periodToMonthBounds(period: string): { start: number; end: number } | null {
  const trimmed = period.trim();
  const ym = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(trimmed);
  if (ym) {
    const idx = Number(ym[1]) * 12 + Number(ym[2]);
    return { start: idx, end: idx };
  }
  const yq = /^(\d{4})-Q([1-4])$/.exec(trimmed);
  if (yq) {
    const q = Number(yq[2]);
    const y = Number(yq[1]);
    return { start: y * 12 + (q - 1) * 3 + 1, end: y * 12 + q * 3 };
  }
  const yy = /^(\d{4})$/.exec(trimmed);
  if (yy) {
    const y = Number(yy[1]);
    return { start: y * 12 + 1, end: y * 12 + 12 };
  }
  return null;
}

export function comparePeriods(a: string, b: string): number {
  const ba = periodToMonthBounds(a);
  const bb = periodToMonthBounds(b);
  if (ba && bb) {
    if (ba.start !== bb.start) return ba.start - bb.start;
    return ba.end - bb.end;
  }
  return a.localeCompare(b);
}

/**
 * Normalizes YYYY, YYYY-Q[1-4], or YYYY-MM strings into a safe YYYY-MM month key.
 */
export function normalizeToMonthlyPeriod(raw: string, fallback = '2015-01'): string {
  const trimmed = raw.trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) return trimmed;
  if (/^\d{4}$/.test(trimmed)) return `${trimmed}-01`;
  const qMatch = /^(\d{4})-Q([1-4])$/i.exec(trimmed);
  if (qMatch) {
    const startMonth = String((Number(qMatch[2]) - 1) * 3 + 1).padStart(2, '0');
    return `${qMatch[1]}-${startMonth}`;
  }
  const yMatch = /^(\d{4})/.exec(trimmed);
  if (yMatch) return `${yMatch[1]}-01`;
  return fallback;
}

/**
 * Normalizes YYYY, YYYY-MM, or YYYY-Q[1-4] strings into a safe YYYY-Q# quarter key.
 */
export function normalizeToQuarterlyPeriod(raw?: string, fallback = '2015-Q1'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^\d{4}-Q[1-4]$/i.test(trimmed)) return trimmed.toUpperCase();
  const mMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(trimmed);
  if (mMatch) {
    const q = Math.ceil(Number(mMatch[2]) / 3);
    return `${mMatch[1]}-Q${q}`;
  }
  const yMatch = /^(\d{4})/.exec(trimmed);
  return yMatch ? `${yMatch[1]}-Q1` : fallback;
}

/**
 * Extracts a safe start year (YYYY >= 1995) from any period string.
 */
export function normalizeToStartYear(raw?: string, fallback = 2015): number {
  if (!raw) return fallback;
  const yMatch = /^(\d{4})/.exec(raw.trim());
  const yr = yMatch ? Number(yMatch[1]) : fallback;
  return Number.isFinite(yr) && yr >= 1995 ? yr : fallback;
}

/**
 * Aligns quarterly periods (2024-Q1) to monthly timeline positions (2024-03) when plotted on a monthly axis.
 */
export function alignPeriodKey(period: string, timelineHasMonths: boolean): string {
  if (!timelineHasMonths) return period;
  const qMatch = /^(\d{4})-Q([1-4])$/.exec(period);
  if (qMatch) {
    const month = String(Number(qMatch[2]) * 3).padStart(2, '0');
    return `${qMatch[1]}-${month}`;
  }
  return period;
}
