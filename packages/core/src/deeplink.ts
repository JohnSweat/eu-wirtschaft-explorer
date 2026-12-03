import { LocaleSchema } from './i18n.js';
import {
  GermanyFocusSchema,
  WorkbenchStateSchema,
  WorkbenchTabSchema,
  type WorkbenchState,
} from './schemas.js';
import {
  EU27_MAP_INDICATOR_IDS,
  INDICATOR_MAP,
  NUTS2_MAP_INDICATOR_IDS,
  resolveIndicatorId,
} from './catalog.js';
import { isValidPeriod } from './period.js';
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
 * Strips undefined entries, normalizes legacy aliases and geo codes, and enforces catalog invariants
 * so both Web UI URLs and MCP deep links always produce valid WorkbenchState objects.
 */
export function sanitizeWorkbenchState(partial: Partial<WorkbenchState>): WorkbenchState {
  const cleanPartial: Partial<WorkbenchState> = {};
  for (const [key, value] of Object.entries(partial)) {
    if (value !== undefined) {
      (cleanPartial as Record<string, unknown>)[key] = value;
    }
  }

  const out: WorkbenchState = {
    ...DEFAULT_WORKBENCH_STATE,
    geo: [...DEFAULT_WORKBENCH_STATE.geo],
  };

  if (cleanPartial.tab) {
    const parsed = WorkbenchTabSchema.safeParse(cleanPartial.tab);
    if (parsed.success) out.tab = parsed.data;
  }

  if (cleanPartial.lang) {
    const parsed = LocaleSchema.safeParse(cleanPartial.lang);
    if (parsed.success) out.lang = parsed.data;
  }

  if (cleanPartial.mapMode === 'eu27' || cleanPartial.mapMode === 'nuts2') {
    out.mapMode = cleanPartial.mapMode;
  }

  if (cleanPartial.mapCountry) {
    const upper = cleanPartial.mapCountry.trim().toUpperCase();
    out.mapCountry = upper === 'ALL' ? 'ALL' : normalizeGeoCode(upper);
  }

  const modeDefaultMapIndicator =
    out.mapMode === 'nuts2' ? 'nuts2_gdp_per_capita' : 'hicp_inflation';
  if (cleanPartial.mapIndicator) {
    const resolvedMap = resolveIndicatorId(cleanPartial.mapIndicator);
    if (out.mapMode === 'nuts2' && VALID_NUTS2_MAP_SET.has(resolvedMap)) {
      out.mapIndicator = resolvedMap;
    } else if (out.mapMode === 'eu27' && VALID_EU27_MAP_SET.has(resolvedMap)) {
      out.mapIndicator = resolvedMap;
    } else {
      out.mapIndicator = modeDefaultMapIndicator;
    }
  } else {
    out.mapIndicator = modeDefaultMapIndicator;
  }

  if (cleanPartial.indicator) {
    const resolved = resolveIndicatorId(cleanPartial.indicator);
    const def = INDICATOR_MAP.get(resolved);
    if (def && !def.isRegional) {
      out.indicator = resolved;
    }
  }

  if ('overlay' in cleanPartial) {
    if (cleanPartial.overlay === null || cleanPartial.overlay === '' || cleanPartial.overlay === 'none') {
      out.overlay = null;
    } else if (cleanPartial.overlay) {
      const resolvedOv = resolveIndicatorId(cleanPartial.overlay);
      const ovDef = INDICATOR_MAP.get(resolvedOv);
      if (ovDef && !ovDef.isRegional) {
        out.overlay = resolvedOv;
      }
    }
  } else if (cleanPartial.indicator && out.indicator !== 'hicp_inflation') {
    out.overlay = null;
  }

  if (cleanPartial.fcIndicator) {
    const resolvedFc = resolveIndicatorId(cleanPartial.fcIndicator);
    const fcDef = INDICATOR_MAP.get(resolvedFc);
    if (fcDef && fcDef.isForecastCapable) {
      out.fcIndicator = resolvedFc;
    }
  }

  if (cleanPartial.deFocus) {
    const parsed = GermanyFocusSchema.safeParse(cleanPartial.deFocus);
    if (parsed.success) out.deFocus = parsed.data;
  }

  if (cleanPartial.geo && cleanPartial.geo.length > 0) {
    const deduped = dedupeGeos(cleanPartial.geo.map((c) => c.trim()).filter(Boolean));
    if (deduped.length > 0) out.geo = deduped;
  }

  if (cleanPartial.from && isValidPeriod(cleanPartial.from)) {
    out.from = cleanPartial.from.trim();
  }

  return out;
}

