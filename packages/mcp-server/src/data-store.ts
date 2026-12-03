import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_GITHUB_PAGES_URL,
  DataManifestSchema,
  INDICATOR_MAP,
  IndicatorDatasetSchema,
  RegionalDatasetSchema,
  comparePeriods,
  datasetFilePath,
  getGeoEntity,
  resolveIndicatorId,
  type DataManifest,
  type DataSourceId,
  type IndicatorDataset,
  type RegionalDataset,
} from '@eu-wirtschaft/core';
import {
  fetchIndicatorLive,
  fetchRegionalLive,
  type FetchOptions,
  type LiveFetchRequestOptions,
} from '@eu-wirtschaft/data-pipeline/live';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR =
  process.env.EU_WIRTSCHAFT_DATA_DIR ??
  path.resolve(__dirname, '../../../apps/web/public/data');

const SAFE_INDICATOR_ID = /^[a-z0-9_]+$/;

/** Fast interactive timeout budget for MCP live refresh calls (SEC-05 / MCP-05) */
const LIVE_MCP_FETCH_OPTIONS: FetchOptions = {
  timeoutMs: 8_000,
  retries: 1,
};

export interface LiveDataFetcher {
  fetchIndicatorLive: (
    indicatorId: string,
    options?: LiveFetchRequestOptions
  ) => Promise<IndicatorDataset | null>;
  fetchRegionalLive: (
    indicatorId: string,
    options?: Pick<LiveFetchRequestOptions, 'fetchOptions'>
  ) => Promise<RegionalDataset | null>;
}

const DEFAULT_LIVE_FETCHER: LiveDataFetcher = {
  fetchIndicatorLive: (id, opts) =>
    fetchIndicatorLive(id, { ...opts, fetchOptions: LIVE_MCP_FETCH_OPTIONS }),
  fetchRegionalLive: (id, opts) =>
    fetchRegionalLive(id, { ...opts, fetchOptions: LIVE_MCP_FETCH_OPTIONS }),
};

export interface Provenance {
  indicatorId: string;
  source: DataSourceId;
  datasetCode: string;
  origin: 'snapshot' | 'live_api';
  fetchedAt: string;
  latestPeriod: string | null;
  ageDays: number;
  stale: boolean;
  warning?: string;
}

export interface LoadedResult<T> {
  dataset: T;
  origin: 'snapshot' | 'live_api';
  provenance: Provenance;
  warning?: string;
}

function computeAgeDays(fetchedAt: string, now = Date.now()): number {
  const ts = Date.parse(fetchedAt);
  if (!Number.isFinite(ts)) return 999;
  return Math.max(0, Math.round(((now - ts) / 86_400_000) * 10) / 10);
}

function latestPeriodOfTimeseries(ds: IndicatorDataset): string | null {
  let latest: string | null = null;
  for (const pts of Object.values(ds.series)) {
    const last = pts[pts.length - 1]?.period;
    if (last && (!latest || comparePeriods(last, latest) > 0)) {
      latest = last;
    }
  }
  return latest;
}

export class HybridDataStore {
  private readonly dataDir: string;
  private readonly liveFetcher: LiveDataFetcher;

  constructor(dataDir = DEFAULT_DATA_DIR, liveFetcher: LiveDataFetcher = DEFAULT_LIVE_FETCHER) {
    this.dataDir = dataDir;
    this.liveFetcher = liveFetcher;
  }

  private resolveSafeIndicatorId(indicatorId: string): string | null {
    const resolved = resolveIndicatorId(indicatorId);
    if (!SAFE_INDICATOR_ID.test(resolved) || !INDICATOR_MAP.has(resolved)) {
      return null;
    }
    return resolved;
  }

