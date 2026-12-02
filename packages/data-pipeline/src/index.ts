import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_GITHUB_PAGES_URL,
  DataManifestSchema,
  type DataManifest,
  type IndicatorDataset,
  type RegionalDataset,
  type SourceStatus,
} from '@eu-wirtschaft/core';
import {
  fetchEurostatGdpQuarterly,
  fetchEurostatHicp,
  fetchEurostatNuts2GdpPerCapita,
  fetchEurostatNuts2Unemployment,
  fetchEurostatUnemployment,
} from './connectors/eurostat.js';
import {
  fetchEcbDepositRate,
  fetchEcbEurUsd,
  fetchEcbMroRate,
  fetchEcbSovereignYields10y,
} from './connectors/ecb.js';
import {
  fetchAmecoDebtGdp,
  fetchAmecoFiscalBalance,
  fetchAmecoGdpGrowth,
  fetchAmecoUnemployment,
} from './connectors/ameco.js';
import {
  fetchBundesbankBund10y,
  fetchBundesbankMortgage10y,
} from './connectors/bundesbank.js';
import {
  fetchGiscoEu27CountriesGeoJson,
  fetchGiscoEu27Nuts2GeoJson,
} from './connectors/gisco.js';
import { fetchOecdCli } from './connectors/oecd.js';
import { fetchDestatisCpiDetail } from './connectors/destatis.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, 'apps/web/public/data');

async function writeJson(filePath: string, data: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(data), 'utf-8');
}

function summarizeTimeseries(ds: IndicatorDataset, relFile: string) {
  let latestPeriod: string | null = null;
  let pointCount = 0;
  const geos = Object.keys(ds.series);
  for (const pts of Object.values(ds.series)) {
    pointCount += pts.length;
    const last = pts[pts.length - 1];
    if (last && (!latestPeriod || last.period > latestPeriod)) {
      latestPeriod = last.period;
    }
  }
  return {
    file: relFile,
    kind: 'timeseries' as const,
    source: ds.source,
    fetchedAt: ds.fetchedAt,
    latestPeriod,
    geoCount: geos.length,
    pointCount,
  };
}

function summarizeRegional(ds: RegionalDataset, relFile: string) {
  return {
    file: relFile,
    kind: 'regional' as const,
    source: ds.source,
    fetchedAt: ds.fetchedAt,
    latestPeriod: ds.latestPeriod || null,
    geoCount: ds.regions.length,
    pointCount: ds.regions.length,
  };
}

