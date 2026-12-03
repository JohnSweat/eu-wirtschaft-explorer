import {
  comparePeriods,
  isValidPeriod,
  normalizeToMonthlyPeriod,
  type DataPoint,
  type IndicatorDataset,
  type RegionalDataset,
} from '@eu-wirtschaft/core';

export interface FetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
  method?: 'GET' | 'POST';
  body?: string;
  redirect?: 'follow' | 'error' | 'manual';
}

class HttpStatusError extends Error {
  readonly status: number;
  readonly retryAfterMs?: number;

  constructor(status: number, statusText: string, safeUrl: string, retryAfterMs?: number) {
    super(`HTTP ${status} ${statusText} for ${safeUrl}`);
    this.name = 'HttpStatusError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

function sanitizeUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return rawUrl.slice(0, 120);
  }
}

function parseRetryAfterMs(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const trimmed = headerVal.trim();
  const secs = Number(trimmed);
  if (Number.isFinite(secs) && secs >= 0) {
    return Math.min(Math.round(secs * 1000), 10_000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) return Math.min(delta, 10_000);
  }
  return undefined;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export async function fetchTextWithRetry(
  url: string,
  options?: FetchOptions
): Promise<string> {
  const timeoutMs = options?.timeoutMs ?? 25_000;
  const retries = options?.retries ?? 2;
  const safeUrl = sanitizeUrlForLog(url);
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: options?.method ?? 'GET',
        body: options?.body,
        redirect: options?.redirect ?? 'follow',
        headers: {
          'User-Agent': 'eu-wirtschaft-explorer/0.2 (GitHub Pages Open Data Pipeline)',
          ...options?.headers,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
        const err = new HttpStatusError(res.status, res.statusText, safeUrl, retryAfterMs);
        // Never retry permanent 4xx errors (400, 401, 403, 404, etc.)
        if (!isRetryableStatus(res.status)) {
          throw err;
        }
        throw err;
      }
      return await res.text();
    } catch (err) {
      lastError = err;
      if (err instanceof HttpStatusError && !isRetryableStatus(err.status)) {
        throw err;
      }
      if (attempt < retries) {
        const baseBackoff = 600 * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 250);
        const waitMs =
          err instanceof HttpStatusError && err.retryAfterMs !== undefined
            ? Math.max(err.retryAfterMs, 250)
            : Math.min(baseBackoff + jitter, 10_000);
        await new Promise((r) => setTimeout(r, waitMs));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

export async function fetchJsonWithRetry<T>(
  url: string,
  options?: FetchOptions
): Promise<T> {
  const text = await fetchTextWithRetry(url, {
    ...options,
    headers: { Accept: 'application/json', ...options?.headers },
  });
  return JSON.parse(text) as T;
}

const MISSING_OBS_TOKENS = new Set(['', '.', '-', 'nan', ':', '...', 'c', 'x', 'n/a', 'null']);

/**
 * Strictly parses a statistical observation string into a finite number or `null`.
 * Prevents JavaScript's `Number('') === 0` trap (DATA-01) and skips SDMX missing/unavailable flags.
 */
export function parseObsValue(
  raw: string | undefined,
  obsStatus?: string,
  allowGermanComma = false
): number | null {
  if (obsStatus) {
    const flag = obsStatus.trim().toUpperCase();
    if (flag === 'M' || flag === 'L' || flag === 'O' || flag === 'Q') {
      return null;
    }
  }
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (MISSING_OBS_TOKENS.has(trimmed.toLowerCase())) return null;
  const normalized = allowGermanComma ? trimmed.replace(',', '.') : trimmed;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

/**
 * Sanitizes upstream labels so they never contain HTML angle brackets (SEC-02).
 */
export function sanitizeLabel(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 140) : fallback;
}

/**
 * RFC-4180 compliant CSV parser handling quoted commas and CRLF/LF newlines.
 */
export function parseCsvRows(csvText: string, delimiter = ','): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function parseSdmxCsv(csvText: string): Array<Record<string, string>> {
  const rows = parseCsvRows(csvText, ',');
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const records: Array<Record<string, string>> = [];

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    if (cols.length < 2) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (cols[c] ?? '').trim();
    }
    records.push(obj);
  }
  return records;
}

