import {
  DE_NUTS2_LABELS,
  EU27_COUNTRY_CODES,
  EURO_AREA_CODE,
  IndicatorDatasetSchema,
  RegionalDatasetSchema,
  getIndicator,
  normalizeGeoCode,
  normalizeToMonthlyPeriod,
  normalizeToQuarterlyPeriod,
  toEurostatGeo,
  type DataPoint,
  type IndicatorDataset,
  type RegionalDataset,
  type RegionalObservation,
} from '@eu-wirtschaft/core';
import {
  fetchJsonWithRetry,
  parseEurostatJsonStat,
  sanitizeLabel,
  type FetchOptions,
  type JsonStatDataset,
} from '../fetch-utils.js';

const EUROSTAT_BASE = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data';

const ALL_TARGET_GEOS = [EURO_AREA_CODE, 'EU27', ...EU27_COUNTRY_CODES];

function buildGeoQuery(geos: readonly string[]): string {
  return Array.from(new Set(geos.map((g) => toEurostatGeo(normalizeGeoCode(g)))))
    .map((g) => `geo=${encodeURIComponent(g)}`)
    .join('&');
}

function remapSeriesKeys(raw: Record<string, DataPoint[]>): Record<string, DataPoint[]> {
  const out: Record<string, DataPoint[]> = {};
  for (const [k, pts] of Object.entries(raw)) {
    if (pts.length > 0) {
      out[normalizeGeoCode(k)] = pts;
    }
  }
  return out;
}

export async function fetchEurostatHicpComponent(
  indicatorId:
    | 'hicp_inflation'
    | 'hicp_core'
    | 'hicp_energy'
    | 'hicp_food'
    | 'hicp_neig'
    | 'hicp_services',
  coicop18: 'TOTAL' | 'TOT_X_NRG_FOOD' | 'NRG' | 'FOOD' | 'IGD_NNRG' | 'SERV',
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator(indicatorId)!;
  const safeSince = normalizeToMonthlyPeriod(since);
  const url = `${EUROSTAT_BASE}/prc_hicp_minr?format=JSON&lang=EN&unit=RCH_A&coicop18=${encodeURIComponent(coicop18)}&sinceTimePeriod=${encodeURIComponent(safeSince)}&${buildGeoQuery(geos)}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url, fetchOptions);
  const parsed = parseEurostatJsonStat(json);
  const series = remapSeriesKeys(parsed.seriesByGeo);
  if (Object.keys(series).length === 0) {
    throw new Error(`Eurostat ${indicatorId} returned 0 valid series`);
  }

  return IndicatorDatasetSchema.parse({
    indicatorId,
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series,
  });
}

export const fetchEurostatHicp = (
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01',
  fetchOptions?: FetchOptions
) => fetchEurostatHicpComponent('hicp_inflation', 'TOTAL', geos, since, fetchOptions);

export const fetchEurostatHicpCore = (
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01',
  fetchOptions?: FetchOptions
) => fetchEurostatHicpComponent('hicp_core', 'TOT_X_NRG_FOOD', geos, since, fetchOptions);

export const fetchEurostatHicpEnergy = (
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01',
  fetchOptions?: FetchOptions
) => fetchEurostatHicpComponent('hicp_energy', 'NRG', geos, since, fetchOptions);

export const fetchEurostatHicpFood = (
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01',
  fetchOptions?: FetchOptions
) => fetchEurostatHicpComponent('hicp_food', 'FOOD', geos, since, fetchOptions);

export const fetchEurostatHicpNeig = (
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01',
  fetchOptions?: FetchOptions
) => fetchEurostatHicpComponent('hicp_neig', 'IGD_NNRG', geos, since, fetchOptions);

export const fetchEurostatHicpServices = (
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01',
  fetchOptions?: FetchOptions
) => fetchEurostatHicpComponent('hicp_services', 'SERV', geos, since, fetchOptions);

export async function fetchEurostatGdpQuarterly(
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-Q1',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator('gdp_growth_q')!;
  const safeSince = normalizeToQuarterlyPeriod(since);
  const url = `${EUROSTAT_BASE}/namq_10_gdp?format=JSON&lang=EN&unit=CLV_PCH_SM&s_adj=SCA&na_item=B1GQ&sinceTimePeriod=${encodeURIComponent(safeSince)}&${buildGeoQuery(geos)}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url, fetchOptions);
  const parsed = parseEurostatJsonStat(json);
  const series = remapSeriesKeys(parsed.seriesByGeo);
  if (Object.keys(series).length === 0) {
    throw new Error('Eurostat gdp_growth_q returned 0 valid series');
  }
  return IndicatorDatasetSchema.parse({
    indicatorId: 'gdp_growth_q',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series,
  });
}

