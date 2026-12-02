import { useEffect, useState } from 'react';
import type {
  DataManifest,
  IndicatorDataset,
  RegionalDataset,
} from '@eu-wirtschaft/core';

const BASE = import.meta.env.BASE_URL;

const tsCache = new Map<string, IndicatorDataset>();
const regionalCache = new Map<string, RegionalDataset>();
const geoCache = new Map<string, unknown>();

async function fetchJson<T>(relativePath: string): Promise<T> {
  const res = await fetch(`${BASE}data/${relativePath}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch data/${relativePath} (HTTP ${res.status})`);
  }
  return (await res.json()) as T;
}

export function useManifest() {
  const [manifest, setManifest] = useState<DataManifest | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchJson<DataManifest>('manifest.json')
      .then((m) => {
        if (active) setManifest(m);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  return { manifest, error };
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
  const [loading, setLoading] = useState(false);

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
      return;
    }

    let active = true;
    setLoading(true);

    Promise.all(
      missing.map(async (id) => {
        try {
          const ds = await fetchJson<IndicatorDataset>(`indicators/${id}.json`);
          if (ds && typeof ds === 'object' && 'series' in ds) {
            tsCache.set(id, ds);
          }
        } catch {
          // Dataset may not be generated yet (e.g. optional secret connector)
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
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [uniqueKey]);

  return { datasets, loading };
}

export function useRegionalDataset(indicatorId: string | null) {
  const [state, setState] = useState<{
    id: string | null;
    data: RegionalDataset | null;
    loading: boolean;
  }>(() => ({
    id: indicatorId && regionalCache.has(indicatorId) ? indicatorId : null,
    data: indicatorId ? regionalCache.get(indicatorId) ?? null : null,
    loading: Boolean(indicatorId && !regionalCache.has(indicatorId)),
  }));

  useEffect(() => {
    if (!indicatorId) {
      setState({ id: null, data: null, loading: false });
      return;
    }
    const cached = regionalCache.get(indicatorId);
    if (cached) {
      setState({ id: indicatorId, data: cached, loading: false });
      return;
    }

    let active = true;
    setState({ id: null, data: null, loading: true });

    fetchJson<RegionalDataset>(`indicators/${indicatorId}.json`)
      .then((ds) => {
        regionalCache.set(indicatorId, ds);
        if (active) {
          setState({ id: indicatorId, data: ds, loading: false });
        }
      })
      .catch(() => {
        if (active) setState({ id: null, data: null, loading: false });
      });

    return () => {
      active = false;
    };
  }, [indicatorId]);

  return {
    dataset: state.id === indicatorId ? state.data : null,
    loadedId: state.id,
    loading: state.loading,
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

    fetchJson<unknown>(`geo/${mapKey}.json`)
      .then((json) => {
        geoCache.set(mapKey, json);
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
  }, [mapKey]);

  // Never leak stale GeoJSON from a previous mapKey!
  return {
    geoJson: state.key === mapKey ? state.data : null,
    loadedKey: state.key,
    loading: state.loading || state.key !== mapKey,
    error: state.error,
  };
}
