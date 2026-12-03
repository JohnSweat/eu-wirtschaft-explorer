import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_GITHUB_PAGES_URL,
  DataManifestSchema,
  IndicatorDatasetSchema,
  RegionalDatasetSchema,
  type DataPoint,
  type IndicatorDataset,
  type RegionalDataset,
} from '@eu-wirtschaft/core';

function monthlySeries(
  startYear: number,
  months: number,
  fn: (idx: number, period: string) => number,
  lastStatus?: string
): DataPoint[] {
  const out: DataPoint[] = [];
  for (let i = 0; i < months; i++) {
    const y = startYear + Math.floor(i / 12);
    const m = (i % 12) + 1;
    const period = `${y}-${String(m).padStart(2, '0')}`;
    out.push({
      period,
      value: Number(fn(i, period).toFixed(2)),
      ...(lastStatus && i === months - 1 ? { status: lastStatus } : {}),
    });
  }
  return out;
}

function quarterlySeries(
  startYear: number,
  quarters: number,
  fn: (idx: number) => number
): DataPoint[] {
  const out: DataPoint[] = [];
  for (let i = 0; i < quarters; i++) {
    const y = startYear + Math.floor(i / 4);
    const q = (i % 4) + 1;
    out.push({ period: `${y}-Q${q}`, value: Number(fn(i).toFixed(2)) });
  }
  return out;
}

const FIXED_TS = '2026-12-03T12:00:00.000Z';

/**
 * Creates a self-contained, hermetic fixture directory so MCP tests never depend on live
 * snapshots, external APIs, current wall-clock year, or DESTATIS_API_TOKEN (ARCH-01 / MCP-06).
 */