/**
 * Parses monthly Deutsche Bundesbank SDMX CSV exports (semicolon-delimited, German decimal comma).
 */
export function parseBundesbankCsv(csvText: string): {
  updatedAt?: string;
  points: DataPoint[];
} {
  const rows = parseCsvRows(csvText, ';');
  const points: DataPoint[] = [];
  let updatedAt: string | undefined;

  for (const cols of rows) {
    const first = (cols[0] ?? '').trim();
    if (first.toLowerCase().startsWith('stand vom')) {
      updatedAt = (cols[1] ?? '').trim();
      continue;
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(first)) continue;
    const num = parseObsValue(cols[1], undefined, true);
    if (num !== null) {
      points.push({ period: first, value: Number(num.toFixed(3)) });
    }
  }

  points.sort((a, b) => comparePeriods(a.period, b.period));
  return { updatedAt, points };
}

/**
 * Parses daily Deutsche Bundesbank CSV exports (YYYY-MM-DD) and aggregates trading days
 * into true monthly averages (aligning with ECB IRS conventions; CALC-09 / DATA-04).
 * Marks the currently ongoing calendar month as provisional (`status: 'p'`).
 */
export function parseBundesbankDailyToMonthlyAvg(
  csvText: string,
  now = new Date()
): {
  updatedAt?: string;
  points: DataPoint[];
} {
  const rows = parseCsvRows(csvText, ';');
  const buckets = new Map<string, number[]>();
  let updatedAt: string | undefined;

  for (const cols of rows) {
    const first = (cols[0] ?? '').trim();
    if (first.toLowerCase().startsWith('stand vom')) {
      updatedAt = (cols[1] ?? '').trim();
      continue;
    }
    const dayMatch = /^(\d{4}-(0[1-9]|1[0-2]))-\d{2}$/.exec(first);
    if (!dayMatch) continue;
    const num = parseObsValue(cols[1], undefined, true);
    if (num === null) continue;
    const month = dayMatch[1];
    const list = buckets.get(month) ?? [];
    list.push(num);
    buckets.set(month, list);
  }

  const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const points: DataPoint[] = [];

  for (const [period, vals] of buckets.entries()) {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    points.push({
      period,
      value: Number(avg.toFixed(3)),
      ...(period === currentMonth ? { status: 'p' } : {}),
    });
  }

  points.sort((a, b) => comparePeriods(a.period, b.period));
  return { updatedAt, points };
}

export interface JsonStatDataset {
  updated?: string;
  id: string[];
  size: number[];
  value: Record<string, number | null> | Array<number | null>;
  status?: Record<string, string>;
  dimension: Record<
    string,
    {
      label?: string;
      category: {
        index: Record<string, number> | string[];
        label?: Record<string, string>;
      };
    }
  >;
}

/**
 * Decodes Eurostat JSON-stat 2.0 payloads into normalized geo -> DataPoint[] series.
 * Asserts all non-(geo,time) dimensions have size === 1 (DATA-06) and preserves Eurostat
 * status flags such as `'e'` (Flash estimate) and `'p'` (provisional) (DATA-03).
 */
