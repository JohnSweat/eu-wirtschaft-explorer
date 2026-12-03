import {
  DE_NUTS2_LABELS,
  EU27_COUNTRY_CODES,
  EURO_AREA_CODE,
  IndicatorDatasetSchema,
  RegionalDatasetSchema,
  normalizeGeoCode,
  toEurostatGeo,
  type DataPoint,
  type IndicatorDataset,
  type RegionalDataset,
  type RegionalObservation,
} from '@eu-wirtschaft/core';
import {
  fetchJsonWithRetry,
  parseEurostatJsonStat,
  type JsonStatDataset,
} from '../fetch-utils.js';

const EUROSTAT_BASE = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data';

const ALL_TARGET_GEOS = [EURO_AREA_CODE, 'EU27', ...EU27_COUNTRY_CODES];

function buildGeoQuery(geos: readonly string[]): string {
  return geos.map((g) => `geo=${encodeURIComponent(toEurostatGeo(g))}`).join('&');
}

function remapSeriesKeys(raw: Record<string, DataPoint[]>): Record<string, DataPoint[]> {
  const out: Record<string, DataPoint[]> = {};
  for (const [k, pts] of Object.entries(raw)) {
    out[normalizeGeoCode(k)] = pts;
  }
  return out;
}

export async function fetchEurostatHicp(
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01'
): Promise<IndicatorDataset> {
  return fetchEurostatHicpComponent('hicp_inflation', 'TOTAL', geos, since);
}

export async function fetchEurostatHicpComponent(
  indicatorId: 'hicp_inflation' | 'hicp_core' | 'hicp_energy' | 'hicp_food' | 'hicp_services',
  coicop18: 'TOTAL' | 'TOT_X_NRG_FOOD' | 'NRG' | 'FOOD' | 'SERV',
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01'
): Promise<IndicatorDataset> {
  const url = `${EUROSTAT_BASE}/prc_hicp_minr?format=JSON&lang=EN&unit=RCH_A&coicop18=${encodeURIComponent(coicop18)}&sinceTimePeriod=${since}&${buildGeoQuery(geos)}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url);
  const parsed = parseEurostatJsonStat(json);
  return IndicatorDatasetSchema.parse({
    indicatorId,
    source: 'eurostat',
    datasetCode: coicop18 === 'TOTAL' ? 'prc_hicp_minr' : `prc_hicp_minr (${coicop18})`,
    frequency: 'M',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series: remapSeriesKeys(parsed.seriesByGeo),
  });
}

export const fetchEurostatHicpCore = (geos: readonly string[] = ALL_TARGET_GEOS, since = '2015-01') =>
  fetchEurostatHicpComponent('hicp_core', 'TOT_X_NRG_FOOD', geos, since);

export const fetchEurostatHicpEnergy = (geos: readonly string[] = ALL_TARGET_GEOS, since = '2015-01') =>
  fetchEurostatHicpComponent('hicp_energy', 'NRG', geos, since);

export const fetchEurostatHicpFood = (geos: readonly string[] = ALL_TARGET_GEOS, since = '2015-01') =>
  fetchEurostatHicpComponent('hicp_food', 'FOOD', geos, since);

export const fetchEurostatHicpServices = (geos: readonly string[] = ALL_TARGET_GEOS, since = '2015-01') =>
  fetchEurostatHicpComponent('hicp_services', 'SERV', geos, since);

export async function fetchEurostatGdpQuarterly(
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-Q1'
): Promise<IndicatorDataset> {
  const url = `${EUROSTAT_BASE}/namq_10_gdp?format=JSON&lang=EN&unit=CLV_PCH_SM&s_adj=SCA&na_item=B1GQ&sinceTimePeriod=${since}&${buildGeoQuery(geos)}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url);
  const parsed = parseEurostatJsonStat(json);
  return IndicatorDatasetSchema.parse({
    indicatorId: 'gdp_growth_q',
    source: 'eurostat',
    datasetCode: 'namq_10_gdp',
    frequency: 'Q',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series: remapSeriesKeys(parsed.seriesByGeo),
  });
}

