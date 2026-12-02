import { useCallback, useEffect, useState } from 'react';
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
          tsCache.set(id, ds);
        } catch {
          // Dataset may belong to Wave 2 and not exist yet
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
  const [dataset, setDataset] = useState<RegionalDataset | null>(() =>
    indicatorId ? regionalCache.get(indicatorId) ?? null : null
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!indicatorId) return;
    const cached = regionalCache.get(indicatorId);
    if (cached) {
      setDataset(cached);
      return;
    }

    let active = true;
    setLoading(true);
    fetchJson<RegionalDataset>(`indicators/${indicatorId}.json`)
      .then((ds) => {
        regionalCache.set(indicatorId, ds);
        if (active) {
          setDataset(ds);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [indicatorId]);

  return { dataset, loading };
}

export function useGeoJson(mapKey: 'eu-nuts0' | 'eu-nuts2') {
  const [geoJson, setGeoJson] = useState<unknown>(() => geoCache.get(mapKey) ?? null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (geoCache.has(mapKey)) {
      setGeoJson(geoCache.get(mapKey));
      return;
    }
    setLoading(true);
    try {
      const json = await fetchJson<unknown>(`geo/${mapKey}.json`);
      geoCache.set(mapKey, json);
      setGeoJson(json);
    } finally {
      setLoading(false);
    }
  }, [mapKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return { geoJson, loading };
}
