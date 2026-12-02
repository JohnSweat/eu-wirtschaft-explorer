import { WorkbenchStateSchema, type WorkbenchState } from './schemas.js';
import { normalizeGeoCode } from './vocabulary.js';

export const DEFAULT_GITHUB_PAGES_URL =
  'https://johnsweat.github.io/eu-wirtschaft-explorer/';

export const DEFAULT_WORKBENCH_STATE: WorkbenchState = WorkbenchStateSchema.parse({});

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
  } else {
    url.searchParams.set('indicator', merged.indicator);
    if (merged.overlay) {
      url.searchParams.set('overlay', merged.overlay);
    } else {
      url.searchParams.set('overlay', 'none');
    }
    if (merged.geo.length > 0) {
      url.searchParams.set('geo', merged.geo.map(normalizeGeoCode).join(','));
    }
    url.searchParams.set('from', merged.from);
  }

  return url.toString();
}

/**
 * Parses URL query parameters back into a validated WorkbenchState.
 */
export function parseWorkbenchSearch(search: string): WorkbenchState {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);

  const rawTab = params.get('tab');
  const rawIndicator = params.get('indicator');
  const rawOverlay = params.get('overlay');
  const rawGeo = params.get('geo');
  const rawFrom = params.get('from');
  const rawMapMode = params.get('mapMode');
  const rawMapIndicator = params.get('mapIndicator');
  const rawLang = params.get('lang');

  const parsedGeo = rawGeo
    ? rawGeo
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .map(normalizeGeoCode)
    : undefined;

  const candidate: Record<string, unknown> = {};
  if (rawTab) candidate.tab = rawTab;
  if (rawIndicator) candidate.indicator = rawIndicator;
  if (rawOverlay !== null) {
    candidate.overlay = rawOverlay === 'none' || rawOverlay === '' ? null : rawOverlay;
  }
  if (parsedGeo && parsedGeo.length > 0) candidate.geo = parsedGeo;
  if (rawFrom && /^\d{4}(-\d{2})?$/.test(rawFrom)) candidate.from = rawFrom;
  if (rawMapMode) candidate.mapMode = rawMapMode;
  if (rawMapIndicator) candidate.mapIndicator = rawMapIndicator;
  if (rawLang) candidate.lang = rawLang;

  const result = WorkbenchStateSchema.safeParse(candidate);
  return result.success ? result.data : DEFAULT_WORKBENCH_STATE;
}