export async function fetchEurostatUnemployment(
  geos: readonly string[] = ALL_TARGET_GEOS,
  since = '2015-01'
): Promise<IndicatorDataset> {
  const url = `${EUROSTAT_BASE}/une_rt_m?format=JSON&lang=EN&unit=PC_ACT&s_adj=SA&sex=T&age=TOTAL&sinceTimePeriod=${since}&${buildGeoQuery(geos)}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url);
  const parsed = parseEurostatJsonStat(json);
  return IndicatorDatasetSchema.parse({
    indicatorId: 'unemployment_m',
    source: 'eurostat',
    datasetCode: 'une_rt_m',
    frequency: 'M',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: parsed.updatedAt,
    series: remapSeriesKeys(parsed.seriesByGeo),
  });
}

const EU27_EUROSTAT_PREFIXES = new Set(EU27_COUNTRY_CODES.map(toEurostatGeo));

function buildRegionalObservations(
  parsed: ReturnType<typeof parseEurostatJsonStat>
): { latestPeriod: string; regions: RegionalObservation[] } {
  const candidates: Array<RegionalObservation & { rawLabel: string }> = [];
  let latestPeriod = '';

  for (const [nutsId, pts] of Object.entries(parsed.seriesByGeo)) {
    // Strict NUTS-2: 4 chars, belonging to EU-27, skip extra-regio ZZ
    if (nutsId.length !== 4 || nutsId.endsWith('ZZ')) continue;
    const rawPrefix = nutsId.slice(0, 2);
    if (!EU27_EUROSTAT_PREFIXES.has(rawPrefix)) continue;

    const rawLabel = parsed.geoLabels[nutsId] ?? '';
    // Exclude deprecated NUTS 2021 duplicate codes (e.g. NL31, NL33, PT16-PT18)
    if (/\(NUTS\s*20(16|21)\)/i.test(rawLabel)) continue;

    const latest = pts[pts.length - 1];
    if (!latest) continue;
    if (latest.period > latestPeriod) latestPeriod = latest.period;

    const countryCode = normalizeGeoCode(rawPrefix);
    const name = DE_NUTS2_LABELS[nutsId] ?? (rawLabel || nutsId);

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

  // Drop deeply stale legacy regions (>2 years behind latestPeriod, e.g. frozen 2018/2019 series)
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
  since = '2018'
): Promise<RegionalDataset> {
  const url = `${EUROSTAT_BASE}/nama_10r_2gdp?format=JSON&lang=EN&unit=EUR_HAB&sinceTimePeriod=${since}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url, { timeoutMs: 35_000 });
  const parsed = parseEurostatJsonStat(json);
  const { latestPeriod, regions } = buildRegionalObservations(parsed);

  return RegionalDatasetSchema.parse({
    indicatorId: 'nuts2_gdp_per_capita',
    source: 'eurostat',
    datasetCode: 'nama_10r_2gdp',
    unit: 'eur_hab',
    fetchedAt: new Date().toISOString(),
    latestPeriod,
    regions,
  });
}

export async function fetchEurostatNuts2Unemployment(
  since = '2018'
): Promise<RegionalDataset> {
  const url = `${EUROSTAT_BASE}/lfst_r_lfu3rt?format=JSON&lang=EN&unit=PC&sex=T&age=Y15-74&isced11=TOTAL&sinceTimePeriod=${since}`;
  const json = await fetchJsonWithRetry<JsonStatDataset>(url, { timeoutMs: 35_000 });
  const parsed = parseEurostatJsonStat(json);
  const { latestPeriod, regions } = buildRegionalObservations(parsed);

  return RegionalDatasetSchema.parse({
    indicatorId: 'nuts2_unemployment',
    source: 'eurostat',
    datasetCode: 'lfst_r_lfu3rt',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    latestPeriod,
    regions,
  });
}
