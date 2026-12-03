import {
  DE_NUTS2_LABELS,
  EU27_COUNTRY_CODES,
  normalizeGeoCode,
  toEurostatGeo,
} from '@eu-wirtschaft/core';
import { fetchJsonWithRetry, sanitizeLabel, type FetchOptions } from '../fetch-utils.js';

const GISCO_NUTS0_URL =
  'https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_20M_2024_4326_LEVL_0.geojson';
const GISCO_NUTS2_URL =
  'https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_20M_2024_4326_LEVL_2.geojson';

interface GeoJsonFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'MultiPolygon'; coordinates: number[][][][] };
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

const EU27_GISCO_CODES = new Set(EU27_COUNTRY_CODES.map(toEurostatGeo));

/**
 * Checks whether a single polygon ring lies inside continental Europe (+ Cyprus/Nordics)
 * so overseas departments (French Guiana, Réunion, Canary Islands, Azores) don't distort map zoom.
 */
function isRingInContinentalEurope(ring: number[][]): boolean {
  if (ring.length === 0) return false;
  let sumLon = 0;
  let sumLat = 0;
  for (const pt of ring) {
    sumLon += pt[0];
    sumLat += pt[1];
  }
  const avgLon = sumLon / ring.length;
  const avgLat = sumLat / ring.length;
  return avgLon >= -11 && avgLon <= 36 && avgLat >= 34 && avgLat <= 72;
}

function roundCoords(ring: number[][]): number[][] {
  return ring.map(([lon, lat]) => [
    Math.round(lon * 100) / 100,
    Math.round(lat * 100) / 100,
  ]);
}

function clipFeatureToEurope(feature: GeoJsonFeature): GeoJsonFeature | null {
  const geom = feature.geometry;
  if (!geom) return null;

  if (geom.type === 'Polygon') {
    if (!isRingInContinentalEurope(geom.coordinates[0] ?? [])) return null;
    return {
      ...feature,
      geometry: {
        type: 'Polygon',
        coordinates: geom.coordinates.map(roundCoords),
      },
    };
  }

  if (geom.type === 'MultiPolygon') {
    const kept = geom.coordinates.filter((poly) =>
      isRingInContinentalEurope(poly[0] ?? [])
    );
    if (kept.length === 0) return null;
    return {
      ...feature,
      geometry: {
        type: 'MultiPolygon',
        coordinates: kept.map((poly) => poly.map(roundCoords)),
      },
    };
  }

  return null;
}

export async function fetchGiscoEu27CountriesGeoJson(
  fetchOptions?: FetchOptions
): Promise<GeoJsonFeatureCollection> {
  const raw = await fetchJsonWithRetry<GeoJsonFeatureCollection>(GISCO_NUTS0_URL, {
    timeoutMs: 30_000,
    ...fetchOptions,
  });

  const features: GeoJsonFeature[] = [];
  for (const f of raw.features ?? []) {
    const rawCode = String(f.properties.CNTR_CODE ?? f.properties.NUTS_ID ?? '');
    if (!EU27_GISCO_CODES.has(rawCode)) continue;
    const clipped = clipFeatureToEurope(f);
    if (!clipped) continue;
    const canonical = normalizeGeoCode(rawCode);
    features.push({
      type: 'Feature',
      properties: {
        name: canonical,
        code: canonical,
        label: sanitizeLabel(String(f.properties.NAME_LATN ?? canonical), canonical),
      },
      geometry: clipped.geometry,
    });
  }

  if (features.length < 27) {
    throw new Error(`GISCO NUTS-0 validation failed: expected 27 EU countries, got ${features.length}`);
  }

  features.sort((a, b) => String(a.properties.name).localeCompare(String(b.properties.name)));
  return { type: 'FeatureCollection', features };
}

export async function fetchGiscoEu27Nuts2GeoJson(
  fetchOptions?: FetchOptions
): Promise<GeoJsonFeatureCollection> {
  const raw = await fetchJsonWithRetry<GeoJsonFeatureCollection>(GISCO_NUTS2_URL, {
    timeoutMs: 35_000,
    ...fetchOptions,
  });

  const features: GeoJsonFeature[] = [];
  for (const f of raw.features ?? []) {
    const cntr = String(f.properties.CNTR_CODE ?? '');
    const nutsId = String(f.properties.NUTS_ID ?? '');
    if (!EU27_GISCO_CODES.has(cntr) || nutsId.length !== 4) continue;
    const clipped = clipFeatureToEurope(f);
    if (!clipped) continue;
    features.push({
      type: 'Feature',
      properties: {
        name: nutsId,
        nutsId,
        countryCode: normalizeGeoCode(cntr),
        label: sanitizeLabel(
          DE_NUTS2_LABELS[nutsId] ?? String(f.properties.NAME_LATN ?? nutsId),
          nutsId
        ),
      },
      geometry: clipped.geometry,
    });
  }

  if (features.length < 230) {
    throw new Error(`GISCO NUTS-2 validation failed: expected >= 230 polygons, got ${features.length}`);
  }

  features.sort((a, b) => String(a.properties.name).localeCompare(String(b.properties.name)));
  return { type: 'FeatureCollection', features };
}
