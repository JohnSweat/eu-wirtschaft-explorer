import {
  EU27_COUNTRY_CODES,
  EURO_AREA_CODE,
  GeoKeySchema,
  IndicatorDatasetSchema,
  comparePeriods,
  getIndicator,
  isValidPeriod,
  normalizeGeoCode,
  normalizeToMonthlyPeriod,
  toEcbGeo,
  type DataPoint,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import {
  fetchTextWithRetry,
  parseObsValue,
  parseSdmxCsv,
  stepFillDailyRatesToMonthly,
  type FetchOptions,
} from '../fetch-utils.js';

const ECB_BASE = 'https://data-api.ecb.europa.eu/service/data';

function validateAndEncodeGeos(geos: readonly string[], mapper: (g: string) => string): string {
  const mapped = Array.from(
    new Set(
      geos.map((g) => {
        const code = mapper(normalizeGeoCode(g));
        GeoKeySchema.parse(code);
        return encodeURIComponent(code);
      })
    )
  );
  if (mapped.length === 0) {
    throw new Error('At least one valid geo code is required');
  }
  return mapped.join('+');
}

async function fetchEcbPolicyRate(
  indicatorId: 'ecb_dfr' | 'ecb_mrr',
  sinceMonth = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator(indicatorId)!;
  const flowKey = def.datasetCode;
  const url = `${ECB_BASE}/${flowKey}?startPeriod=2008-01-01&format=csvdata`;
  const csv = await fetchTextWithRetry(url, { timeoutMs: 30_000, retries: 4, ...fetchOptions });
  const records = parseSdmxCsv(csv);

  const changes: Array<{ date: string; value: number }> = [];
  for (const row of records) {
    const date = row.TIME_PERIOD;
    const val = parseObsValue(row.OBS_VALUE, row.OBS_STATUS);
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && val !== null) {
      changes.push({ date, value: val });
    }
  }

  const monthly = stepFillDailyRatesToMonthly(changes, normalizeToMonthlyPeriod(sinceMonth));
  if (monthly.length === 0) {
    throw new Error(`ECB ${indicatorId} returned 0 valid monthly observations`);
  }

  return IndicatorDatasetSchema.parse({
    indicatorId,
    source: def.source,
    datasetCode: flowKey,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    series: {
      [EURO_AREA_CODE]: monthly,
    },
  });
}

export async function fetchEcbDepositRate(
  sinceMonth = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  return fetchEcbPolicyRate('ecb_dfr', sinceMonth, fetchOptions);
}

export async function fetchEcbMroRate(
  sinceMonth = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  return fetchEcbPolicyRate('ecb_mrr', sinceMonth, fetchOptions);
}

export async function fetchEcbEurUsd(
  sinceMonth = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator('eur_usd')!;
  const safeSince = normalizeToMonthlyPeriod(sinceMonth);
  const url = `${ECB_BASE}/${def.datasetCode}?startPeriod=${encodeURIComponent(safeSince)}&format=csvdata`;
  const csv = await fetchTextWithRetry(url, { timeoutMs: 30_000, retries: 4, ...fetchOptions });
  const records = parseSdmxCsv(csv);
  const byPeriod = new Map<string, number>();

  for (const row of records) {
    const period = row.TIME_PERIOD;
    const val = parseObsValue(row.OBS_VALUE, row.OBS_STATUS);
    if (!period || !isValidPeriod(period) || val === null) continue;
    const rounded = Number(val.toFixed(4));
    const existing = byPeriod.get(period);
    if (existing !== undefined && Math.abs(existing - rounded) > 0.0005) {
      throw new Error(`ECB eur_usd conflicting duplicate observation for ${period}`);
    }
    byPeriod.set(period, rounded);
  }

  const points: DataPoint[] = Array.from(byPeriod.entries())
    .map(([period, value]) => ({ period, value }))
    .sort((a, b) => comparePeriods(a.period, b.period));

  if (points.length === 0) {
    throw new Error('ECB eur_usd returned 0 valid observations');
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'eur_usd',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    series: { [EURO_AREA_CODE]: points },
  });
}

/**
 * Fetches 10-year sovereign bond yields for ALL 27 EU member states (including CZ, DK, HU, PL, RO, SE)
 * by wildcarding currency and deduplicating dual-currency countries (e.g. BG EUR vs legacy BGN) in favor of EUR.
 * Strictly ignores missing/blank OBS_VALUE (e.g. Greece 2015-07 capital controls, DATA-01).
 */
export async function fetchEcbSovereignYields10y(
  geos: readonly string[] = EU27_COUNTRY_CODES,
  sinceMonth = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator('gov_bond_10y')!;
  const safeSince = normalizeToMonthlyPeriod(sinceMonth);
  const ecbGeos = validateAndEncodeGeos(geos, toEcbGeo);
  const url = `${ECB_BASE}/IRS/M.${ecbGeos}.L.L40.CI.0000..N.Z?startPeriod=${encodeURIComponent(safeSince)}&format=csvdata`;
  const csv = await fetchTextWithRetry(url, { timeoutMs: 30_000, retries: 4, ...fetchOptions });
  const records = parseSdmxCsv(csv);

  // Deduplicate (geo, period) preferring EUR when a country has both EUR and legacy currency (e.g. BG)
  const byGeoPeriod = new Map<
    string,
    Map<string, { value: number; isEur: boolean; currency: string }>
  >();

  for (const row of records) {
    const rawGeo = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const val = parseObsValue(row.OBS_VALUE, row.OBS_STATUS);
    if (!rawGeo || !period || !isValidPeriod(period) || val === null) continue;
    const geo = normalizeGeoCode(rawGeo);
    const currency = (row.CURRENCY_TRANS ?? '').trim().toUpperCase();
    const isEur = currency === 'EUR';
    const rounded = Number(val.toFixed(3));

    let pMap = byGeoPeriod.get(geo);
    if (!pMap) {
      pMap = new Map();
      byGeoPeriod.set(geo, pMap);
    }
    const existing = pMap.get(period);
    if (!existing) {
      pMap.set(period, { value: rounded, isEur, currency });
    } else if (isEur && !existing.isEur) {
      pMap.set(period, { value: rounded, isEur, currency });
    } else if (existing.currency === currency && Math.abs(existing.value - rounded) > 0.005) {
      throw new Error(
        `ECB gov_bond_10y conflicting duplicate observation for ${geo} ${period} (${currency})`
      );
    }
  }

  const series: Record<string, DataPoint[]> = {};
  for (const [geo, pMap] of byGeoPeriod.entries()) {
    const pts = Array.from(pMap.entries())
      .map(([period, { value }]) => ({ period, value }))
      .sort((a, b) => comparePeriods(a.period, b.period));
    if (pts.length > 0) {
      series[geo] = pts;
    }
  }

  if (Object.keys(series).length === 0) {
    throw new Error('ECB gov_bond_10y returned 0 valid series');
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'gov_bond_10y',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    series,
  });
}