export function parseEurostatJsonStat(payload: JsonStatDataset): {
  updatedAt?: string;
  geoLabels: Record<string, string>;
  seriesByGeo: Record<string, DataPoint[]>;
} {
  const { id, size, dimension, value, status } = payload;
  const geoDimIdx = id.indexOf('geo');
  const timeDimIdx = id.indexOf('time');
  if (geoDimIdx === -1 || timeDimIdx === -1) {
    throw new Error(`Eurostat payload missing geo/time dimensions: ${id.join(', ')}`);
  }

  // DATA-06: Guard against silent slicing when an upstream filter was ignored or widened
  for (let i = 0; i < id.length; i++) {
    if (i === geoDimIdx || i === timeDimIdx) continue;
    if (size[i] !== 1) {
      throw new Error(
        `Eurostat payload dimension "${id[i]}" has unexpected size ${size[i]} (expected 1)`
      );
    }
  }

  const getIndexCodes = (dimName: string): string[] => {
    const idx = dimension[dimName].category.index;
    if (Array.isArray(idx)) return idx;
    const arr: string[] = [];
    for (const [code, pos] of Object.entries(idx)) {
      arr[pos] = code;
    }
    return arr;
  };

  const geoCodes = getIndexCodes('geo');
  const timeCodes = getIndexCodes('time');
  const geoLabels = dimension.geo.category.label ?? {};

  const strides = new Array<number>(size.length).fill(1);
  for (let i = size.length - 2; i >= 0; i--) {
    strides[i] = strides[i + 1] * size[i + 1];
  }

  const getValue = (flatIdx: number): number | null | undefined => {
    if (Array.isArray(value)) return value[flatIdx];
    return value[String(flatIdx)];
  };

  const getStatus = (flatIdx: number): string | undefined => {
    if (!status) return undefined;
    const raw = status[String(flatIdx)];
    if (!raw) return undefined;
    const cleaned = raw.trim().toLowerCase().slice(0, 16);
    return cleaned.length > 0 ? cleaned : undefined;
  };

  const normalizePeriod = (raw: string): string => {
    const m = /^(\d{4})M(\d{2})$/.exec(raw);
    if (m) return `${m[1]}-${m[2]}`;
    const q = /^(\d{4})Q([1-4])$/.exec(raw);
    if (q) return `${q[1]}-Q${q[2]}`;
    return raw;
  };

  const seriesByGeo: Record<string, DataPoint[]> = {};

  for (let g = 0; g < geoCodes.length; g++) {
    const pts: DataPoint[] = [];
    for (let ti = 0; ti < timeCodes.length; ti++) {
      const flatIdx = g * strides[geoDimIdx] + ti * strides[timeDimIdx];
      const v = getValue(flatIdx);
      if (typeof v === 'number' && Number.isFinite(v)) {
        const period = normalizePeriod(timeCodes[ti]);
        if (!isValidPeriod(period)) continue;
        const flag = getStatus(flatIdx);
        pts.push({
          period,
          value: Number(v.toFixed(3)),
          ...(flag ? { status: flag } : {}),
        });
      }
    }
    if (pts.length > 0) {
      pts.sort((a, b) => comparePeriods(a.period, b.period));
      seriesByGeo[geoCodes[g]] = pts;
    }
  }

  return {
    updatedAt: payload.updated,
    geoLabels,
    seriesByGeo,
  };
}

export { normalizeToMonthlyPeriod };

/**
 * Converts irregular date-of-change ECB policy rates (YYYY-MM-DD) onto a clean monthly YYYY-MM grid
 * by carrying forward the effective rate active at the end of each month.
 * Marks the currently ongoing calendar month as provisional (`status: 'p'`, CALC-13).
 */
