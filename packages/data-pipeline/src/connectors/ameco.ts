import {
  EU27_COUNTRY_CODES,
  IndicatorDatasetSchema,
  normalizeGeoCode,
  toAmecoGeo,
  type DataPoint,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import { fetchTextWithRetry, parseSdmxCsv } from '../fetch-utils.js';

const ECB_AMECO_BASE = 'https://data-api.ecb.europa.eu/service/data/AME';
const AMECO_TARGET_GEOS = ['EA20', 'EU27', ...EU27_COUNTRY_CODES];

function getForecastStartYear(): number {
  return new Date().getUTCFullYear();
}

async function fetchAmecoDirectSeries(params: {
  indicatorId: 'ameco_unemployment' | 'ameco_debt_gdp' | 'ameco_fiscal_balance';
  keySuffix: string;
  unit: 'pct' | 'pct_gdp';
  geos?: readonly string[];
  startYear?: number;
}): Promise<IndicatorDataset> {
  const geos = params.geos ?? AMECO_TARGET_GEOS;
  const startYear = params.startYear ?? 2015;
  const forecastYear = getForecastStartYear();

  const geoExpr = geos.map(toAmecoGeo).join('+');
  const url = `${ECB_AMECO_BASE}/A.${geoExpr}.${params.keySuffix}?startPeriod=${startYear}&format=csvdata`;
  const csv = await fetchTextWithRetry(url, { timeoutMs: 30_000 });
  const records = parseSdmxCsv(csv);

  const series: Record<string, DataPoint[]> = {};
  for (const row of records) {
    const rawGeo = row.AME_REF_AREA;
    const period = row.TIME_PERIOD;
    const val = Number(row.OBS_VALUE);
    if (!rawGeo || !period || !Number.isFinite(val)) continue;

    const geo = normalizeGeoCode(rawGeo);
    const year = Number(period);
    if (!series[geo]) series[geo] = [];
    series[geo].push({
      period,
      value: Number(val.toFixed(2)),
      ...(year >= forecastYear ? { isForecast: true } : {}),
    });
  }

  for (const pts of Object.values(series)) {
    pts.sort((a, b) => a.period.localeCompare(b.period));
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: params.indicatorId,
    source: 'ameco',
    datasetCode: `AME/A.{geo}.${params.keySuffix}`,
    frequency: 'A',
    unit: params.unit,
    fetchedAt: new Date().toISOString(),
    forecastStartPeriod: String(forecastYear),
    series,
  });
}

/**
 * Fetches AMECO real GDP levels (OVGD, 2020 reference levels) and derives exact annual YoY % growth,
 * seamlessly spanning realized years and official EU Commission forecast years through 2028.
 */
export async function fetchAmecoGdpGrowth(
  geos: readonly string[] = AMECO_TARGET_GEOS,
  startYear = 2015
): Promise<IndicatorDataset> {
  const forecastYear = getForecastStartYear();
  const geoExpr = geos.map(toAmecoGeo).join('+');
  // Fetch one year earlier to compute YoY growth for startYear
  const url = `${ECB_AMECO_BASE}/A.${geoExpr}.1.0.0.0.OVGD?startPeriod=${startYear - 1}&format=csvdata`;
  const csv = await fetchTextWithRetry(url, { timeoutMs: 30_000 });
  const records = parseSdmxCsv(csv);

  const levelsByGeo: Record<string, Array<{ year: number; value: number }>> = {};
  for (const row of records) {
    const rawGeo = row.AME_REF_AREA;
    const year = Number(row.TIME_PERIOD);
    const val = Number(row.OBS_VALUE);
    if (!rawGeo || !Number.isFinite(year) || !Number.isFinite(val)) continue;
    const geo = normalizeGeoCode(rawGeo);
    if (!levelsByGeo[geo]) levelsByGeo[geo] = [];
    levelsByGeo[geo].push({ year, value: val });
  }

  const series: Record<string, DataPoint[]> = {};
  for (const [geo, rows] of Object.entries(levelsByGeo)) {
    rows.sort((a, b) => a.year - b.year);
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

  return IndicatorDatasetSchema.parse({
    indicatorId: 'ameco_gdp_growth',
    source: 'ameco',
    datasetCode: 'AME/A.{geo}.1.0.0.0.OVGD',
    frequency: 'A',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    forecastStartPeriod: String(forecastYear),
    series,
  });
}

export async function fetchAmecoUnemployment(
  geos: readonly string[] = AMECO_TARGET_GEOS,
  startYear = 2015
): Promise<IndicatorDataset> {
  return fetchAmecoDirectSeries({
    indicatorId: 'ameco_unemployment',
    keySuffix: '1.0.0.0.ZUTN',
    unit: 'pct',
    geos,
    startYear,
  });
}

export async function fetchAmecoDebtGdp(
  geos: readonly string[] = AMECO_TARGET_GEOS,
  startYear = 2015
): Promise<IndicatorDataset> {
  return fetchAmecoDirectSeries({
    indicatorId: 'ameco_debt_gdp',
    keySuffix: '1.0.319.0.UDGGL',
    unit: 'pct_gdp',
    geos,
    startYear,
  });
}

export async function fetchAmecoFiscalBalance(
  geos: readonly string[] = AMECO_TARGET_GEOS,
  startYear = 2015
): Promise<IndicatorDataset> {
  return fetchAmecoDirectSeries({
    indicatorId: 'ameco_fiscal_balance',
    keySuffix: '1.0.319.0.UBLGE',
    unit: 'pct_gdp',
    geos,
    startYear,
  });
}
