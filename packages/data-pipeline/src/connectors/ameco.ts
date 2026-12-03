import {
  EU27_COUNTRY_CODES,
  EURO_AREA_CODE,
  GeoKeySchema,
  IndicatorDatasetSchema,
  getIndicator,
  normalizeGeoCode,
  toAmecoGeo,
  type DataPoint,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import {
  fetchTextWithRetry,
  parseObsValue,
  parseSdmxCsv,
  type FetchOptions,
} from '../fetch-utils.js';

const ECB_AMECO_BASE = 'https://data-api.ecb.europa.eu/service/data/AME';
const AMECO_TARGET_GEOS = [EURO_AREA_CODE, 'EU27', ...EU27_COUNTRY_CODES];

function validateAndEncodeAmecoGeos(geos: readonly string[]): string {
  const mapped = Array.from(
    new Set(
      geos.map((g) => {
        const code = toAmecoGeo(normalizeGeoCode(g));
        GeoKeySchema.parse(code);
        return encodeURIComponent(code);
      })
    )
  );
  if (mapped.length === 0) {
    throw new Error('At least one valid AMECO geo code is required');
  }
  return mapped.join('+');
}

/**
 * Determines the first AMECO forecast year across the European Commission's
 * Spring (~mid-to-late May) / Autumn (~November) publication cycle (CALC-17 / DATA-12).
 * Before May 20, the previous calendar year is still not finalized in AMECO Spring Vintage.
 * Also caps relative to the observed dataset horizon `maxYear`.
 */
export function resolveForecastStartYear(maxYear: number, now = new Date()): number {
  const calYear = now.getUTCFullYear();
  const calMonth = now.getUTCMonth() + 1;
  const calDay = now.getUTCDate();
  const afterSpringRelease = calMonth > 5 || (calMonth === 5 && calDay >= 20);
  const candidate = afterSpringRelease ? calYear : calYear - 1;
  if (Number.isFinite(maxYear) && maxYear >= 2020) {
    return Math.min(candidate, maxYear - 1);
  }
  return candidate;
}

async function fetchAmecoDirectSeries(params: {
  indicatorId: 'ameco_unemployment' | 'ameco_debt_gdp' | 'ameco_fiscal_balance';
  keySuffix: string;
  geos?: readonly string[];
  startYear?: number;
  fetchOptions?: FetchOptions;
}): Promise<IndicatorDataset> {
  const def = getIndicator(params.indicatorId)!;
  const geos = params.geos ?? AMECO_TARGET_GEOS;
  const startYear = params.startYear ?? 2015;

  const geoExpr = validateAndEncodeAmecoGeos(geos);
  const url = `${ECB_AMECO_BASE}/A.${geoExpr}.${params.keySuffix}?startPeriod=${startYear}&format=csvdata`;
  const csv = await fetchTextWithRetry(url, { timeoutMs: 30_000, retries: 4, ...params.fetchOptions });
  const records = parseSdmxCsv(csv);

  let maxYear = 0;
  const rawSeries: Record<string, Map<number, number>> = {};

  for (const row of records) {
    const rawGeo = row.AME_REF_AREA;
    const period = row.TIME_PERIOD;
    const val = parseObsValue(row.OBS_VALUE, row.OBS_STATUS);
    const year = /^\d{4}$/.test(period ?? '') ? Number(period) : NaN;
    if (!rawGeo || val === null || !Number.isInteger(year)) continue;
    if (year > maxYear) maxYear = year;

    const geo = normalizeGeoCode(rawGeo);
    const rounded = Number(val.toFixed(2));
    if (!rawSeries[geo]) rawSeries[geo] = new Map();
    const existing = rawSeries[geo].get(year);
    if (existing !== undefined && Math.abs(existing - rounded) > 0.01) {
      throw new Error(`AMECO ${params.indicatorId} conflicting duplicate for ${geo} ${year}`);
    }
    rawSeries[geo].set(year, rounded);
  }

  const forecastYear = resolveForecastStartYear(maxYear);
  const series: Record<string, DataPoint[]> = {};
  for (const [geo, yearMap] of Object.entries(rawSeries)) {
    const pts = Array.from(yearMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, value]) => ({
        period: String(year),
        value,
        ...(year >= forecastYear ? { isForecast: true } : {}),
      }));
    if (pts.length > 0) {
      series[geo] = pts;
    }
  }

  if (Object.keys(series).length === 0) {
    throw new Error(`AMECO ${params.indicatorId} returned 0 valid series`);
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: params.indicatorId,
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    forecastStartPeriod: String(forecastYear),
    series,
  });
}

