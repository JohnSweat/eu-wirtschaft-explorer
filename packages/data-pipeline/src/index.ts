import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_GITHUB_PAGES_URL,
  DataManifestSchema,
  IndicatorDatasetSchema,
  RegionalDatasetSchema,
  comparePeriods,
  datasetFilePath,
  type DataManifest,
  type DataSourceId,
  type IndicatorDataset,
  type RegionalDataset,
  type SourceStatus,
} from '@eu-wirtschaft/core';
import {
  assertPlausibleRegionalSnapshot,
  assertPlausibleTimeseriesSnapshot,
} from './fetch-utils.js';
import {
  fetchGiscoEu27CountriesGeoJson,
  fetchGiscoEu27Nuts2GeoJson,
  type GeoJsonFeatureCollection,
} from './connectors/gisco.js';
import {
  REGIONAL_CONNECTORS,
  TIMESERIES_CONNECTORS,
} from './registry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, 'apps/web/public/data');

/**
 * Produces human-diffable yet compact JSON: metadata indented, one geo/region entry per line
 * so Git diffs clearly show exactly which country/month changed (SEC-07 / DATA-11 / ARCH-03).
 */
export function formatDiffFriendlyTimeseries(ds: IndicatorDataset): string {
  const lines: string[] = ['{'];
  lines.push(`  "indicatorId": ${JSON.stringify(ds.indicatorId)},`);
  lines.push(`  "source": ${JSON.stringify(ds.source)},`);
  lines.push(`  "datasetCode": ${JSON.stringify(ds.datasetCode)},`);
  lines.push(`  "frequency": ${JSON.stringify(ds.frequency)},`);
  lines.push(`  "unit": ${JSON.stringify(ds.unit)},`);
  lines.push(`  "fetchedAt": ${JSON.stringify(ds.fetchedAt)},`);
  if (ds.sourceUpdatedAt !== undefined) {
    lines.push(`  "sourceUpdatedAt": ${JSON.stringify(ds.sourceUpdatedAt)},`);
  }
  if (ds.forecastStartPeriod !== undefined) {
    lines.push(`  "forecastStartPeriod": ${JSON.stringify(ds.forecastStartPeriod)},`);
  }
  lines.push('  "series": {');
  const geos = Object.keys(ds.series).sort();
  geos.forEach((geo, idx) => {
    const comma = idx < geos.length - 1 ? ',' : '';
    lines.push(`    ${JSON.stringify(geo)}: ${JSON.stringify(ds.series[geo])}${comma}`);
  });
  lines.push('  }');
  lines.push('}\n');
  return lines.join('\n');
}

export function formatDiffFriendlyRegional(ds: RegionalDataset): string {
  const lines: string[] = ['{'];
  lines.push(`  "indicatorId": ${JSON.stringify(ds.indicatorId)},`);
  lines.push(`  "source": ${JSON.stringify(ds.source)},`);
  lines.push(`  "datasetCode": ${JSON.stringify(ds.datasetCode)},`);
  lines.push(`  "unit": ${JSON.stringify(ds.unit)},`);
  lines.push(`  "fetchedAt": ${JSON.stringify(ds.fetchedAt)},`);
  lines.push(`  "latestPeriod": ${JSON.stringify(ds.latestPeriod)},`);
  lines.push('  "regions": [');
  ds.regions.forEach((reg, idx) => {
    const comma = idx < ds.regions.length - 1 ? ',' : '';
    lines.push(`    ${JSON.stringify(reg)}${comma}`);
  });
  lines.push('  ]');
  lines.push('}\n');
  return lines.join('\n');
}

export function formatDiffFriendlyGeoJson(fc: GeoJsonFeatureCollection): string {
  const lines: string[] = ['{', '  "type": "FeatureCollection",', '  "features": ['];
  fc.features.forEach((f, idx) => {
    const comma = idx < fc.features.length - 1 ? ',' : '';
    lines.push(`    ${JSON.stringify(f)}${comma}`);
  });
  lines.push('  ]', '}\n');
  return lines.join('\n');
}

