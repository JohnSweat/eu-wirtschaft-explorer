import {
  IndicatorDatasetSchema,
  normalizeGeoCode,
  toAmecoGeo,
  type DataPoint,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import {
  fetchTextWithRetry,
  normalizeToMonthlyPeriod,
  parseSdmxCsv,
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
  sinceMonth = '2015-01'
): Promise<IndicatorDataset> {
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
  const geoExpr = iso3Countries.join('+');
  const url = `${OECD_BASE}/OECD.SDD.STES,DSD_STES@DF_CLI,/${geoExpr}.M.LI...AA...H?startPeriod=${safeSince}&dimensionAtObservation=AllDimensions`;
  const csv = await fetchTextWithRetry(url, {
    headers: {
      Accept: 'application/vnd.sdmx.data+csv;version=1.0.0',
      'Accept-Language': 'en',
    },
    timeoutMs: 30_000,
    retries: 2,
  });
  const records = parseSdmxCsv(csv);

  const byGeoPeriod = new Map<string, Map<string, number>>();
  for (const row of records) {
    const rawGeo = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const val = Number(row.OBS_VALUE);
    if (!rawGeo || !period || !Number.isFinite(val)) continue;
    const geo = normalizeGeoCode(rawGeo);
    let pMap = byGeoPeriod.get(geo);
    if (!pMap) {
      pMap = new Map();
      byGeoPeriod.set(geo, pMap);
    }
    pMap.set(period, Number(val.toFixed(2)));
  }

  const series: Record<string, DataPoint[]> = {};
  for (const [geo, pMap] of byGeoPeriod.entries()) {
    series[geo] = Array.from(pMap.entries())
      .map(([period, value]) => ({ period, value }))
      .sort((a, b) => a.period.localeCompare(b.period));
  }

  if (Object.keys(series).length === 0) {
    throw new Error(`OECD CLI returned 0 valid observations for [${iso3Countries.join(', ')}].`);
  }

  return IndicatorDatasetSchema.parse({
    indicatorId: 'oecd_cli',
    source: 'oecd',
    datasetCode: 'OECD.SDD.STES,DSD_STES@DF_CLI',
    frequency: 'M',
    unit: 'index',
    fetchedAt: new Date().toISOString(),
    series,
  });
}
