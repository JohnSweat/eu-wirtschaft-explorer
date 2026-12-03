import { LocaleSchema } from './i18n.js';
import {
  WorkbenchStateSchema,
  WorkbenchTabSchema,
  type WorkbenchState,
} from './schemas.js';
import {
  EU27_MAP_INDICATOR_IDS,
  INDICATOR_MAP,
  NUTS2_MAP_INDICATOR_IDS,
} from './catalog.js';
import { normalizeGeoCode } from './vocabulary.js';

const VALID_EU27_MAP_SET = new Set<string>(EU27_MAP_INDICATOR_IDS);
const VALID_NUTS2_MAP_SET = new Set<string>(NUTS2_MAP_INDICATOR_IDS);

export const DEFAULT_GITHUB_PAGES_URL =
  'https://johnsweat.github.io/eu-wirtschaft-explorer/';

export const DEFAULT_WORKBENCH_STATE: WorkbenchState = WorkbenchStateSchema.parse({});

function dedupeGeos(geos: readonly string[]): string[] {
  return Array.from(new Set(geos.map(normalizeGeoCode)));
}

/**
 * Builds a shareable Workbench URL (used by both the Web UI and MCP deep-link tool).
 */
export function buildWorkbenchUrl(
  partial: Partial<WorkbenchState>,
  baseUrl = DEFAULT_GITHUB_PAGES_URL
): string {
  const merged = WorkbenchStateSchema.parse({
    ...DEFAULT_WORKBENCH_STATE,
    ...partial,
  });

  const url = new URL(baseUrl);
  url.searchParams.set('tab', merged.tab);
  url.searchParams.set('lang', merged.lang);

  if (merged.tab === 'map') {
    url.searchParams.set('mapMode', merged.mapMode);
    url.searchParams.set('mapIndicator', merged.mapIndicator);
    if (merged.mapMode === 'nuts2' && merged.mapCountry && merged.mapCountry !== 'ALL') {
      url.searchParams.set('mapCountry', normalizeGeoCode(merged.mapCountry));
    }
  } else {
    url.searchParams.set('indicator', merged.indicator);
    if (merged.overlay) {
      url.searchParams.set('overlay', merged.overlay);
    } else {
      url.searchParams.set('overlay', 'none');
    }
    const cleanGeos = dedupeGeos(merged.geo);
    if (cleanGeos.length > 0) {
      url.searchParams.set('geo', cleanGeos.join(','));
    }
    url.searchParams.set('from', merged.from);
  }

  return url.toString();
}

/**
 * Parses URL query parameters resiliently field-by-field so a single malformed parameter
 * never discards valid parameters, and rejects unknown/mismatched indicators cleanly.
 */
export function parseWorkbenchSearch(search: string): WorkbenchState {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const out: WorkbenchState = { ...DEFAULT_WORKBENCH_STATE, geo: [...DEFAULT_WORKBENCH_STATE.geo] };

  const tabParsed = WorkbenchTabSchema.safeParse(params.get('tab'));
  if (tabParsed.success) out.tab = tabParsed.data;

  const langParsed = LocaleSchema.safeParse(params.get('lang'));
  if (langParsed.success) out.lang = langParsed.data;

  const rawMapMode = params.get('mapMode');
  if (rawMapMode === 'eu27' || rawMapMode === 'nuts2') {
    out.mapMode = rawMapMode;
  }

  const rawMapCountry = params.get('mapCountry');
  if (rawMapCountry) {
    const upper = rawMapCountry.trim().toUpperCase();
    out.mapCountry = upper === 'ALL' ? 'ALL' : normalizeGeoCode(upper);
  }

  const rawMapIndicator = params.get('mapIndicator');
  if (rawMapIndicator) {
    if (out.mapMode === 'nuts2' && VALID_NUTS2_MAP_SET.has(rawMapIndicator)) {
      out.mapIndicator = rawMapIndicator;
    } else if (out.mapMode === 'eu27' && VALID_EU27_MAP_SET.has(rawMapIndicator)) {
      out.mapIndicator = rawMapIndicator;
    }
  } else if (out.mapMode === 'nuts2') {
    out.mapIndicator = 'nuts2_gdp_per_capita';
  }

  const rawIndicator = params.get('indicator');
  if (rawIndicator && INDICATOR_MAP.has(rawIndicator)) {
    const def = INDICATOR_MAP.get(rawIndicator)!;
    // Never allow a regional NUTS-2 dataset as a time-series indicator on Compare/Forecasts
    if (!def.isRegional) {
      out.indicator = rawIndicator;
    }
  }

  const rawOverlay = params.get('overlay');
  if (rawOverlay !== null) {
    if (rawOverlay === 'none' || rawOverlay === '') {
      out.overlay = null;
    } else if (INDICATOR_MAP.has(rawOverlay) && !INDICATOR_MAP.get(rawOverlay)!.isRegional) {
      out.overlay = rawOverlay;
    }
  } else if (rawIndicator && out.indicator !== 'hicp_inflation') {
    // When deep-linking directly to another indicator (e.g. ?indicator=oecd_cli) without an explicit overlay,
    // do not inherit the default HICP overlay (ecb_dfr).
    out.overlay = null;
  }

  const rawGeo = params.get('geo');
  if (rawGeo) {
    const parsedGeo = dedupeGeos(
      rawGeo
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
    );
    if (parsedGeo.length > 0) out.geo = parsedGeo;
  }

  const rawFrom = params.get('from');
  if (rawFrom && /^\d{4}(-(0[1-9]|1[0-2])|-Q[1-4])?$/.test(rawFrom)) {
    out.from = rawFrom;
  }

  return out;
}