function stripTimeseriesVolatile(ds: IndicatorDataset): string {
  const { fetchedAt: _f, ...rest } = ds;
  const sortedSeries: Record<string, unknown> = {};
  for (const key of Object.keys(rest.series).sort()) {
    sortedSeries[key] = rest.series[key];
  }
  return JSON.stringify({ ...rest, series: sortedSeries });
}

function stripRegionalVolatile(ds: RegionalDataset): string {
  const { fetchedAt: _f, ...rest } = ds;
  return JSON.stringify(rest);
}

async function readExistingTimeseries(filePath: string): Promise<IndicatorDataset | null> {
  try {
    const raw = await readFile(filePath, 'utf-8');
    return IndicatorDatasetSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function readExistingRegional(filePath: string): Promise<RegionalDataset | null> {
  try {
    const raw = await readFile(filePath, 'utf-8');
    return RegionalDatasetSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function readExistingManifest(filePath: string): Promise<DataManifest | null> {
  try {
    const raw = await readFile(filePath, 'utf-8');
    return DataManifestSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function writeTextIfDifferent(filePath: string, content: string): Promise<boolean> {
  await mkdir(path.dirname(filePath), { recursive: true });
  try {
    const existing = await readFile(filePath, 'utf-8');
    if (existing === content) return false;
  } catch {
    // file does not exist yet
  }
  await writeFile(filePath, content, 'utf-8');
  return true;
}

function summarizeTimeseries(ds: IndicatorDataset, relFile: string) {
  let latestPeriod: string | null = null;
  let pointCount = 0;
  const geos = Object.keys(ds.series);
  for (const pts of Object.values(ds.series)) {
    pointCount += pts.length;
    const last = pts[pts.length - 1];
    if (last && (!latestPeriod || comparePeriods(last.period, latestPeriod) > 0)) {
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
  const skipOecd = args.includes('--skip-oecd');
  const outArgIdx = args.indexOf('--out');
  const outDir =
    outArgIdx >= 0 && args[outArgIdx + 1]
      ? path.resolve(args[outArgIdx + 1])
      : DEFAULT_OUT_DIR;

  console.log(`[pipeline] Fetching EU Open Data snapshots -> ${outDir}`);
  await mkdir(path.join(outDir, 'indicators'), { recursive: true });
  await mkdir(path.join(outDir, 'geo'), { recursive: true });

  const manifestDatasets: DataManifest['datasets'] = {};
  const sourceStats = new Map<
    DataSourceId,
    { count: number; lastFetchedAt: string; hadFallback: boolean }
  >();

  const recordSource = (source: DataSourceId, fetchedAt: string, hadFallback = false) => {
    const existing = sourceStats.get(source);
    const newerTs =
      !existing || fetchedAt > existing.lastFetchedAt ? fetchedAt : existing.lastFetchedAt;
    sourceStats.set(source, {
      count: (existing?.count ?? 0) + 1,
      lastFetchedAt: newerTs,
      hadFallback: Boolean(existing?.hadFallback || hadFallback),
    });
  };

  let changedFiles = 0;

  // 1. Core time-series datasets (Eurostat incl. hicp_neig, ECB, Bundesbank, AMECO)
  const coreConnectors = TIMESERIES_CONNECTORS.filter((c) => c.tier === 'core');
  for (const connector of coreConnectors) {
    const relFile = datasetFilePath(connector.id);
    const fullPath = path.join(outDir, relFile);
    const prev = await readExistingTimeseries(fullPath);

    process.stdout.write(`  - fetching ${connector.id} ... `);
    try {
      const fresh = await connector.fetch();
      if (!fresh) throw new Error(`Connector ${connector.id} returned null`);
      assertPlausibleTimeseriesSnapshot(fresh, prev);

      let effective = fresh;
      if (prev && stripTimeseriesVolatile(fresh) === stripTimeseriesVolatile(prev)) {
        effective = { ...fresh, fetchedAt: prev.fetchedAt };
      }
      const wrote = await writeTextIfDifferent(fullPath, formatDiffFriendlyTimeseries(effective));
      if (wrote) changedFiles++;
      const summary = summarizeTimeseries(effective, relFile);
      manifestDatasets[connector.id] = summary;
      recordSource(effective.source, effective.fetchedAt, false);
      console.log(
        `${wrote ? 'updated' : 'unchanged'} (${summary.geoCount} geos, ${summary.pointCount} pts, latest ${summary.latestPeriod})`
      );
    } catch (err) {
      if (prev) {
        const summary = summarizeTimeseries(prev, relFile);
        manifestDatasets[connector.id] = summary;
        recordSource(prev.source, prev.fetchedAt, true);
        console.warn(
          `upstream error (${err instanceof Error ? err.message : String(err)}) -> retained prior snapshot`
        );
      } else {
        throw err;
      }
    }
  }

  // 2. Regional NUTS-2 datasets (Eurostat NUTS-2024)
  for (const connector of REGIONAL_CONNECTORS) {
    const relFile = datasetFilePath(connector.id);
    const fullPath = path.join(outDir, relFile);
    const prev = await readExistingRegional(fullPath);

    process.stdout.write(`  - fetching ${connector.id} ... `);
    try {
      const fresh = await connector.fetch();
      assertPlausibleRegionalSnapshot(fresh, prev);

      let effective = fresh;
      if (prev && stripRegionalVolatile(fresh) === stripRegionalVolatile(prev)) {
        effective = { ...fresh, fetchedAt: prev.fetchedAt };
      }
      const wrote = await writeTextIfDifferent(fullPath, formatDiffFriendlyRegional(effective));
      if (wrote) changedFiles++;
      const summary = summarizeRegional(effective, relFile);
      manifestDatasets[connector.id] = summary;
      recordSource(effective.source, effective.fetchedAt, false);
      console.log(
        `${wrote ? 'updated' : 'unchanged'} (${summary.geoCount} NUTS-2 regions, latest ${summary.latestPeriod})`
      );
    } catch (err) {
      if (prev) {
        const summary = summarizeRegional(prev, relFile);
        manifestDatasets[connector.id] = summary;
        recordSource(prev.source, prev.fetchedAt, true);
        console.warn(
          `upstream error (${err instanceof Error ? err.message : String(err)}) -> retained prior snapshot`
        );
      } else {
        throw err;
      }
    }
  }

  // 3. GISCO GeoJSON Geometries (EU-27 NUTS-0 + NUTS-2 2024)
  const eu0Path = path.join(outDir, 'geo/eu-nuts0.json');
  const eu2Path = path.join(outDir, 'geo/eu-nuts2.json');
  const prevManifest = await readExistingManifest(path.join(outDir, 'manifest.json'));
  const prevGiscoTs =
    prevManifest?.sources.find((s) => s.source === 'eu_vocabularies')?.lastFetchedAt ??
    new Date().toISOString();

  process.stdout.write('  - fetching GISCO NUTS-0 & NUTS-2 (2024) GeoJSON ... ');
  try {
    const [eu0Geo, eu2Geo] = await Promise.all([
      fetchGiscoEu27CountriesGeoJson(),
      fetchGiscoEu27Nuts2GeoJson(),
    ]);
    const wrote0 = await writeTextIfDifferent(eu0Path, formatDiffFriendlyGeoJson(eu0Geo));
    const wrote2 = await writeTextIfDifferent(eu2Path, formatDiffFriendlyGeoJson(eu2Geo));
    if (wrote0) changedFiles++;
    if (wrote2) changedFiles++;
    recordSource(
      'eu_vocabularies',
      wrote0 || wrote2 ? new Date().toISOString() : prevGiscoTs,
      false
    );
    console.log(
      `${wrote0 || wrote2 ? 'updated' : 'unchanged'} (${eu0Geo.features.length} countries, ${eu2Geo.features.length} NUTS-2 polygons)`
    );
  } catch (err) {
    try {
      await Promise.all([readFile(eu0Path, 'utf-8'), readFile(eu2Path, 'utf-8')]);
      recordSource('eu_vocabularies', prevGiscoTs, true);
      console.warn(
        `upstream error (${err instanceof Error ? err.message : String(err)}) -> retained prior GeoJSON`
      );
    } catch {
      throw err;
    }
  }

  // 4. OECD SDMX Composite Leading Indicator (preserves prior snapshot on --skip-oecd or error, DATA-10)
  let oecdStatus: SourceStatus = {
    source: 'oecd',
    wave: 2,
    status: 'planned',
    indicatorCount: 0,
  };
  const oecdRel = datasetFilePath('oecd_cli');
  const oecdPath = path.join(outDir, oecdRel);
  const prevOecd = await readExistingTimeseries(oecdPath);
  const oecdConnector = TIMESERIES_CONNECTORS.find((c) => c.id === 'oecd_cli')!;

  if (skipOecd) {
    if (prevOecd) {
      manifestDatasets.oecd_cli = summarizeTimeseries(prevOecd, oecdRel);
      oecdStatus = {
        source: 'oecd',
        wave: 2,
        status: 'active',
        indicatorCount: 1,
        lastFetchedAt: prevOecd.fetchedAt,
        note: {
          de: 'Vorheriger OECD-Snapshot beibehalten (--skip-oecd).',
          en: 'Retained prior OECD snapshot (--skip-oecd).',
        },
      };
      console.log('  - oecd_cli skipped (--skip-oecd) -> preserved prior snapshot');
    }
  } else {
    try {
      process.stdout.write('  - fetching oecd_cli (OECD SDMX) ... ');
      const fresh = await oecdConnector.fetch();
      if (!fresh) throw new Error('OECD CLI returned null');
      assertPlausibleTimeseriesSnapshot(fresh, prevOecd);

      let effective = fresh;
      if (prevOecd && stripTimeseriesVolatile(fresh) === stripTimeseriesVolatile(prevOecd)) {
        effective = { ...fresh, fetchedAt: prevOecd.fetchedAt };
      }
      const wrote = await writeTextIfDifferent(oecdPath, formatDiffFriendlyTimeseries(effective));
      if (wrote) changedFiles++;
      const summary = summarizeTimeseries(effective, oecdRel);
      manifestDatasets.oecd_cli = summary;
      oecdStatus = {
        source: 'oecd',
        wave: 2,
        status: 'active',
        indicatorCount: 1,
        lastFetchedAt: effective.fetchedAt,
      };
      console.log(
        `${wrote ? 'updated' : 'unchanged'} (${summary.geoCount} geos, ${summary.pointCount} pts, latest ${summary.latestPeriod})`
      );
    } catch (err) {
      if (prevOecd) {
        manifestDatasets.oecd_cli = summarizeTimeseries(prevOecd, oecdRel);
        oecdStatus = {
          source: 'oecd',
          wave: 2,
          status: 'stale',
          indicatorCount: 1,
          lastFetchedAt: prevOecd.fetchedAt,
          note: {
            de: 'Vorheriger OECD-Snapshot beibehalten (temporärer Upstream-Fehler).',
            en: 'Retained prior OECD snapshot (temporary upstream error).',
          },
        };
        console.warn(`upstream error -> retained prior OECD snapshot`);
      } else {
        console.warn(`skipped (${err instanceof Error ? err.message : String(err)})`);
        oecdStatus.status = 'error';
      }
    }
  }

  // 5. Optional Destatis GENESIS v5.1 (activates automatically when DESTATIS_API_TOKEN secret is set)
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
  const destatisRel = datasetFilePath('destatis_cpi');
  const destatisPath = path.join(outDir, destatisRel);
  const prevDestatis = await readExistingTimeseries(destatisPath);
  const destatisConnector = TIMESERIES_CONNECTORS.find((c) => c.id === 'destatis_cpi')!;

  if (process.env.DESTATIS_API_TOKEN) {
    try {
      process.stdout.write('  - fetching destatis_cpi (GENESIS v5.1 POST) ... ');
      const fresh = await destatisConnector.fetch();
      if (!fresh) throw new Error('Destatis returned null');
      assertPlausibleTimeseriesSnapshot(fresh, prevDestatis);

      let effective = fresh;
      if (prevDestatis && stripTimeseriesVolatile(fresh) === stripTimeseriesVolatile(prevDestatis)) {
        effective = { ...fresh, fetchedAt: prevDestatis.fetchedAt };
      }
      const wrote = await writeTextIfDifferent(
        destatisPath,
        formatDiffFriendlyTimeseries(effective)
      );
      if (wrote) changedFiles++;
      const summary = summarizeTimeseries(effective, destatisRel);
      manifestDatasets.destatis_cpi = summary;
      destatisStatus = {
        source: 'destatis',
        wave: 2,
        status: 'active',
        indicatorCount: 1,
        lastFetchedAt: effective.fetchedAt,
      };
      console.log(
        `${wrote ? 'updated' : 'unchanged'} (${summary.pointCount} pts, latest ${summary.latestPeriod})`
      );
    } catch (err) {
      if (prevDestatis) {
        manifestDatasets.destatis_cpi = summarizeTimeseries(prevDestatis, destatisRel);
        destatisStatus = {
          source: 'destatis',
          wave: 2,
          status: 'stale',
          indicatorCount: 1,
          lastFetchedAt: prevDestatis.fetchedAt,
          note: {
            de: 'Vorheriger Destatis-Snapshot beibehalten (temporärer Upstream-Fehler).',
            en: 'Retained prior Destatis snapshot (temporary upstream error).',
          },
        };
        console.warn(`upstream error -> retained prior Destatis snapshot`);
      } else {
        console.warn(`skipped (${err instanceof Error ? err.message : String(err)})`);
        destatisStatus.status = 'error';
      }
    }
  } else if (prevDestatis) {
    // Preserve existing snapshot if token is omitted in a local run
    manifestDatasets.destatis_cpi = summarizeTimeseries(prevDestatis, destatisRel);
    destatisStatus = {
      source: 'destatis',
      wave: 2,
      status: 'active',
      indicatorCount: 1,
      lastFetchedAt: prevDestatis.fetchedAt,
    };
  }

  const wave1Sources: DataSourceId[] = [
    'eurostat',
    'ecb',
    'ameco',
    'bundesbank',
    'eu_vocabularies',
  ];

  const sources: SourceStatus[] = [
    ...wave1Sources.map((src) => {
      const st = sourceStats.get(src);
      return {
        source: src,
        wave: 1 as const,
        status: st?.hadFallback ? ('stale' as const) : ('active' as const),
        indicatorCount: st?.count ?? 0,
        lastFetchedAt: st?.lastFetchedAt,
        ...(st?.hadFallback
          ? {
              note: {
                de: 'Einzelne Zeitreihen nutzten beim letzten Lauf den vorherigen Snapshot.',
                en: 'One or more series retained the previous snapshot on the latest run.',
              },
            }
          : {}),
      };
    }),
    oecdStatus,
    destatisStatus,
  ];

  const sortedManifestDatasets: DataManifest['datasets'] = {};
  for (const key of Object.keys(manifestDatasets).sort()) {
    sortedManifestDatasets[key] = manifestDatasets[key];
  }

  const manifestSemanticallySame =
    prevManifest !== null &&
    JSON.stringify({ datasets: prevManifest.datasets, sources: prevManifest.sources }) ===
      JSON.stringify({ datasets: sortedManifestDatasets, sources });

  const manifest: DataManifest = DataManifestSchema.parse({
    schemaVersion: '1.0.0',
    generatedAt: manifestSemanticallySame
      ? prevManifest!.generatedAt
      : new Date().toISOString(),
    basePagesUrl: DEFAULT_GITHUB_PAGES_URL,
    datasets: sortedManifestDatasets,
    sources,
  });

  const manifestPath = path.join(outDir, 'manifest.json');
  const wroteManifest = await writeTextIfDifferent(
    manifestPath,
    `${JSON.stringify(manifest, null, 2)}\n`
  );
  if (wroteManifest) changedFiles++;

  console.log(
    `[pipeline] Done! ${Object.keys(sortedManifestDatasets).length} datasets tracked (${changedFiles} files changed).`
  );
}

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
