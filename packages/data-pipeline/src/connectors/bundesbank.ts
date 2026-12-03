import {
  IndicatorDatasetSchema,
  getIndicator,
  normalizeToMonthlyPeriod,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import {
  fetchTextWithRetry,
  parseBundesbankCsv,
  parseBundesbankDailyToMonthlyAvg,
  type FetchOptions,
} from '../fetch-utils.js';

const BBK_BASE = 'https://api.statistiken.bundesbank.de/rest/data';

export async function fetchBundesbankMortgage10y(
  sinceMonth = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator('de_mortgage_10y')!;
  const safeSince = normalizeToMonthlyPeriod(sinceMonth);
  const url = `${BBK_BASE}/${def.datasetCode}?startPeriod=${encodeURIComponent(safeSince)}&format=csv`;
  const csv = await fetchTextWithRetry(url, fetchOptions);
  const parsed = parseBundesbankCsv(csv);
  if (parsed.points.length === 0) {
    throw new Error('Bundesbank de_mortgage_10y returned 0 valid observations');
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'de_mortgage_10y',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series: {
      DE: parsed.points,
    },
  });
}

/**
 * Fetches daily Bundesbank 10Y Bund yields (BBSIS/D) and aggregates trading days into
 * true monthly averages so values align cleanly with ECB IRS monthly-average sovereign yields
 * (resolves CALC-09 & DATA-04 where BBSIS/M was month-end only).
 */
export async function fetchBundesbankBund10y(
  sinceMonth = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator('de_bund_10y')!;
  const safeSince = normalizeToMonthlyPeriod(sinceMonth);
  const url = `${BBK_BASE}/${def.datasetCode}?startPeriod=${encodeURIComponent(`${safeSince}-01`)}&format=csv`;
  const csv = await fetchTextWithRetry(url, fetchOptions);
  const parsed = parseBundesbankDailyToMonthlyAvg(csv);
  if (parsed.points.length === 0) {
    throw new Error('Bundesbank de_bund_10y returned 0 valid observations');
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'de_bund_10y',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series: {
      DE: parsed.points,
    },
  });
}