export function stepFillDailyRatesToMonthly(
  changes: Array<{ date: string; value: number }>,
  startMonth = '2015-01',
  endMonth?: string,
  now = new Date()
): DataPoint[] {
  if (changes.length === 0) return [];
  const sorted = [...changes].sort((a, b) => a.date.localeCompare(b.date));

  const safeStart = normalizeToMonthlyPeriod(startMonth, '2015-01');
  const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const targetEnd = endMonth ? normalizeToMonthlyPeriod(endMonth, currentMonth) : currentMonth;

  const [startYear, startM] = safeStart.split('-').map(Number);
  const [endYear, endM] = targetEnd.split('-').map(Number);
  if (!Number.isInteger(startYear) || !Number.isInteger(startM) || startYear > endYear) {
    return [];
  }

  const out: DataPoint[] = [];
  let cursor = 0;
  let activeValue: number | null = null;

  for (let y = startYear; y <= endYear; y++) {
    const mFrom = y === startYear ? startM : 1;
    const mTo = y === endYear ? endM : 12;
    for (let m = mFrom; m <= mTo; m++) {
      const monthStr = `${y}-${String(m).padStart(2, '0')}`;
      const monthCutoff = `${monthStr}-31`;

      while (cursor < sorted.length && sorted[cursor].date <= monthCutoff) {
        activeValue = sorted[cursor].value;
        cursor++;
      }

      if (activeValue !== null) {
        out.push({
          period: monthStr,
          value: Number(activeValue.toFixed(3)),
          ...(monthStr === currentMonth ? { status: 'p' } : {}),
        });
      }
    }
  }

  return out;
}

/**
 * Plausibility gate preventing partial/corrupted upstream responses from overwriting a healthy snapshot
 * (SEC-01 / DATA-02).
 */
export function assertPlausibleTimeseriesSnapshot(
  next: IndicatorDataset,
  prev?: IndicatorDataset | null
): void {
  const nextGeos = Object.keys(next.series);
  if (nextGeos.length === 0) {
    throw new Error(`Snapshot "${next.indicatorId}" rejected: 0 geos`);
  }
  let nextPoints = 0;
  let nextLatest = '';
  for (const [geo, pts] of Object.entries(next.series)) {
    if (pts.length === 0) {
      throw new Error(`Snapshot "${next.indicatorId}" rejected: empty series for ${geo}`);
    }
    nextPoints += pts.length;
    const last = pts[pts.length - 1].period;
    if (!nextLatest || comparePeriods(last, nextLatest) > 0) nextLatest = last;
  }

  if (!prev) return;

  const prevGeos = Object.keys(prev.series);
  let prevPoints = 0;
  let prevLatest = '';
  for (const pts of Object.values(prev.series)) {
    prevPoints += pts.length;
    const last = pts[pts.length - 1]?.period;
    if (last && (!prevLatest || comparePeriods(last, prevLatest) > 0)) prevLatest = last;
  }

  if (prevGeos.length > 0 && nextGeos.length < Math.floor(prevGeos.length * 0.9)) {
    throw new Error(
      `Snapshot "${next.indicatorId}" rejected: geo count dropped from ${prevGeos.length} to ${nextGeos.length}`
    );
  }
  if (prevPoints > 0 && nextPoints < Math.floor(prevPoints * 0.9)) {
    throw new Error(
      `Snapshot "${next.indicatorId}" rejected: point count dropped from ${prevPoints} to ${nextPoints}`
    );
  }
  if (prevLatest && nextLatest && comparePeriods(nextLatest, prevLatest) < 0) {
    throw new Error(
      `Snapshot "${next.indicatorId}" rejected: latestPeriod regressed from ${prevLatest} to ${nextLatest}`
    );
  }
}

export function assertPlausibleRegionalSnapshot(
  next: RegionalDataset,
  prev?: RegionalDataset | null
): void {
  if (next.regions.length === 0) {
    throw new Error(`Regional snapshot "${next.indicatorId}" rejected: 0 regions`);
  }
  if (!prev) return;
  if (prev.regions.length > 0 && next.regions.length < Math.floor(prev.regions.length * 0.9)) {
    throw new Error(
      `Regional snapshot "${next.indicatorId}" rejected: region count dropped from ${prev.regions.length} to ${next.regions.length}`
    );
  }
  if (prev.latestPeriod && comparePeriods(next.latestPeriod, prev.latestPeriod) < 0) {
    throw new Error(
      `Regional snapshot "${next.indicatorId}" rejected: latestPeriod regressed from ${prev.latestPeriod} to ${next.latestPeriod}`
    );
  }
}
