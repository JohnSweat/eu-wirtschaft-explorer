import type { DataPoint } from '@eu-wirtschaft/core';

export async function fetchTextWithRetry(
  url: string,
  options?: { headers?: Record<string, string>; timeoutMs?: number; retries?: number }
): Promise<string> {
  const timeoutMs = options?.timeoutMs ?? 25_000;
  const retries = options?.retries ?? 2;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'eu-wirtschaft-explorer/0.1 (GitHub Pages Open Data Pipeline)',
          ...options?.headers,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
      }
      return await res.text();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

export async function fetchJsonWithRetry<T>(
  url: string,
  options?: { headers?: Record<string, string>; timeoutMs?: number; retries?: number }
): Promise<T> {
  const text = await fetchTextWithRetry(url, {
    ...options,
    headers: { Accept: 'application/json', ...options?.headers },
  });
  return JSON.parse(text) as T;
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
      // handled on \n or standalone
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
 * Parses Deutsche Bundesbank SDMX CSV exports (semicolon-delimited, German decimal comma).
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
    if (!/^\d{4}-\d{2}$/.test(first)) continue;
    const rawVal = (cols[1] ?? '').trim().replace(',', '.');
    if (!rawVal || rawVal === '.') continue;
    const num = Number(rawVal);
    if (Number.isFinite(num)) {
      points.push({ period: first, value: Number(num.toFixed(3)) });
    }
  }

  points.sort((a, b) => a.period.localeCompare(b.period));
  return { updatedAt, points };
}

export interface JsonStatDataset {
  updated?: string;
  id: string[];
  size: number[];
  value: Record<string, number | null> | Array<number | null>;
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
 */
export function parseEurostatJsonStat(payload: JsonStatDataset): {
  updatedAt?: string;
  geoLabels: Record<string, string>;
  seriesByGeo: Record<string, DataPoint[]>;
} {
  const { id, size, dimension, value } = payload;
  const geoDimIdx = id.indexOf('geo');
  const timeDimIdx = id.indexOf('time');
  if (geoDimIdx === -1 || timeDimIdx === -1) {
    throw new Error(`Eurostat payload missing geo/time dimensions: ${id.join(', ')}`);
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

  // Strides for flat index calculation
  const strides = new Array<number>(size.length).fill(1);
  for (let i = size.length - 2; i >= 0; i--) {
    strides[i] = strides[i + 1] * size[i + 1];
  }

  const getValue = (flatIdx: number): number | null | undefined => {
    if (Array.isArray(value)) return value[flatIdx];
    return value[String(flatIdx)];
  };

  const normalizePeriod = (raw: string): string => {
    // Handle both 2025-01 and legacy 2025M01
    const m = /^(\d{4})M(\d{2})$/.exec(raw);
    if (m) return `${m[1]}-${m[2]}`;
    const q = /^(\d{4})Q([1-4])$/.exec(raw);
    if (q) return `${q[1]}-Q${q[2]}`;
    return raw;
  };

  // All non-(geo,time) dimensions are expected to have size 1 after API query filtering,
  // so index 0 selects the filtered slice cleanly.
  const seriesByGeo: Record<string, DataPoint[]> = {};

  for (let g = 0; g < geoCodes.length; g++) {
    const pts: DataPoint[] = [];
    for (let ti = 0; ti < timeCodes.length; ti++) {
      const flatIdx = g * strides[geoDimIdx] + ti * strides[timeDimIdx];
      const v = getValue(flatIdx);
      if (typeof v === 'number' && Number.isFinite(v)) {
        pts.push({
          period: normalizePeriod(timeCodes[ti]),
          value: Number(v.toFixed(3)),
        });
      }
    }
    if (pts.length > 0) {
      pts.sort((a, b) => a.period.localeCompare(b.period));
      seriesByGeo[geoCodes[g]] = pts;
    }
  }

  return {
    updatedAt: payload.updated,
    geoLabels,
    seriesByGeo,
  };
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
 * Converts irregular date-of-change ECB policy rates (YYYY-MM-DD) onto a clean monthly YYYY-MM grid
 * by carrying forward the effective rate active at the end of each month.
 */
export function stepFillDailyRatesToMonthly(
  changes: Array<{ date: string; value: number }>,
  startMonth = '2015-01',
  endMonth?: string
): DataPoint[] {
  if (changes.length === 0) return [];
  const sorted = [...changes].sort((a, b) => a.date.localeCompare(b.date));

  const now = new Date();
  const safeStart = normalizeToMonthlyPeriod(startMonth, '2015-01');
  const defaultEnd = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const targetEnd = endMonth ? normalizeToMonthlyPeriod(endMonth, defaultEnd) : defaultEnd;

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
        out.push({ period: monthStr, value: Number(activeValue.toFixed(3)) });
      }
    }
  }

  return out;
}