  async loadManifest(): Promise<DataManifest | null> {
    try {
      const raw = await readFile(path.join(this.dataDir, 'manifest.json'), 'utf-8');
      return DataManifestSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async resolveBasePagesUrl(): Promise<string> {
    const envUrl = process.env.EU_WIRTSCHAFT_PAGES_URL?.trim();
    if (envUrl) {
      try {
        return new URL(envUrl).toString();
      } catch {
        // ignore invalid env URL and fall through
      }
    }
    const manifest = await this.loadManifest();
    return manifest?.basePagesUrl ?? DEFAULT_GITHUB_PAGES_URL;
  }

  private async readTimeSeriesSnapshot(
    indicatorId: string
  ): Promise<{ dataset: IndicatorDataset | null; parseError?: string }> {
    const fullPath = path.join(this.dataDir, datasetFilePath(indicatorId));
    let raw: string;
    try {
      raw = await readFile(fullPath, 'utf-8');
    } catch {
      return { dataset: null };
    }
    try {
      return { dataset: IndicatorDatasetSchema.parse(JSON.parse(raw)) };
    } catch (err) {
      return {
        dataset: null,
        parseError: `Snapshot schema validation failed for "${indicatorId}": ${err instanceof Error ? err.message.slice(0, 160) : String(err)}`,
      };
    }
  }

  private async readRegionalSnapshot(
    indicatorId: string
  ): Promise<{ dataset: RegionalDataset | null; parseError?: string }> {
    const fullPath = path.join(this.dataDir, datasetFilePath(indicatorId));
    let raw: string;
    try {
      raw = await readFile(fullPath, 'utf-8');
    } catch {
      return { dataset: null };
    }
    try {
      return { dataset: RegionalDatasetSchema.parse(JSON.parse(raw)) };
    } catch (err) {
      return {
        dataset: null,
        parseError: `Regional snapshot schema validation failed for "${indicatorId}": ${err instanceof Error ? err.message.slice(0, 160) : String(err)}`,
      };
    }
  }

  private buildTsProvenance(
    ds: IndicatorDataset,
    origin: 'snapshot' | 'live_api',
    warning?: string
  ): Provenance {
    const ageDays = computeAgeDays(ds.fetchedAt);
    const staleThreshold = ds.frequency === 'A' ? 45 : 14;
    return {
      indicatorId: ds.indicatorId,
      source: ds.source,
      datasetCode: ds.datasetCode,
      origin,
      fetchedAt: ds.fetchedAt,
      latestPeriod: latestPeriodOfTimeseries(ds),
      ageDays,
      stale: origin === 'snapshot' && ageDays > staleThreshold,
      ...(warning ? { warning } : {}),
    };
  }

  private buildRegProvenance(
    ds: RegionalDataset,
    origin: 'snapshot' | 'live_api',
    warning?: string
  ): Provenance {
    const ageDays = computeAgeDays(ds.fetchedAt);
    return {
      indicatorId: ds.indicatorId,
      source: ds.source,
      datasetCode: ds.datasetCode,
      origin,
      fetchedAt: ds.fetchedAt,
      latestPeriod: ds.latestPeriod || null,
      ageDays,
      stale: origin === 'snapshot' && ageDays > 45,
      ...(warning ? { warning } : {}),
    };
  }

  async getTimeSeries(
    indicatorId: string,
    options?: { live?: boolean; geos?: readonly string[]; fromPeriod?: string }
  ): Promise<LoadedResult<IndicatorDataset> | null> {
    const safeId = this.resolveSafeIndicatorId(indicatorId);
    if (!safeId) return null;

    const validLiveGeos = options?.geos
      ?.filter((g) => Boolean(getGeoEntity(g)))
      .filter((v, i, arr) => arr.indexOf(v) === i);

    let liveWarning: string | undefined;
    let attemptedLive = false;

    if (options?.live) {
      attemptedLive = true;
      if (
        options.geos &&
        options.geos.length > 0 &&
        (!validLiveGeos || validLiveGeos.length === 0)
      ) {
        liveWarning =
          'Skipped live upstream call because none of the requested geos matched known EU/OECD codes.';
      } else {
        try {
          const liveDs = await this.liveFetcher.fetchIndicatorLive(safeId, {
            geos: validLiveGeos,
            fromPeriod: options.fromPeriod,
          });
          if (liveDs) {
            return {
              dataset: liveDs,
              origin: 'live_api',
              provenance: this.buildTsProvenance(liveDs, 'live_api'),
            };
          }
        } catch (err) {
          liveWarning = `Live API refresh failed (${err instanceof Error ? err.message : String(err)}); served local snapshot instead.`;
        }
      }
    }

    const snapResult = await this.readTimeSeriesSnapshot(safeId);
    if (snapResult.dataset) {
      return {
        dataset: snapResult.dataset,
        origin: 'snapshot',
        provenance: this.buildTsProvenance(snapResult.dataset, 'snapshot', liveWarning),
        ...(liveWarning ? { warning: liveWarning } : {}),
      };
    }

    // Snapshot missing/corrupt -> attempt guarded live fallback ONLY if we didn't already try live (SEC-05)
    if (!attemptedLive) {
      try {
        const liveDs = await this.liveFetcher.fetchIndicatorLive(safeId, {
          geos: validLiveGeos,
          fromPeriod: options?.fromPeriod,
        });
        if (liveDs) {
          const warning = snapResult.parseError;
          return {
            dataset: liveDs,
            origin: 'live_api',
            provenance: this.buildTsProvenance(liveDs, 'live_api', warning),
            ...(warning ? { warning } : {}),
          };
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  async getRegional(
    indicatorId: string,
    options?: { live?: boolean }
  ): Promise<LoadedResult<RegionalDataset> | null> {
    const safeId = this.resolveSafeIndicatorId(indicatorId);
    if (!safeId) return null;

    let liveWarning: string | undefined;
    let attemptedLive = false;

    if (options?.live) {
      attemptedLive = true;
      try {
        const liveDs = await this.liveFetcher.fetchRegionalLive(safeId);
        if (liveDs) {
          return {
            dataset: liveDs,
            origin: 'live_api',
            provenance: this.buildRegProvenance(liveDs, 'live_api'),
          };
        }
      } catch (err) {
        liveWarning = `Live regional API refresh failed (${err instanceof Error ? err.message : String(err)}); served local snapshot instead.`;
      }
    }

    const snapResult = await this.readRegionalSnapshot(safeId);
    if (snapResult.dataset) {
      return {
        dataset: snapResult.dataset,
        origin: 'snapshot',
        provenance: this.buildRegProvenance(snapResult.dataset, 'snapshot', liveWarning),
        ...(liveWarning ? { warning: liveWarning } : {}),
      };
    }

    if (!attemptedLive) {
      try {
        const liveDs = await this.liveFetcher.fetchRegionalLive(safeId);
        if (liveDs) {
          const warning = snapResult.parseError;
          return {
            dataset: liveDs,
            origin: 'live_api',
            provenance: this.buildRegProvenance(liveDs, 'live_api', warning),
            ...(warning ? { warning } : {}),
          };
        }
      } catch {
        return null;
      }
    }
    return null;
  }
}
