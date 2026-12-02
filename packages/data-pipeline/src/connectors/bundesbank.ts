import { IndicatorDatasetSchema, type IndicatorDataset } from '@eu-wirtschaft/core';
import { fetchTextWithRetry, parseBundesbankCsv } from '../fetch-utils.js';

const BBK_BASE = 'https://api.statistiken.bundesbank.de/rest/data';

export async function fetchBundesbankMortgage10y(
  sinceMonth = '2015-01'
): Promise<IndicatorDataset> {
  const seriesKey = 'BBIM1/M.DE.B.A2C.P.R.A.2250.EUR.N';
  const url = `${BBK_BASE}/${seriesKey}?startPeriod=${sinceMonth}&format=csv`;
  const csv = await fetchTextWithRetry(url);
  const parsed = parseBundesbankCsv(csv);

  return IndicatorDatasetSchema.parse({
    indicatorId: 'de_mortgage_10y',
    source: 'bundesbank',
    datasetCode: seriesKey,
    frequency: 'M',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series: {
      DE: parsed.points,
    },
  });
}

export async function fetchBundesbankBund10y(
  sinceMonth = '2015-01'
): Promise<IndicatorDataset> {
  const seriesKey = 'BBSIS/M.I.ZST.ZI.EUR.S1311.B.A604.R10XX.R.A.A._Z._Z.A';
  const url = `${BBK_BASE}/${seriesKey}?startPeriod=${sinceMonth}&format=csv`;
  const csv = await fetchTextWithRetry(url);
  const parsed = parseBundesbankCsv(csv);

  return IndicatorDatasetSchema.parse({
    indicatorId: 'de_bund_10y',
    source: 'bundesbank',
    datasetCode: seriesKey,
    frequency: 'M',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series: {
      DE: parsed.points,
    },
  });
}