export async function createHermeticFixtureDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'eu-wirtschaft-mcp-fixtures-'));
  await mkdir(path.join(dir, 'indicators'), { recursive: true });

  const tsDatasets: IndicatorDataset[] = [
    IndicatorDatasetSchema.parse({
      indicatorId: 'hicp_inflation',
      source: 'eurostat',
      datasetCode: 'prc_hicp_minr',
      frequency: 'M',
      unit: 'pct',
      fetchedAt: FIXED_TS,
      series: {
        DE: monthlySeries(2022, 59, (i) => Math.max(1.8, 9.5 - i * 0.12), 'e'),
        AT: monthlySeries(2022, 59, (i) => Math.max(2.3, 10.2 - i * 0.12), 'e'),
        EA21: monthlySeries(2022, 59, (i) => Math.max(2.0, 9.8 - i * 0.12), 'e'),
        PL: monthlySeries(2022, 59, (i) => Math.max(2.9, 14.0 - i * 0.18)),
        HR: monthlySeries(2022, 59, (i) => Math.max(3.1, 11.5 - i * 0.13), 'e'),
      },
    }),
    IndicatorDatasetSchema.parse({
      indicatorId: 'hicp_core',
      source: 'eurostat',
      datasetCode: 'prc_hicp_minr (TOT_X_NRG_FOOD)',
      frequency: 'M',
      unit: 'pct',
      fetchedAt: FIXED_TS,
      series: {
        DE: monthlySeries(2024, 35, (i) => 3.2 - i * 0.03, 'e'),
        EA21: monthlySeries(2024, 35, (i) => 2.9 - i * 0.025, 'e'),
      },
    }),
    IndicatorDatasetSchema.parse({
      indicatorId: 'ecb_dfr',
      source: 'ecb',
      datasetCode: 'FM/B.U2.EUR.4F.KR.DFR.LEV',
      frequency: 'M',
      unit: 'pct',
      fetchedAt: FIXED_TS,
      series: {
        EA21: monthlySeries(2022, 60, (i) => (i < 12 ? 1.5 : i < 30 ? 4.0 : 2.0), 'p'),
      },
    }),
    IndicatorDatasetSchema.parse({
      indicatorId: 'gdp_growth_q',
      source: 'eurostat',
      datasetCode: 'namq_10_gdp',
      frequency: 'Q',
      unit: 'pct',
      fetchedAt: FIXED_TS,
      series: {
        DE: quarterlySeries(2022, 19, (i) => -0.4 + i * 0.12),
        EA21: quarterlySeries(2022, 19, (i) => 0.3 + i * 0.08),
      },
    }),
    IndicatorDatasetSchema.parse({
      indicatorId: 'de_mortgage_10y',
      source: 'bundesbank',
      datasetCode: 'BBIM1/M.DE.B.A2C.P.R.A.2250.EUR.N',
      frequency: 'M',
      unit: 'pct',
      fetchedAt: FIXED_TS,
      series: {
        DE: monthlySeries(2024, 34, (i) => 3.3 + Math.sin(i / 4) * 0.35),
      },
    }),
    IndicatorDatasetSchema.parse({
      indicatorId: 'de_bund_10y',
      source: 'bundesbank',
      datasetCode: 'BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R10XX.R.A.A._Z._Z.A',
      frequency: 'M',
      unit: 'pct',
      fetchedAt: FIXED_TS,
      series: {
        DE: monthlySeries(2024, 34, (i) => 2.2 + Math.sin(i / 4) * 0.3),
      },
    }),
    IndicatorDatasetSchema.parse({
      indicatorId: 'ameco_debt_gdp',
      source: 'ameco',
      datasetCode: 'AME/A.{geo}.1.0.319.0.UDGGL',
      frequency: 'A',
      unit: 'pct_gdp',
      fetchedAt: FIXED_TS,
      forecastStartPeriod: '2026',
      series: {
        DE: [
          { period: '2023', value: 62.7 },
          { period: '2024', value: 62.5 },
          { period: '2025', value: 63.0 },
          { period: '2026', value: 64.1, isForecast: true },
          { period: '2027', value: 65.2, isForecast: true },
          { period: '2028', value: 66.0, isForecast: true },
        ],
        EA21: [
          { period: '2023', value: 88.6 },
          { period: '2024', value: 88.2 },
          { period: '2025', value: 88.5 },
          { period: '2026', value: 89.0, isForecast: true },
          { period: '2028', value: 90.1, isForecast: true },
        ],
      },
    }),
    IndicatorDatasetSchema.parse({
      indicatorId: 'ameco_fiscal_balance',
      source: 'ameco',
      datasetCode: 'AME/A.{geo}.1.0.319.0.UBLGE',
      frequency: 'A',
      unit: 'pct_gdp',
      fetchedAt: FIXED_TS,
      forecastStartPeriod: '2026',
      series: {
        DE: [
          { period: '2023', value: -2.5 },
          { period: '2024', value: -2.6 },
          { period: '2025', value: -2.8 },
          { period: '2026', value: -3.2, isForecast: true },
          { period: '2027', value: -3.4, isForecast: true },
          { period: '2028', value: -3.1, isForecast: true },
        ],
        EA21: [
          { period: '2023', value: -3.5 },
          { period: '2024', value: -3.1 },
          { period: '2025', value: -3.2 },
          { period: '2026', value: -3.3, isForecast: true },
          { period: '2028', value: -3.1, isForecast: true },
        ],
      },
    }),
    IndicatorDatasetSchema.parse({
      indicatorId: 'oecd_cli',
      source: 'oecd',
      datasetCode: 'OECD.SDD.STES,DSD_STES@DF_CLI',
      frequency: 'M',
      unit: 'index',
      fetchedAt: FIXED_TS,
      series: {
        DE: monthlySeries(2022, 58, (i) => 99.1 + i * 0.03),
        US: monthlySeries(2022, 58, (i) => 99.8 + i * 0.02),
        GB: monthlySeries(2022, 58, (i) => 99.3 + i * 0.025),
        JP: monthlySeries(2022, 58, (i) => 100.1 + i * 0.01),
        G7: monthlySeries(2022, 58, (i) => 99.7 + i * 0.02),
      },
    }),
  ];

  const regionalDatasets: RegionalDataset[] = [
    RegionalDatasetSchema.parse({
      indicatorId: 'nuts2_gdp_per_capita',
      source: 'eurostat',
      datasetCode: 'nama_10r_2gdp',
      unit: 'eur_hab',
      fetchedAt: FIXED_TS,
      latestPeriod: '2024',
      regions: [
        { nutsId: 'DE60', countryCode: 'DE', name: 'Hamburg', period: '2024', value: 78500, history: [{ period: '2024', value: 78500 }] },
        { nutsId: 'DE21', countryCode: 'DE', name: 'Oberbayern (München)', period: '2024', value: 72100, history: [{ period: '2024', value: 72100 }] },
        { nutsId: 'AT13', countryCode: 'AT', name: 'Wien', period: '2024', value: 60200, history: [{ period: '2024', value: 60200 }] },
        { nutsId: 'FR10', countryCode: 'FR', name: 'Île-de-France', period: '2024', value: 71000, history: [{ period: '2024', value: 71000 }] },
      ],
    }),
  ];

  const datasetsManifest: Record<string, {
    file: string;
    kind: 'timeseries' | 'regional';
    source: IndicatorDataset['source'];
    fetchedAt: string;
    latestPeriod: string | null;
    geoCount: number;
    pointCount: number;
  }> = {};

  for (const ds of tsDatasets) {
    const rel = `indicators/${ds.indicatorId}.json`;
    await writeFile(path.join(dir, rel), JSON.stringify(ds), 'utf-8');
    const geos = Object.keys(ds.series);
    const pointCount = Object.values(ds.series).reduce((s, a) => s + a.length, 0);
    const latest = Object.values(ds.series)
      .map((a) => a[a.length - 1]?.period ?? '')
      .sort()
      .pop() ?? null;
    datasetsManifest[ds.indicatorId] = {
      file: rel,
      kind: 'timeseries',
      source: ds.source,
      fetchedAt: ds.fetchedAt,
      latestPeriod: latest,
      geoCount: geos.length,
      pointCount,
    };
  }

  for (const reg of regionalDatasets) {
    const rel = `indicators/${reg.indicatorId}.json`;
    await writeFile(path.join(dir, rel), JSON.stringify(reg), 'utf-8');
    datasetsManifest[reg.indicatorId] = {
      file: rel,
      kind: 'regional',
      source: reg.source,
      fetchedAt: reg.fetchedAt,
      latestPeriod: reg.latestPeriod,
      geoCount: reg.regions.length,
      pointCount: reg.regions.length,
    };
  }

  const manifest = DataManifestSchema.parse({
    schemaVersion: '1.0.0',
    generatedAt: FIXED_TS,
    basePagesUrl: DEFAULT_GITHUB_PAGES_URL,
    datasets: datasetsManifest,
    sources: [
      { source: 'eurostat', wave: 1, status: 'active', indicatorCount: 4, lastFetchedAt: FIXED_TS },
      { source: 'ecb', wave: 1, status: 'active', indicatorCount: 1, lastFetchedAt: FIXED_TS },
      { source: 'ameco', wave: 1, status: 'active', indicatorCount: 2, lastFetchedAt: FIXED_TS },
      { source: 'bundesbank', wave: 1, status: 'active', indicatorCount: 2, lastFetchedAt: FIXED_TS },
      { source: 'eu_vocabularies', wave: 1, status: 'active', indicatorCount: 1, lastFetchedAt: FIXED_TS },
      { source: 'oecd', wave: 2, status: 'active', indicatorCount: 1, lastFetchedAt: FIXED_TS },
      { source: 'destatis', wave: 2, status: 'optional_secret', indicatorCount: 0 },
    ],
  });

  await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest), 'utf-8');
  return dir;
}