/**
 * Builds a shareable Workbench URL (used by both the Web UI and MCP deep-link tool).
 */
export function buildWorkbenchUrl(
  partial: Partial<WorkbenchState>,
  baseUrl = DEFAULT_GITHUB_PAGES_URL
): string {
  const merged = sanitizeWorkbenchState(partial);
  const url = new URL(baseUrl);
  url.searchParams.set('tab', merged.tab);
  url.searchParams.set('lang', merged.lang);

  if (merged.tab === 'map') {
    url.searchParams.set('mapMode', merged.mapMode);
    url.searchParams.set('mapIndicator', merged.mapIndicator);
    if (merged.mapMode === 'nuts2' && merged.mapCountry && merged.mapCountry !== 'ALL') {
      url.searchParams.set('mapCountry', normalizeGeoCode(merged.mapCountry));
    }
  } else if (merged.tab === 'forecasts') {
    url.searchParams.set('fc', merged.fcIndicator);
    const cleanGeos = dedupeGeos(merged.geo);
    if (cleanGeos.length > 0) {
      url.searchParams.set('geo', cleanGeos.join(','));
    }
    url.searchParams.set('from', merged.from);
  } else if (merged.tab === 'germany') {
    url.searchParams.set('deFocus', merged.deFocus);
    url.searchParams.set('from', merged.from);
  } else {
    url.searchParams.set('indicator', merged.indicator);
    url.searchParams.set('overlay', merged.overlay ?? 'none');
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
  const partial: Partial<WorkbenchState> = {};

  const rawTab = params.get('tab');
  if (rawTab) {
    const tabParsed = WorkbenchTabSchema.safeParse(rawTab);
    if (tabParsed.success) partial.tab = tabParsed.data;
  }

  const rawLang = params.get('lang');
  if (rawLang) {
    const langParsed = LocaleSchema.safeParse(rawLang);
    if (langParsed.success) partial.lang = langParsed.data;
  }

  const rawMapMode = params.get('mapMode');
  if (rawMapMode === 'eu27' || rawMapMode === 'nuts2') {
    partial.mapMode = rawMapMode;
  }

  const rawMapCountry = params.get('mapCountry');
  if (rawMapCountry) {
    partial.mapCountry = rawMapCountry;
  }

  const rawMapIndicator = params.get('mapIndicator');
  if (rawMapIndicator) {
    partial.mapIndicator = rawMapIndicator;
  }

  const rawIndicator = params.get('indicator');
  if (rawIndicator) {
    const resolved = resolveIndicatorId(rawIndicator);
    const def = INDICATOR_MAP.get(resolved);
    if (def && !def.isRegional) {
      partial.indicator = resolved;
      // Legacy forecast deep links using ?tab=forecasts&indicator=ameco_debt_gdp continue working
      if (def.isForecastCapable && !params.get('fc')) {
        partial.fcIndicator = resolved;
      }
    }
  }

  const rawFc = params.get('fc');
  if (rawFc) {
    partial.fcIndicator = rawFc;
  }

  const rawDeFocus = params.get('deFocus');
  if (rawDeFocus) {
    const focusParsed = GermanyFocusSchema.safeParse(rawDeFocus);
    if (focusParsed.success) partial.deFocus = focusParsed.data;
  }

  const rawOverlay = params.get('overlay');
  if (rawOverlay !== null) {
    if (rawOverlay === 'none' || rawOverlay === '') {
      partial.overlay = null;
    } else {
      const resolvedOv = resolveIndicatorId(rawOverlay);
      if (INDICATOR_MAP.has(resolvedOv) && !INDICATOR_MAP.get(resolvedOv)!.isRegional) {
        partial.overlay = resolvedOv;
      }
    }
  }

  const rawGeo = params.get('geo');
  if (rawGeo) {
    const parsedGeo = rawGeo
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    if (parsedGeo.length > 0) partial.geo = parsedGeo;
  }

  const rawFrom = params.get('from');
  if (rawFrom && isValidPeriod(rawFrom)) {
    partial.from = rawFrom.trim();
  }

  return sanitizeWorkbenchState(partial);
}
