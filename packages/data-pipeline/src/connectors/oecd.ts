import {
  IndicatorDatasetSchema,
  comparePeriods,
  getIndicator,
  isValidPeriod,
  normalizeGeoCode,
  normalizeToMonthlyPeriod,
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

const OECD_BASE = 'https://sdmx.oecd.org/public/rest/data';

// Exact verified OECD CLI economies (Major 4 Europe + G4E + G7 + US, UK, JP, CN)
export const OECD_CLI_DEFAULT_ISO3 = [
  'DEU',
  'FRA',
  'ITA',
  'ESP',
  'G4E',
  'G7',
  'GBR',
  'USA',
  'JPN',
  'CHN',
] as const;

const OECD_CLI_SUPPORTED_SET = new Set<string>(OECD_CLI_DEFAULT_ISO3);

/**
 * Wave 2 connector: OECD Composite Leading Indicator (CLI, amplitude adjusted, 100 = long-term trend).
 * Free, no API key required; fetches all major European & international benchmark economies.
 */
export async function fetchOecdCli(
  geos?: readonly string[],
  sinceMonth = '2015-01',
  fetchOptions?: FetchOptions
): Promise<IndicatorDataset> {
  const def = getIndicator('oecd_cli')!;
  let iso3Countries: string[];
  if (geos && geos.length > 0) {
    const requested = Array.from(new Set(geos.map((g) => toAmecoGeo(normalizeGeoCode(g)))));
    iso3Countries = requested.filter((code) => OECD_CLI_SUPPORTED_SET.has(code));
    if (iso3Countries.length === 0) {
      throw new Error(
        `OECD CLI does not cover [${requested.join(', ')}]. Supported economies: ${OECD_CLI_DEFAULT_ISO3.join(', ')}.`
      );
    }
  } else {
    iso3Countries = [...OECD_CLI_DEFAULT_ISO3];
  }

  const safeSince = normalizeToMonthlyPeriod(sinceMonth);
  const geoExpr = iso3Countries.map((c) => encodeURIComponent(c)).join('+');
  const url = `${OECD_BASE}/OECD.SDD.STES,DSD_STES@DF_CLI,/${geoExpr}.M.LI...AA...H?startPeriod=${encodeURIComponent(safeSince)}&dimensionAtObservation=AllDimensions`;
  const csv = await fetchTextWithRetry(url, {
    timeoutMs: 30_000,
    retries: 2,
    ...fetchOptions,
    headers: {
      Accept: 'application/vnd.sdmx.data+csv;version=1.0.0',
      'Accept-Language': 'en',
      ...fetchOptions?.headers,
    },
  });
  const records = parseSdmxCsv(csv);

  const byGeoPeriod = new Map<string, Map<string, number>>();
  for (const row of records) {
    const rawGeo = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const val = parseObsValue(row.OBS_VALUE, row.OBS_STATUS);
    if (!rawGeo || !period || !isValidPeriod(period) || val === null) continue;
    const geo = normalizeGeoCode(rawGeo);
    const rounded = Number(val.toFixed(2));
    let pMap = byGeoPeriod.get(geo);
    if (!pMap) {
      pMap = new Map();
      byGeoPeriod.set(geo, pMap);
    }
    const existing = pMap.get(period);
    if (existing !== undefined && Math.abs(existing - rounded) > 0.02) {
      throw new Error(`OECD CLI conflicting duplicate observation for ${geo} ${period}`);
    }
    pMap.set(period, rounded);
  }

  const series: Record<string, DataPoint[]> = {};
  for (const [geo, pMap] of byGeoPeriod.entries()) {
    const pts = Array.from(pMap.entries())
      .map(([period, value]) => ({ period, value }))
      .sort((a, b) => comparePeriods(a.period, b.period));
    if (pts.length > 0) {
      series[geo] = pts;
    }
  }

  if (Object.keys(series).length === 0) {
    throw new Error(`OECD CLI returned 0 valid observations for [${iso3Countries.join(', ')}].`);
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'oecd_cli',
    source: def.source,
    datasetCode: def.datasetCode,
    frequency: def.frequency,
    unit: def.unit,
    fetchedAt: new Date().toISOString(),
    series,
  });
}
