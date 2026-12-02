import { IndicatorDatasetSchema, type DataPoint, type IndicatorDataset } from '@eu-wirtschaft/core';
import { fetchTextWithRetry, parseCsvRows } from '../fetch-utils.js';

const DESTATIS_BASE = 'https://www-genesis.destatis.de/genesisWS/rest/2020';

/**
 * Pure parser for Destatis GENESIS-Online Flat-File CSV (`ffcsv`, semicolon-delimited).
 * Explicitly selects YoY % change rows (filtering out index level ~120 and MoM % rows)
 * and deduplicates by YYYY-MM period.
 */
export function parseDestatisCpiFfcsv(csvText: string): DataPoint[] {
  const rows = parseCsvRows(csvText, ';');
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const yearIdx = headers.findIndex(
    (h) => h === 'time' || (h.includes('zeit') && !h.includes('code'))
  );
  const monthIdx = headers.findIndex(
    (h) =>
      h.includes('2_variable_attribute_code') ||
      h.includes('monat')
  );
  const varCodeIdx = headers.findIndex((h) => h === 'value_variable_code');
  const varLabelIdx = headers.findIndex((h) => h === 'value_variable_label');
  const valIdx = headers.findIndex((h) => h === 'value');

  if (yearIdx < 0 || monthIdx < 0 || valIdx < 0) return [];

  const byPeriod = new Map<string, number>();

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];

    // If multiple value variables exist in the flat file (index vs YoY % vs MoM %),
    // strictly pick YoY % change (e.g. PREIS1 / "Veränderung zum Vorjahresmonat").
    if (varCodeIdx >= 0 || varLabelIdx >= 0) {
      const varCode = (varCodeIdx >= 0 ? cols[varCodeIdx] : '').trim().toUpperCase();
      const varLabel = (varLabelIdx >= 0 ? cols[varLabelIdx] : '').trim().toLowerCase();
      const isYoY =
        varCode.includes('VJM') ||
        varCode.includes('YOY') ||
        varLabel.includes('vorjahresmonat') ||
        varLabel.includes('previous year');
      const hasVarMetadata = Boolean(varCode || varLabel);
      if (hasVarMetadata && !isYoY) continue;
    }

    const year = (cols[yearIdx] ?? '').trim();
    const monthRaw = (cols[monthIdx] ?? '').trim();
    const valRaw = (cols[valIdx] ?? '').trim().replace(',', '.');
    const monthMatch = /(?:MONAT|M)?(\d{2})$/i.exec(monthRaw);
    const val = Number(valRaw);

    if (/^\d{4}$/.test(year) && monthMatch && Number.isFinite(val)) {
      const mNum = Number(monthMatch[1]);
      if (mNum >= 1 && mNum <= 12) {
        const period = `${year}-${monthMatch[1]}`;
        byPeriod.set(period, Number(val.toFixed(2)));
      }
    }
  }

  return Array.from(byPeriod.entries())
    .map(([period, value]) => ({ period, value }))
    .sort((a, b) => a.period.localeCompare(b.period));
}

/**
 * Wave 2 connector: Destatis GENESIS-Online REST API v5.1 (Table 61111-0002).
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

  const points = parseDestatisCpiFfcsv(csv);
  if (points.length === 0) return null;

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
