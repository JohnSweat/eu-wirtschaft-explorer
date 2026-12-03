import {
  IndicatorDatasetSchema,
  comparePeriods,
  getIndicator,
  type DataPoint,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import {
  fetchTextWithRetry,
  parseCsvRows,
  parseObsValue,
  type FetchOptions,
} from '../fetch-utils.js';

// Official Destatis GENESIS REST API v5.1 endpoint (POST + redirect: 'error', SEC-06 / DATA-08)
const DESTATIS_BASE = 'https://genesis.destatis.de/genesisWS/rest/2020';

/**
 * Pure parser for Destatis GENESIS-Online Flat-File CSV (`ffcsv`, semicolon-delimited).
 * Explicitly selects YoY % change rows (filtering out index level ~120 and MoM % rows)
 * and deduplicates by YYYY-MM period.
 */
export function parseDestatisCpiFfcsv(csvText: string): DataPoint[] {
  const rows = parseCsvRows(csvText, ';');
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const yearIdx = headers.findIndex(
    (h) => h === 'time' || (h.includes('zeit') && !h.includes('code'))
  );
  const monthIdx = headers.findIndex(
    (h) => h.includes('2_variable_attribute_code') || h.includes('monat')
  );
  const varCodeIdx = headers.findIndex((h) => h === 'value_variable_code');
  const varLabelIdx = headers.findIndex((h) => h === 'value_variable_label');
  const valIdx = headers.findIndex((h) => h === 'value');

  if (yearIdx < 0 || monthIdx < 0 || valIdx < 0) return [];

  const byPeriod = new Map<string, number>();

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];

    if (varCodeIdx >= 0 || varLabelIdx >= 0) {
      const varCode = (varCodeIdx >= 0 ? cols[varCodeIdx] : '').trim().toUpperCase();
      const varLabel = (varLabelIdx >= 0 ? cols[varLabelIdx] : '').trim().toLowerCase();
      const isYoY =
        varCode.includes('VJM') ||
        varCode.includes('YOY') ||
        varLabel.includes('vorjahresmonat') ||
        varLabel.includes('previous year');
      const hasVarMetadata = Boolean(varCode || varLabel);
      if (hasVarMetadata && !isYoY) continue;
    }

    const year = (cols[yearIdx] ?? '').trim();
    const monthRaw = (cols[monthIdx] ?? '').trim();
    const val = parseObsValue(cols[valIdx], undefined, true);
    const monthMatch = /(?:MONAT|M)?(\d{2})$/i.exec(monthRaw);

    if (/^\d{4}$/.test(year) && monthMatch && val !== null) {
      const mNum = Number(monthMatch[1]);
      if (mNum >= 1 && mNum <= 12) {
        const period = `${year}-${monthMatch[1]}`;
        byPeriod.set(period, Number(val.toFixed(2)));
      }
    }
  }

  return Array.from(byPeriod.entries())
    .map(([period, value]) => ({ period, value }))
    .sort((a, b) => comparePeriods(a.period, b.period));
}

/**
 * Wave 2 connector: Destatis GENESIS-Online REST API v5.1 (Table 61111-0002, headline German CPI).
 * Uses POST with form-encoded body and `redirect: 'error'` so credentials never leak over redirects
 * or query logs (SEC-06 / DATA-08).
 */
export async function fetchDestatisCpiDetail(
  token = process.env.DESTATIS_API_TOKEN,
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset | null> {
  if (!token || token.trim().length === 0) {
    return null;
  }

  const def = getIndicator('destatis_cpi')!;
  const body = new URLSearchParams({
    name: def.datasetCode,
    area: 'all',
    compress: 'false',
    transpose: 'false',
    startyear: '2020',
    format: 'ffcsv',
    language: 'de',
  }).toString();

  const url = `${DESTATIS_BASE}/data/tablefile`;
  const csv = await fetchTextWithRetry(url, {
    method: 'POST',
    body,
    redirect: 'error',
    timeoutMs: 30_000,
    retries: 1,
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      username: token.trim(),
      password: '',
      ...fetchOptions?.headers,
    },
  });

  const points = parseDestatisCpiFfcsv(csv);
  if (points.length === 0) {
    throw new Error('Destatis GENESIS returned 0 valid CPI YoY rows (check token or response format)');
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'destatis_cpi',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    series: { DE: points },
  });
}
