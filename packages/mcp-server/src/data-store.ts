import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DataManifestSchema,
  INDICATOR_MAP,
  IndicatorDatasetSchema,
  RegionalDatasetSchema,
  getGeoEntity,
  type DataManifest,
  type IndicatorDataset,
  type RegionalDataset,
} from '@eu-wirtschaft/core';
import { fetchIndicatorLive, fetchRegionalLive } from '@eu-wirtschaft/data-pipeline/live';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR =
  process.env.EU_WIRTSCHAFT_DATA_DIR ??
  path.resolve(__dirname, '../../../apps/web/public/data');

const SAFE_INDICATOR_ID = /^[a-z0-9_]+$/;

export interface LoadedResult<T> {
  dataset: T;
  origin: 'snapshot' | 'live_api';
  warning?: string;
}

export class HybridDataStore {
  private readonly dataDir: string;

  constructor(dataDir = DEFAULT_DATA_DIR) {
    this.dataDir = dataDir;
  }

  private assertSafeIndicatorId(indicatorId: string): boolean {
    return SAFE_INDICATOR_ID.test(indicatorId) && INDICATOR_MAP.has(indicatorId);
  }

  async loadManifest(): Promise<DataManifest | null> {
    try {
      const raw = await readFile(path.join(this.dataDir, 'manifest.json'), 'utf-8');
      return DataManifestSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  private async readTimeSeriesSnapshot(indicatorId: string): Promise<IndicatorDataset | null> {
    try {
      const raw = await readFile(
        path.join(this.dataDir, 'indicators', `${indicatorId}.json`),
        'utf-8'
      );
      return IndicatorDatasetSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  private async readRegionalSnapshot(indicatorId: string): Promise<RegionalDataset | null> {
    try {
      const raw = await readFile(
        path.join(this.dataDir, 'indicators', `${indicatorId}.json`),
        'utf-8'
      );
      return RegionalDatasetSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async getTimeSeries(
    indicatorId: string,
    options?: { live?: boolean; geos?: readonly string[]; fromPeriod?: string }
  ): Promise<LoadedResult<IndicatorDataset> | null> {
    if (!this.assertSafeIndicatorId(indicatorId)) {
      return null;
    }

    // Filter geos to known canonical codes before hitting upstream live APIs
    const validLiveGeos = options?.geos
      ?.filter((g) => Boolean(getGeoEntity(g)))
      .filter((v, i, arr) => arr.indexOf(v) === i);

    let liveWarning: string | undefined;

    if (options?.live) {
      if (options.geos && options.geos.length > 0 && (!validLiveGeos || validLiveGeos.length === 0)) {
        // Don't send invalid country codes to upstream SDMX APIs; fall through to snapshot so caller gets structured missingGeos error
        liveWarning = `Skipped live upstream call because none of the requested geos matched known EU codes.`;
      } else {
        try {
          const liveDs = await fetchIndicatorLive(indicatorId, {
            geos: validLiveGeos,
            fromPeriod: options.fromPeriod,
          });
          if (liveDs) return { dataset: liveDs, origin: 'live_api' };
        } catch (err) {
          liveWarning = `Live API refresh failed (${err instanceof Error ? err.message : String(err)}); served local snapshot instead.`;
        }
      }
    }

    const snap = await this.readTimeSeriesSnapshot(indicatorId);
    if (snap) {
      return {
        dataset: snap,
        origin: 'snapshot',
        ...(liveWarning ? { warning: liveWarning } : {}),
      };
    }

    // Snapshot missing -> attempt guarded live fallback
    try {
      const liveDs = await fetchIndicatorLive(indicatorId, {
        geos: validLiveGeos,
        fromPeriod: options?.fromPeriod,
      });
      if (liveDs) return { dataset: liveDs, origin: 'live_api' };
    } catch {
      return null;
    }
    return null;
  }

  async getRegional(
    indicatorId: string,
    options?: { live?: boolean }
  ): Promise<LoadedResult<RegionalDataset> | null> {
    if (!this.assertSafeIndicatorId(indicatorId)) {
      return null;
    }

    let liveWarning: string | undefined;

    if (options?.live) {
      try {
        const liveDs = await fetchRegionalLive(indicatorId);
        if (liveDs) return { dataset: liveDs, origin: 'live_api' };
      } catch (err) {
        liveWarning = `Live regional API refresh failed (${err instanceof Error ? err.message : String(err)}); served local snapshot instead.`;
      }
    }

    const snap = await this.readRegionalSnapshot(indicatorId);
    if (snap) {
      return {
        dataset: snap,
        origin: 'snapshot',
        ...(liveWarning ? { warning: liveWarning } : {}),
      };
    }

    try {
      const liveDs = await fetchRegionalLive(indicatorId);
      if (liveDs) return { dataset: liveDs, origin: 'live_api' };
    } catch {
      return null;
    }
    return null;
  }
}
