import { useCallback, useEffect, useState } from 'react';
import {
  DataManifestSchema,
  IndicatorDatasetSchema,
  RegionalDatasetSchema,
  datasetFilePath,
  type DataManifest,
  type IndicatorDataset,
  type RegionalDataset,
} from '@eu-wirtschaft/core';

const BASE = import.meta.env.BASE_URL;

const tsCache = new Map<string, IndicatorDataset>();
const tsInFlight = new Map<string, Promise<IndicatorDataset>>();
const regionalCache = new Map<string, RegionalDataset>();
const regionalInFlight = new Map<string, Promise<RegionalDataset>>();
const geoCache = new Map<string, unknown>();
const geoInFlight = new Map<string, Promise<unknown>>();
let manifestCache: DataManifest | null = null;
let manifestInFlight: Promise<DataManifest> | null = null;

/** Resets module-level caches (used in unit tests) */
export function clearDataStoreCaches(): void {
  tsCache.clear();
  tsInFlight.clear();
  regionalCache.clear();
  regionalInFlight.clear();
  geoCache.clear();
  geoInFlight.clear();
  manifestCache = null;
  manifestInFlight = null;
}

async function fetchJsonRaw(relativePath: string): Promise<unknown> {
  const res = await fetch(`${BASE}data/${relativePath}`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${relativePath})`);
  }
  return await res.json();
}

function loadManifestOnce(): Promise<DataManifest> {
  if (manifestCache) return Promise.resolve(manifestCache);
  if (manifestInFlight) return manifestInFlight;
  manifestInFlight = fetchJsonRaw('manifest.json')
    .then((raw) => {
      const parsed = DataManifestSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(`Invalid manifest schema: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
      }
      manifestCache = parsed.data;
      return parsed.data;
    })
    .finally(() => {
      manifestInFlight = null;
    });
  return manifestInFlight;
}

function loadTimeSeriesOnce(id: string): Promise<IndicatorDataset> {
  const cached = tsCache.get(id);
  if (cached) return Promise.resolve(cached);
  const existing = tsInFlight.get(id);
  if (existing) return existing;

  const p = fetchJsonRaw(datasetFilePath(id))
    .then((raw) => {
      const parsed = IndicatorDatasetSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(`Invalid dataset schema (${id})`);
      }
      tsCache.set(id, parsed.data);
      return parsed.data;
    })
    .finally(() => {
      tsInFlight.delete(id);
    });
  tsInFlight.set(id, p);
  return p;
}

function loadRegionalOnce(id: string): Promise<RegionalDataset> {
  const cached = regionalCache.get(id);
  if (cached) return Promise.resolve(cached);
  const existing = regionalInFlight.get(id);
  if (existing) return existing;

  const p = fetchJsonRaw(datasetFilePath(id))
    .then((raw) => {
      const parsed = RegionalDatasetSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(`Invalid regional schema (${id})`);
      }
      regionalCache.set(id, parsed.data);
      return parsed.data;
    })
    .finally(() => {
      regionalInFlight.delete(id);
    });
  regionalInFlight.set(id, p);
  return p;
}

function loadGeoOnce(mapKey: 'eu-nuts0' | 'eu-nuts2'): Promise<unknown> {
  if (geoCache.has(mapKey)) return Promise.resolve(geoCache.get(mapKey));
  const existing = geoInFlight.get(mapKey);
  if (existing) return existing;

  const p = fetchJsonRaw(`geo/${mapKey}.json`)
    .then((raw) => {
      if (!raw || typeof raw !== 'object' || !('features' in raw)) {
        throw new Error(`Invalid GeoJSON (${mapKey})`);
      }
      geoCache.set(mapKey, raw);
      return raw;
    })
    .finally(() => {
      geoInFlight.delete(mapKey);
    });
  geoInFlight.set(mapKey, p);
  return p;
}

export function useManifest() {
  const [manifest, setManifest] = useState<DataManifest | null>(() => manifestCache);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    loadManifestOnce()
      .then((m) => {
        if (active) setManifest(m);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    manifestCache = null;
    setAttempt((n) => n + 1);
  }, []);

  return { manifest, error, retry };
}