/**
 * Fetches AMECO real GDP levels (OVGD) and derives exact annual YoY % growth,
 * seamlessly spanning realized years and official EU Commission forecast years through 2028.
 */
export async function fetchAmecoGdpGrowth(
  geos: readonly string[] = AMECO_TARGET_GEOS,
  startYear = 2015,
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator('ameco_gdp_growth')!;
  const geoExpr = validateAndEncodeAmecoGeos(geos);
  const url = `${ECB_AMECO_BASE}/A.${geoExpr}.1.0.0.0.OVGD?startPeriod=${startYear - 1}&format=csvdata`;
  const csv = await fetchTextWithRetry(url, { timeoutMs: 30_000, retries: 4, ...fetchOptions });
  const records = parseSdmxCsv(csv);

  let maxYear = 0;
  const levelsByGeo: Record<string, Map<number, number>> = {};
  for (const row of records) {
    const rawGeo = row.AME_REF_AREA;
    const year = /^\d{4}$/.test(row.TIME_PERIOD ?? '') ? Number(row.TIME_PERIOD) : NaN;
    const val = parseObsValue(row.OBS_VALUE, row.OBS_STATUS);
    if (!rawGeo || !Number.isInteger(year) || val === null) continue;
    if (year > maxYear) maxYear = year;
    const geo = normalizeGeoCode(rawGeo);
    if (!levelsByGeo[geo]) levelsByGeo[geo] = new Map();
    levelsByGeo[geo].set(year, val);
  }

  const forecastYear = resolveForecastStartYear(maxYear);
  const series: Record<string, DataPoint[]> = {};
  for (const [geo, yearMap] of Object.entries(levelsByGeo)) {
    const rows = Array.from(yearMap.entries())
      .map(([year, value]) => ({ year, value }))
      .sort((a, b) => a.year - b.year);
    const growthPts: DataPoint[] = [];
    for (let i = 1; i < rows.length; i++) {
      const prev = rows[i - 1];
      const curr = rows[i];
      if (curr.year !== prev.year + 1 || prev.value === 0) continue;
      if (curr.year < startYear) continue;
      const yoy = ((curr.value - prev.value) / prev.value) * 100;
      growthPts.push({
        period: String(curr.year),
        value: Number(yoy.toFixed(2)),
        ...(curr.year >= forecastYear ? { isForecast: true } : {}),
      });
    }
    if (growthPts.length > 0) {
      series[geo] = growthPts;
    }
  }

  if (Object.keys(series).length === 0) {
    throw new Error('AMECO ameco_gdp_growth returned 0 valid series');
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'ameco_gdp_growth',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    forecastStartPeriod: String(forecastYear),
    series,
  });
}

export async function fetchAmecoUnemployment(
  geos: readonly string[] = AMECO_TARGET_GEOS,
  startYear = 2015,
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  return fetchAmecoDirectSeries({
    indicatorId: 'ameco_unemployment',
    keySuffix: '1.0.0.0.ZUTN',
    geos,
    startYear,
    fetchOptions,
  });
}

export async function fetchAmecoDebtGdp(
  geos: readonly string[] = AMECO_TARGET_GEOS,
  startYear = 2015,
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  return fetchAmecoDirectSeries({
    indicatorId: 'ameco_debt_gdp',
    keySuffix: '1.0.319.0.UDGGL',
    geos,
    startYear,
    fetchOptions,
  });
}

export async function fetchAmecoFiscalBalance(
  geos: readonly string[] = AMECO_TARGET_GEOS,
  startYear = 2015,
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  return fetchAmecoDirectSeries({
    indicatorId: 'ameco_fiscal_balance',
    keySuffix: '1.0.319.0.UBLGE',
    geos,
    startYear,
    fetchOptions,
  });
}
