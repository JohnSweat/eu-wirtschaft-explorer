import { IndicatorDatasetSchema, type DataPoint, type IndicatorDataset } from '@eu-wirtschaft/core';
import { fetchTextWithRetry, parseCsvRows } from '../fetch-utils.js';

const DESTATIS_BASE = 'https://www-genesis.destatis.de/genesisWS/rest/2020';

/**
 * Wave 2 connector: Destatis GENESIS-Online REST API v5.1.
 * Automatically activates when `DESTATIS_API_TOKEN` (free 32-char token from genesis.destatis.de)
 * is provided via environment variable or GitHub Actions Repository Secret.
 */
export async function fetchDestatisCpiDetail(
  token = process.env.DESTATIS_API_TOKEN
): Promise<IndicatorDataset | null> {
  if (!token || token.trim().length === 0) {
    return null;
  }

  const params = new URLSearchParams({
    name: '61111-0002',
    area: 'all',
    compress: 'false',
    transpose: 'false',
    startyear: '2020',
    format: 'ffcsv',
    language: 'de',
  });

  const url = `${DESTATIS_BASE}/data/tablefile?${params.toString()}`;
  const csv = await fetchTextWithRetry(url, {
    headers: {
      username: token.trim(),
      password: '',
    },
    timeoutMs: 30_000,
    retries: 1,
  });

  const rows = parseCsvRows(csv, ';');
  if (rows.length < 2) return null;

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const yearIdx = headers.findIndex((h) => h.includes('zeit') && !h.includes('code'));
  const monthIdx = headers.findIndex((h) => h.includes('monat') || h.includes('2_variable_attribute_code'));
  const valIdx = headers.findIndex((h) => h === 'value');

  const points: DataPoint[] = [];
  if (yearIdx >= 0 && monthIdx >= 0 && valIdx >= 0) {
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      const year = (cols[yearIdx] ?? '').trim();
      const monthRaw = (cols[monthIdx] ?? '').trim();
      const valRaw = (cols[valIdx] ?? '').trim().replace(',', '.');
      const monthMatch = /MONAT(\d{2})/i.exec(monthRaw);
      const val = Number(valRaw);
      if (/^\d{4}$/.test(year) && monthMatch && Number.isFinite(val)) {
        points.push({ period: `${year}-${monthMatch[1]}`, value: Number(val.toFixed(2)) });
      }
    }
  }

  if (points.length === 0) return null;
  points.sort((a, b) => a.period.localeCompare(b.period));

  return IndicatorDatasetSchema.parse({
    indicatorId: 'destatis_cpi_energy',
    source: 'destatis',
    datasetCode: '61111-0002',
    frequency: 'M',
    unit: 'pct',
    fetchedAt: new Date().toISOString(),
    series: { DE: points },
  });
}