async function runPipeline(): Promise<void> {
  const args = process.argv.slice(2);
  const includeWave2 = args.includes('--include-wave2');
  const outArgIdx = args.indexOf('--out');
  const outDir = outArgIdx >= 0 && args[outArgIdx + 1] ? path.resolve(args[outArgIdx + 1]) : DEFAULT_OUT_DIR;

  console.log(`[pipeline] Fetching EU Open Data snapshots -> ${outDir}`);
  await mkdir(path.join(outDir, 'indicators'), { recursive: true });
  await mkdir(path.join(outDir, 'geo'), { recursive: true });

  const manifestDatasets: DataManifest['datasets'] = {};
  const sourceCounts = new Map<string, { count: number; lastFetchedAt: string }>();

  const recordSource = (source: string, fetchedAt: string) => {
    const existing = sourceCounts.get(source);
    sourceCounts.set(source, {
      count: (existing?.count ?? 0) + 1,
      lastFetchedAt: fetchedAt,
    });
  };

  // 1. Wave 1 Time-Series Connectors (run in controlled batches for polite rate usage)
  const tsJobs: Array<{ id: string; run: () => Promise<IndicatorDataset> }> = [
    { id: 'hicp_inflation', run: () => fetchEurostatHicp() },
    { id: 'gdp_growth_q', run: () => fetchEurostatGdpQuarterly() },
    { id: 'unemployment_m', run: () => fetchEurostatUnemployment() },
    { id: 'ecb_dfr', run: () => fetchEcbDepositRate() },
    { id: 'ecb_mrr', run: () => fetchEcbMroRate() },
    { id: 'eur_usd', run: () => fetchEcbEurUsd() },
    { id: 'gov_bond_10y', run: () => fetchEcbSovereignYields10y() },
    { id: 'de_mortgage_10y', run: () => fetchBundesbankMortgage10y() },
    { id: 'de_bund_10y', run: () => fetchBundesbankBund10y() },
    { id: 'ameco_gdp_growth', run: () => fetchAmecoGdpGrowth() },
    { id: 'ameco_unemployment', run: () => fetchAmecoUnemployment() },
    { id: 'ameco_debt_gdp', run: () => fetchAmecoDebtGdp() },
    { id: 'ameco_fiscal_balance', run: () => fetchAmecoFiscalBalance() },
  ];

  for (const job of tsJobs) {
    process.stdout.write(`  - fetching ${job.id} ... `);
    const ds = await job.run();
    const relFile = `indicators/${job.id}.json`;
    await writeJson(path.join(outDir, relFile), ds);
    const summary = summarizeTimeseries(ds, relFile);
    manifestDatasets[job.id] = summary;
    recordSource(ds.source, ds.fetchedAt);
    console.log(`ok (${summary.geoCount} geos, ${summary.pointCount} pts, latest ${summary.latestPeriod})`);
  }

  // 2. Wave 1 Regional NUTS-2 Datasets
  const regionalJobs: Array<{ id: string; run: () => Promise<RegionalDataset> }> = [
    { id: 'nuts2_gdp_per_capita', run: () => fetchEurostatNuts2GdpPerCapita() },
    { id: 'nuts2_unemployment', run: () => fetchEurostatNuts2Unemployment() },
  ];

  for (const job of regionalJobs) {
    process.stdout.write(`  - fetching ${job.id} ... `);
    const ds = await job.run();
    const relFile = `indicators/${job.id}.json`;
    await writeJson(path.join(outDir, relFile), ds);
    const summary = summarizeRegional(ds, relFile);
    manifestDatasets[job.id] = summary;
    recordSource(ds.source, ds.fetchedAt);
    console.log(`ok (${summary.geoCount} NUTS-2 regions, latest ${summary.latestPeriod})`);
  }

  // 3. GISCO GeoJSON Geometries (EU-27 NUTS-0 + NUTS-2)
  process.stdout.write('  - fetching GISCO NUTS-0 & NUTS-2 GeoJSON ... ');
  const [eu0Geo, eu2Geo] = await Promise.all([
    fetchGiscoEu27CountriesGeoJson(),
    fetchGiscoEu27Nuts2GeoJson(),
  ]);
  await writeJson(path.join(outDir, 'geo/eu-nuts0.json'), eu0Geo);
  await writeJson(path.join(outDir, 'geo/eu-nuts2.json'), eu2Geo);
  recordSource('eu_vocabularies', new Date().toISOString());
  console.log(`ok (${eu0Geo.features.length} countries, ${eu2Geo.features.length} NUTS-2 polygons)`);

  // 4. Optional Wave 2 Connectors (OECD + Destatis if token present)
  let oecdStatus: SourceStatus = {
    source: 'oecd',
    wave: 2,
    status: 'planned',
    indicatorCount: 0,
    note: {
      de: 'Welle-2-Adapter im Schema bereit (aktivierbar via --include-wave2).',
      en: 'Wave 2 adapter ready in schema (enable via --include-wave2).',
    },
  };
  if (includeWave2) {
    try {
      process.stdout.write('  - fetching oecd_cli (Wave 2) ... ');
      const ds = await fetchOecdCli();
      const relFile = 'indicators/oecd_cli.json';
      await writeJson(path.join(outDir, relFile), ds);
      manifestDatasets.oecd_cli = summarizeTimeseries(ds, relFile);
      oecdStatus = {
        source: 'oecd',
        wave: 2,
        status: 'active',
        indicatorCount: 1,
        lastFetchedAt: ds.fetchedAt,
      };
      console.log('ok');
    } catch (err) {
      console.warn(`skipped (${err instanceof Error ? err.message : String(err)})`);
      oecdStatus.status = 'error';
    }
  }

  let destatisStatus: SourceStatus = {
    source: 'destatis',
    wave: 2,
    status: 'optional_secret',
    indicatorCount: 0,
    note: {
      de: 'Aktiviert sich automatisch mit kostenlosem GitHub Secret DESTATIS_API_TOKEN.',
      en: 'Activates automatically once free GitHub Secret DESTATIS_API_TOKEN is configured.',
    },
  };
  if (process.env.DESTATIS_API_TOKEN) {
    try {
      process.stdout.write('  - fetching destatis_cpi_energy (Wave 2 token) ... ');
      const ds = await fetchDestatisCpiDetail();
      if (ds) {
        const relFile = 'indicators/destatis_cpi_energy.json';
        await writeJson(path.join(outDir, relFile), ds);
        manifestDatasets.destatis_cpi_energy = summarizeTimeseries(ds, relFile);
        destatisStatus = {
          source: 'destatis',
          wave: 2,
          status: 'active',
          indicatorCount: 1,
          lastFetchedAt: ds.fetchedAt,
        };
        console.log('ok');
      } else {
        console.log('skipped (empty response)');
      }
    } catch (err) {
      console.warn(`skipped (${err instanceof Error ? err.message : String(err)})`);
      destatisStatus.status = 'error';
    }
  }

  const wave1Sources: Array<SourceStatus['source']> = [
    'eurostat',
    'ecb',
    'ameco',
    'bundesbank',
    'eu_vocabularies',
  ];

  const sources: SourceStatus[] = [
    ...wave1Sources.map((src) => ({
      source: src,
      wave: 1 as const,
      status: 'active' as const,
      indicatorCount: sourceCounts.get(src)?.count ?? 0,
      lastFetchedAt: sourceCounts.get(src)?.lastFetchedAt,
    })),
    oecdStatus,
    destatisStatus,
  ];

  const manifest: DataManifest = DataManifestSchema.parse({
    schemaVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    basePagesUrl: DEFAULT_GITHUB_PAGES_URL,
    datasets: manifestDatasets,
    sources,
  });

  await writeJson(path.join(outDir, 'manifest.json'), manifest);
  console.log(`[pipeline] Done! Wrote manifest.json with ${Object.keys(manifestDatasets).length} datasets.`);
}

// Only execute CLI when invoked directly (not when imported by MCP server via ./live)
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runPipeline().catch((err) => {
    console.error('[pipeline] Fatal error:', err);
    process.exitCode = 1;
  });
}

export { runPipeline };
export * from './live.js';
