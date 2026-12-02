import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DataManifestSchema,
  IndicatorDatasetSchema,
  RegionalDatasetSchema,
  type DataManifest,
  type IndicatorDataset,
  type RegionalDataset,
} from '@eu-wirtschaft/core';
import { fetchIndicatorLive, fetchRegionalLive } from '@eu-wirtschaft/data-pipeline/live';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR =
  process.env.EU_WIRTSCHAFT_DATA_DIR ??
  path.resolve(__dirname, '../../../apps/web/public/data');

export class HybridDataStore {
  private readonly dataDir: string;

  constructor(dataDir = DEFAULT_DATA_DIR) {
    this.dataDir = dataDir;
  }

  async loadManifest(): Promise<DataManifest | null> {
    try {
      const raw = await readFile(path.join(this.dataDir, 'manifest.json'), 'utf-8');
      return DataManifestSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async getTimeSeries(
    indicatorId: string,
    options?: { live?: boolean; geos?: readonly string[]; fromPeriod?: string }
  ): Promise<{ dataset: IndicatorDataset; origin: 'snapshot' | 'live_api' } | null> {
    if (options?.live) {
      const liveDs = await fetchIndicatorLive(indicatorId, {
        geos: options.geos,
        fromPeriod: options.fromPeriod,
      });
      if (liveDs) return { dataset: liveDs, origin: 'live_api' };
    }

    try {
      const raw = await readFile(
        path.join(this.dataDir, 'indicators', `${indicatorId}.json`),
        'utf-8'
      );
      const parsed = IndicatorDatasetSchema.parse(JSON.parse(raw));
      return { dataset: parsed, origin: 'snapshot' };
    } catch {
      // Snapshot missing -> automatic live API fallback
      const liveDs = await fetchIndicatorLive(indicatorId, {
        geos: options?.geos,
        fromPeriod: options?.fromPeriod,
      });
      if (liveDs) return { dataset: liveDs, origin: 'live_api' };
      return null;
    }
  }

  async getRegional(
    indicatorId: string,
    options?: { live?: boolean }
  ): Promise<{ dataset: RegionalDataset; origin: 'snapshot' | 'live_api' } | null> {
    if (options?.live) {
      const liveDs = await fetchRegionalLive(indicatorId);
      if (liveDs) return { dataset: liveDs, origin: 'live_api' };
    }

    try {
      const raw = await readFile(
        path.join(this.dataDir, 'indicators', `${indicatorId}.json`),
        'utf-8'
      );
      const parsed = RegionalDatasetSchema.parse(JSON.parse(raw));
      return { dataset: parsed, origin: 'snapshot' };
    } catch {
      const liveDs = await fetchRegionalLive(indicatorId);
      if (liveDs) return { dataset: liveDs, origin: 'live_api' };
      return null;
    }
  }
}
