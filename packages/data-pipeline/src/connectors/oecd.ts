import {
  IndicatorDatasetSchema,
  normalizeGeoCode,
  type DataPoint,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import { fetchTextWithRetry, parseSdmxCsv } from '../fetch-utils.js';

const OECD_BASE = 'https://sdmx.oecd.org/public/rest/data';

/**
 * Wave 2 connector: OECD Composite Leading Indicator (CLI, amplitude adjusted, 100 = long-term trend).
 * Activated when running the pipeline with `--include-wave2` (kept optional in Wave 1 due to OECD IP rate limits).
 */
export async function fetchOecdCli(
  iso3Countries: readonly string[] = ['DEU', 'FRA', 'ITA', 'ESP', 'AUT', 'NLD', 'POL', 'USA', 'GBR', 'JPN'],
  sinceMonth = '2015-01'
): Promise<IndicatorDataset> {
  const geoExpr = iso3Countries.join('+');
  const url = `${OECD_BASE}/OECD.SDD.STES,DSD_STES@DF_CLI,4.1/${geoExpr}.M.LI...AA...H?startPeriod=${sinceMonth}&dimensionAtObservation=AllDimensions&format=csvfilewithlabels`;
  const csv = await fetchTextWithRetry(url, { timeoutMs: 30_000, retries: 1 });
  const records = parseSdmxCsv(csv);

  const series: Record<string, DataPoint[]> = {};
  for (const row of records) {
    const rawGeo = row.REF_AREA;
    const period = row.TIME_PERIOD;
    const val = Number(row.OBS_VALUE);
    if (!rawGeo || !period || !Number.isFinite(val)) continue;
    const geo = normalizeGeoCode(rawGeo);
    if (!series[geo]) series[geo] = [];
    series[geo].push({ period, value: Number(val.toFixed(2)) });
  }

  for (const pts of Object.values(series)) {
    pts.sort((a, b) => a.period.localeCompare(b.period));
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