export function useTimeSeriesDatasets(indicatorIds: readonly (string | null | undefined)[]) {
  const uniqueKey = Array.from(
    new Set(indicatorIds.filter((x): x is string => Boolean(x)))
  )
    .sort()
    .join(',');

  const [datasets, setDatasets] = useState<Record<string, IndicatorDataset>>(() => {
    const initial: Record<string, IndicatorDataset> = {};
    for (const id of uniqueKey.split(',').filter(Boolean)) {
      const cached = tsCache.get(id);
      if (cached) initial[id] = cached;
    }
    return initial;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const ids = uniqueKey.split(',').filter(Boolean);
    if (ids.length === 0) return;

    const missing = ids.filter((id) => !tsCache.has(id));
    if (missing.length === 0) {
      const next: Record<string, IndicatorDataset> = {};
      for (const id of ids) {
        const c = tsCache.get(id);
        if (c) next[id] = c;
      }
      setDatasets(next);
      setErrors({});
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    const nextErrors: Record<string, string> = {};

    Promise.all(
      missing.map(async (id) => {
        try {
          await loadTimeSeriesOnce(id);
        } catch (err) {
          nextErrors[id] = err instanceof Error ? err.message : String(err);
        }
      })
    ).then(() => {
      if (!active) return;
      const next: Record<string, IndicatorDataset> = {};
      for (const id of ids) {
        const c = tsCache.get(id);
        if (c) next[id] = c;
      }
      setDatasets(next);
      setErrors(nextErrors);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [uniqueKey, retryTick]);

  const retry = useCallback((id?: string) => {
    if (id) {
      tsCache.delete(id);
    } else {
      for (const k of uniqueKey.split(',').filter(Boolean)) {
        if (!tsCache.has(k)) tsCache.delete(k);
      }
    }
    setRetryTick((n) => n + 1);
  }, [uniqueKey]);

  return { datasets, errors, loading, retry };
}

export function useRegionalDataset(indicatorId: string | null) {
  const [state, setState] = useState<{
    id: string | null;
    data: RegionalDataset | null;
    loading: boolean;
    error: string | null;
  }>(() => ({
    id: indicatorId && regionalCache.has(indicatorId) ? indicatorId : null,
    data: indicatorId ? regionalCache.get(indicatorId) ?? null : null,
    loading: Boolean(indicatorId && !regionalCache.has(indicatorId)),
    error: null,
  }));
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!indicatorId) {
      setState({ id: null, data: null, loading: false, error: null });
      return;
    }
    const cached = regionalCache.get(indicatorId);
    if (cached) {
      setState({ id: indicatorId, data: cached, loading: false, error: null });
      return;
    }

    let active = true;
    setState({ id: null, data: null, loading: true, error: null });

    loadRegionalOnce(indicatorId)
      .then((ds) => {
        if (active) {
          setState({ id: indicatorId, data: ds, loading: false, error: null });
        }
      })
      .catch((err) => {
        if (active) {
          setState({
            id: null,
            data: null,
            loading: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [indicatorId, retryTick]);

  const retry = useCallback(() => {
    if (indicatorId) regionalCache.delete(indicatorId);
    setRetryTick((n) => n + 1);
  }, [indicatorId]);

  return {
    dataset: state.id === indicatorId ? state.data : null,
    loadedId: state.id,
    loading: state.loading,
    error: state.error,
    retry,
  };
}

export function useGeoJson(mapKey: 'eu-nuts0' | 'eu-nuts2') {
  const [state, setState] = useState<{
    key: 'eu-nuts0' | 'eu-nuts2' | null;
    data: unknown;
    loading: boolean;
    error: string | null;
  }>(() => ({
    key: geoCache.has(mapKey) ? mapKey : null,
    data: geoCache.get(mapKey) ?? null,
    loading: !geoCache.has(mapKey),
    error: null,
  }));
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (geoCache.has(mapKey)) {
      setState({
        key: mapKey,
        data: geoCache.get(mapKey),
        loading: false,
        error: null,
      });
      return;
    }

    let active = true;
    setState({ key: null, data: null, loading: true, error: null });

    loadGeoOnce(mapKey)
      .then((json) => {
        if (active) {
          setState({ key: mapKey, data: json, loading: false, error: null });
        }
      })
      .catch((err) => {
        if (active) {
          setState({
            key: null,
            data: null,
            loading: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [mapKey, retryTick]);

  const retry = useCallback(() => {
    geoCache.delete(mapKey);
    setRetryTick((n) => n + 1);
  }, [mapKey]);

  return {
    geoJson: state.key === mapKey ? state.data : null,
    loadedKey: state.key,
    loading: state.loading || (state.key !== mapKey && !state.error),
    error: state.error,
    retry,
  };
}
