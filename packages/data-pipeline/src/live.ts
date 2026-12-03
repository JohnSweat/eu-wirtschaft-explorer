import type { IndicatorDataset, RegionalDataset } from '@eu-wirtschaft/core';
import {
  getRegionalConnector,
  getTimeseriesConnector,
  type LiveFetchRequestOptions,
} from './registry.js';

export type { FetchOptions } from './fetch-utils.js';
export type { LiveFetchRequestOptions } from './registry.js';

/**
 * Targeted live-fetch dispatcher shared with `@eu-wirtschaft/mcp-server` for on-demand live refresh.
 * Uses the unified connector registry (`ARCH-04`) and propagates FetchOptions timeouts (`SEC-05`).
 */
export async function fetchIndicatorLive(
  indicatorId: string,
  options?: LiveFetchRequestOptions
): Promise<IndicatorDataset | null> {
  const entry = getTimeseriesConnector(indicatorId);
  if (!entry) return null;
  const geos = options?.geos && options.geos.length > 0 ? options.geos : undefined;
  return entry.fetch({ ...options, geos });
}

export async function fetchRegionalLive(
  indicatorId: string,
  options?: Pick<LiveFetchRequestOptions, 'fetchOptions'>
): Promise<RegionalDataset | null> {
  const entry = getRegionalConnector(indicatorId);
  if (!entry) return null;
  return entry.fetch(options);
}