export async function fetchEurostatUnemployment(
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator('unemployment_m')!;
  const safeSince = normalizeToMonthlyPeriod(since);
  const url = `${EUROSTAT_BASE}/une_rt_m?format=JSON&lang=EN&unit=PC_ACT&s_adj=SA&sex=T&age=TOTAL&sinceTimePeriod=${encodeURIComponent(safeSince)}&${buildGeoQuery(geos)}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url, fetchOptions);
  const parsed = parseEurostatJsonStat(json);
  const series = remapSeriesKeys(parsed.seriesByGeo);
  if (Object.keys(series).length === 0) {
    throw new Error('Eurostat unemployment_m returned 0 valid series');
  }
  return IndicatorDatasetSchema.parse({
    indicatorId: 'unemployment_m',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series,
  });
}

const EU27_EUROSTAT_PREFIXES = new Set(EU27_COUNTRY_CODES.map(toEurostatGeo));

function buildRegionalObservations(
  parsed: ReturnType<typeof parseEurostatJsonStat>
): { latestPeriod: string; regions: RegionalObservation[] } {
  const candidates: Array<RegionalObservation & { rawLabel: string }> = [];
  let latestPeriod = '';

  for (const [nutsId, pts] of Object.entries(parsed.seriesByGeo)) {
    if (nutsId.length !== 4 || nutsId.endsWith('ZZ')) continue;
    const rawPrefix = nutsId.slice(0, 2);
    if (!EU27_EUROSTAT_PREFIXES.has(rawPrefix)) continue;

    const rawLabel = parsed.geoLabels[nutsId] ?? '';
    // Exclude deprecated NUTS 2016/2021 duplicate codes (e.g. NL31, NL33, PT16-PT18)
    if (/\(NUTS\s*20(16|21)\)/i.test(rawLabel)) continue;

    const latest = pts[pts.length - 1];
    if (!latest) continue;
    if (latest.period > latestPeriod) latestPeriod = latest.period;

    const countryCode = normalizeGeoCode(rawPrefix);
    const name = sanitizeLabel(DE_NUTS2_LABELS[nutsId] ?? (rawLabel || nutsId), nutsId);

    candidates.push({
      nutsId,
      countryCode,
      name,
      period: latest.period,
      value: latest.value,
      history: pts.slice(-6),
      rawLabel,
    });
  }

  const latestYear = Number(latestPeriod.slice(0, 4));
  const regions: RegionalObservation[] = candidates
    .filter((c) => {
      const yr = Number(c.period.slice(0, 4));
      return !Number.isFinite(latestYear) || !Number.isFinite(yr) || latestYear - yr <= 2;
    })
    .map(({ rawLabel: _rawLabel, ...obs }) => obs);

  regions.sort((a, b) => b.value - a.value);
  return { latestPeriod, regions };
}

export async function fetchEurostatNuts2GdpPerCapita(
  since = '2018',
  fetchOptions?: FetchOptions
): Promise<RegionalDataset> {
  const def = getIndicator('nuts2_gdp_per_capita')!;
  const url = `${EUROSTAT_BASE}/nama_10r_2gdp?format=JSON&lang=EN&unit=EUR_HAB&sinceTimePeriod=${encodeURIComponent(since)}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url, { timeoutMs: 35_000, ...fetchOptions });
  const parsed = parseEurostatJsonStat(json);
  const { latestPeriod, regions } = buildRegionalObservations(parsed);
  if (regions.length === 0 || !latestPeriod) {
    throw new Error('Eurostat nuts2_gdp_per_capita returned 0 regions');
  }

  return RegionalDatasetSchema.parse({
    indicatorId: 'nuts2_gdp_per_capita',
    source: def.source,
    datasetCode: def.datasetCode,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    latestPeriod,
    regions,
  });
}

export async function fetchEurostatNuts2Unemployment(
  since = '2018',
  fetchOptions?: FetchOptions
): Promise<RegionalDataset> {
  const def = getIndicator('nuts2_unemployment')!;
  const url = `${EUROSTAT_BASE}/lfst_r_lfu3rt?format=JSON&lang=EN&unit=PC&sex=T&age=Y15-74&isced11=TOTAL&sinceTimePeriod=${encodeURIComponent(since)}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url, { timeoutMs: 35_000, ...fetchOptions });
  const parsed = parseEurostatJsonStat(json);
  const { latestPeriod, regions } = buildRegionalObservations(parsed);
  if (regions.length === 0 || !latestPeriod) {
    throw new Error('Eurostat nuts2_unemployment returned 0 regions');
  }

  return RegionalDatasetSchema.parse({
    indicatorId: 'nuts2_unemployment',
    source: def.source,
    datasetCode: def.datasetCode,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    latestPeriod,
    regions,
  });
}
