import {
  EU27_COUNTRY_CODES,
  IndicatorDatasetSchema,
  normalizeGeoCode,
  toEcbGeo,
  type DataPoint,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import {
  fetchTextWithRetry,
  parseSdmxCsv,
  stepFillDailyRatesToMonthly,
} from '../fetch-utils.js';

const ECB_BASE = 'https://data-api.ecb.europa.eu/service/data';

async function fetchEcbPolicyRate(
  indicatorId: 'ecb_dfr' | 'ecb_mrr',
  flowKey: string,
  sinceMonth = '2015-01'
): Promise<IndicatorDataset> {
  // Fetch from 2008 so initial active policy rate before 2015-01 is accurately carried forward
  const url = `${ECB_BASE}/${flowKey}?startPeriod=2008-01-01&format=csvdata`;
  const csv = await fetchTextWithRetry(url);
  const records = parseSdmxCsv(csv);

  const changes: Array<{ date: string; value: number }> = [];
  for (const row of records) {
    const date = row.TIME_PERIOD;
    const val = Number(row.OBS_VALUE);
    if (date && Number.isFinite(val)) {
      changes.push({ date, value: val });
    }
  }

  const monthly = stepFillDailyRatesToMonthly(changes, sinceMonth);

  return IndicatorDatasetSchema.parse({
    indicatorId,
    source: 'ecb',
    datasetCode: flowKey,
    frequency: 'M',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    series: {
      EA20: monthly,
    },
  });
}

export async function fetchEcbDepositRate(sinceMonth = '2015-01'): Promise<IndicatorDataset> {
  return fetchEcbPolicyRate('ecb_dfr', 'FM/B.U2.EUR.4F.KR.DFR.LEV', sinceMonth);
}

export async function fetchEcbMroRate(sinceMonth = '2015-01'): Promise<IndicatorDataset> {
  return fetchEcbPolicyRate('ecb_mrr', 'FM/B.U2.EUR.4F.KR.MRR_FR.LEV', sinceMonth);
}

export async function fetchEcbEurUsd(sinceMonth = '2015-01'): Promise<IndicatorDataset> {
  const url = `${ECB_BASE}/EXR/M.USD.EUR.SP00.A?startPeriod=${sinceMonth}&format=csvdata`;
  const csv = await fetchTextWithRetry(url);
  const records = parseSdmxCsv(csv);
  const points: DataPoint[] = [];

  for (const row of records) {
    const period = row.TIME_PERIOD;
    const val = Number(row.OBS_VALUE);
    if (period && Number.isFinite(val)) {
      points.push({ period, value: Number(val.toFixed(4)) });
    }
  }
  points.sort((a, b) => a.period.localeCompare(b.period));

  return IndicatorDatasetSchema.parse({
    indicatorId: 'eur_usd',
    source: 'ecb',
    datasetCode: 'EXR/M.USD.EUR.SP00.A',
    frequency: 'M',
    unit: 'usd_per_eur',
    fetchedAt: new Date().toISOString(),
    series: { EA20: points },
  });
}

export async function fetchEcbSovereignYields10y(
  geos: readonly string[] = EU27_COUNTRY_CODES,
  sinceMonth = '2015-01'
): Promise<IndicatorDataset> {
  const ecbGeos = geos.map(toEcbGeo).join('+');
  const url = `${ECB_BASE}/IRS/M.${ecbGeos}.L.L40.CI.0000.EUR.N.Z?startPeriod=${sinceMonth}&format=csvdata`;
  const csv = await fetchTextWithRetry(url);
  const records = parseSdmxCsv(csv);

  const series: Record<string, DataPoint[]> = {};
  for (const row of records) {
    const rawGeo = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const val = Number(row.OBS_VALUE);
    if (!rawGeo || !period || !Number.isFinite(val)) continue;
    const geo = normalizeGeoCode(rawGeo);
    if (!series[geo]) series[geo] = [];
    series[geo].push({ period, value: Number(val.toFixed(3)) });
  }

  for (const pts of Object.values(series)) {
    pts.sort((a, b) => a.period.localeCompare(b.period));
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'gov_bond_10y',
    source: 'ecb',
    datasetCode: 'IRS/M.{geo}.L.L40.CI.0000.EUR.N.Z',
    frequency: 'M',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    series,
  });
}
