import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  DATA_SOURCES,
  EU27_MAP_INDICATOR_IDS,
  EURO_AREA_CODE,
  GLOSSARY_ENTRIES,
  INDICATOR_CATALOG,
  NUTS2_MAP_INDICATOR_IDS,
  buildWorkbenchUrl,
  computePearsonCorrelation,
  computeRealInterestRateSeries,
  computeSeriesStats,
  filterPointsFrom,
  generatePlainLanguageInsights,
  getGeoLabel,
  getIndicator,
  normalizeGeoCode,
  t,
  type IndicatorDefinition,
  type Locale,
} from '@eu-wirtschaft/core';
import type { HybridDataStore } from './data-store.js';

const VALID_EU27_MAP_SET = new Set<string>(EU27_MAP_INDICATOR_IDS);
const VALID_NUTS2_MAP_SET = new Set<string>(NUTS2_MAP_INDICATOR_IDS);
const VALID_PERIOD_RE = /^\d{4}(-(0[1-9]|1[0-2])|-Q[1-4])?$/;

function dedupe(items: readonly string[]): string[] {
  return Array.from(new Set(items));
}

function formatDatasetUnavailable(def: IndicatorDefinition): string {
  if (def.requiresSecret) {
    return `Dataset "${def.id}" requires the optional free API secret ${def.requiresSecret} (not configured in this environment or snapshot). Set ${def.requiresSecret} and run "pnpm pipeline:fetch", or query key-free live alternatives such as hicp_inflation, hicp_core, hicp_energy, hicp_food, or hicp_services.`;
  }
  return `Dataset "${def.id}" could not be loaded (Wave ${def.wave}, source: ${def.source}).`;
}

export function registerEuWirtschaftCapabilities(
  server: McpServer,
  store: HybridDataStore
): void {
  // =========================================================================
  // TOOLS
  // =========================================================================

  server.tool(
    'list_indicators',
    'List available EU and OECD economic indicators across Eurostat, ECB, AMECO, Bundesbank, OECD, and Destatis with official dataset codes, optional secret requirements, and plain-language explanations.',
    {
      category: z
        .enum(['prices_rates', 'growth_labor', 'forecasts_fiscal', 'markets_germany', 'regions'])
        .optional()
        .describe('Optional category filter'),
      source: z
        .enum(['eurostat', 'ecb', 'ameco', 'bundesbank', 'eu_vocabularies', 'oecd', 'destatis'])
        .optional()
        .describe('Optional data source filter'),
      wave: z
        .union([z.literal(1), z.literal(2)])
        .optional()
        .describe('Wave 1 or Wave 2 (both active; Destatis optional via DESTATIS_API_TOKEN)'),
      lang: z.enum(['de', 'en']).default('de'),
    },
    async ({ category, source, wave, lang }) => {
      const locale: Locale = lang;
      const items = INDICATOR_CATALOG.filter((ind) => {
        if (category && ind.category !== category) return false;
        if (source && ind.source !== source) return false;
        if (wave && ind.wave !== wave) return false;
        return true;
      }).map((ind) => ({
        id: ind.id,
        title: t(ind.title, locale),
        source: ind.source,
        wave: ind.wave,
        category: ind.category,
        frequency: ind.frequency,
        unit: t(ind.unitLabel, locale),
        datasetCode: ind.datasetCode,
        isRegional: ind.isRegional,
        isForecastCapable: ind.isForecastCapable,
        requiresSecret: ind.requiresSecret ?? null,
        explanation: t(ind.shortExplanation, locale),
        defaultGeo: ind.defaultGeo,
      }));

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ count: items.length, indicators: items }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    'query_series',
    'Query EU & OECD economic time-series or NUTS-2 regional observations for an indicator and countries/regions (reads fast local JSON snapshots by default, with optional live API refresh from Eurostat/ECB/Bundesbank/AMECO/OECD).',
    {
      indicatorId: z
        .string()
        .describe('Indicator ID from list_indicators, e.g. hicp_inflation, hicp_core, oecd_cli, ecb_dfr, de_mortgage_10y, ameco_gdp_growth, nuts2_gdp_per_capita'),
      geos: z
        .array(z.string())
        .optional()
        .describe('ISO-2 country codes, aggregates (EA21, EU27, G4E, G7), international OECD codes (US, GB, JP, CN), or NUTS-2 region codes (e.g. DE21). Defaults to indicator defaultGeo.'),
      fromPeriod: z.string().default('2021').describe('Start year or period, e.g. 2021, 2021-01, or 2021-Q1'),
      limit: z.number().int().min(1).max(300).default(50).describe('Max regions to return for regional NUTS-2 queries'),
      live: z.boolean().default(false).describe('Force live fetch directly from the official API instead of snapshot'),
      lang: z.enum(['de', 'en']).default('de'),
    },
    async ({ indicatorId, geos, fromPeriod, limit, live, lang }) => {
      const def = getIndicator(indicatorId);
      if (!def) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Unknown indicatorId "${indicatorId}". Call list_indicators first.` }],
        };
      }

      const requestedGeos = geos && geos.length > 0 ? geos : [...def.defaultGeo];
      const normalizedGeos = dedupe(requestedGeos.map(normalizeGeoCode).filter(Boolean));

      if (def.isRegional) {
        const reg = await store.getRegional(indicatorId, { live });
        if (!reg) {
          return {
            isError: true,
            content: [{ type: 'text', text: formatDatasetUnavailable(def) }],
          };
        }
        const filterSet = new Set(normalizedGeos);
        const matched =
          filterSet.size === 0
            ? reg.dataset.regions
            : reg.dataset.regions.filter(
                (r) => filterSet.has(r.countryCode) || filterSet.has(r.nutsId)
              );

        if (filterSet.size > 0 && matched.length === 0) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `No NUTS-2 regions matched [${normalizedGeos.join(', ')}] in "${indicatorId}". Pass ISO-2 country codes (e.g. DE, AT) or NUTS-2 IDs (e.g. DE21, AT13).`,
              },
            ],
          };
        }

        const returned = matched.slice(0, limit);
        const singleCountry =
          normalizedGeos.length === 1 && normalizedGeos[0].length === 2
            ? normalizedGeos[0]
            : 'ALL';

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  indicator: {
                    id: def.id,
                    title: t(def.title, lang),
                    source: def.source,
                    datasetCode: def.datasetCode,
                  },
                  origin: reg.origin,
                  ...(reg.warning ? { warning: reg.warning } : {}),
                  latestPeriod: reg.dataset.latestPeriod,
                  totalMatched: matched.length,
                  returnedCount: returned.length,
                  regions: returned,
                  workbenchUrl: buildWorkbenchUrl({
                    tab: 'map',
                    mapMode: 'nuts2',
                    mapIndicator: def.id,
                    mapCountry: singleCountry,
                    lang,
                  }),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const loaded = await store.getTimeSeries(indicatorId, {
        live,
        geos: normalizedGeos,
        fromPeriod,
      });
      if (!loaded) {
        return {
          isError: true,
          content: [{ type: 'text', text: formatDatasetUnavailable(def) }],
        };
      }

      const availableGeos = Object.keys(loaded.dataset.series);
      const matchedGeos = normalizedGeos.filter((g) => loaded.dataset.series[g]);
      const missingGeos = normalizedGeos.filter((g) => !loaded.dataset.series[g]);

      if (normalizedGeos.length > 0 && matchedGeos.length === 0) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `None of the requested geos [${normalizedGeos.join(', ')}] exist in "${indicatorId}". Available geos: ${availableGeos.join(', ')}.`,
            },
          ],
        };
      }

      const effectiveGeos = matchedGeos.length > 0 ? matchedGeos : availableGeos.slice(0, 4);

      const seriesOut: Record<
        string,
        {
          label: string;
          stats: ReturnType<typeof computeSeriesStats>;
          points: ReturnType<typeof filterPointsFrom>;
        }
      > = {};
      for (const g of effectiveGeos) {
        const pts = filterPointsFrom(loaded.dataset.series[g] ?? [], fromPeriod);
        seriesOut[g] = {
          label: getGeoLabel(g, lang),
          stats: computeSeriesStats(pts),
          points: pts,
        };
      }

      const tab = def.isForecastCapable ? 'forecasts' : 'compare';
      const workbenchUrl = buildWorkbenchUrl({
        tab,
        indicator: def.id,
        overlay: def.id === 'hicp_inflation' ? 'ecb_dfr' : null,
        geo: effectiveGeos,
        from: fromPeriod.slice(0, 4),
        lang,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                indicator: {
                  id: def.id,
                  title: t(def.title, lang),
                  source: def.source,
                  datasetCode: def.datasetCode,
                  unit: t(def.unitLabel, lang),
                  explanation: t(def.shortExplanation, lang),
                },
                origin: loaded.origin,
                ...(loaded.warning ? { warning: loaded.warning } : {}),
                ...(missingGeos.length > 0 ? { missingGeos } : {}),
                fetchedAt: loaded.dataset.fetchedAt,
                series: seriesOut,
                workbenchUrl,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    'compare_countries',
    'Rank and compare EU or OECD economies on an indicator with peak/trough stats, deterministic plain-language takeaways, optional overlay comparison, and a clickable Workbench deep-link.',
    {
      indicatorId: z.string().default('hicp_inflation'),
      overlayIndicatorId: z
        .string()
        .optional()
        .describe('Optional second time-series indicator to compare against, e.g. ecb_dfr or de_bund_10y'),
      geos: z
        .array(z.string())
        .optional()
        .describe('Country/region codes to compare. Defaults to the indicator defaultGeo (e.g. EU countries or OECD global benchmarks).'),
      fromPeriod: z.string().default('2021'),
      live: z.boolean().default(false),
      lang: z.enum(['de', 'en']).default('de'),
    },
    async ({ indicatorId, overlayIndicatorId, geos, fromPeriod, live, lang }) => {
      const def = getIndicator(indicatorId);
      if (!def || def.isRegional) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Time-series indicator "${indicatorId}" not found.` }],
        };
      }

      let overlayDef: ReturnType<typeof getIndicator> | null = null;
      if (overlayIndicatorId) {
        const candidate = getIndicator(overlayIndicatorId);
        if (!candidate || candidate.isRegional) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Invalid overlayIndicatorId "${overlayIndicatorId}". Must be a non-regional time-series indicator from list_indicators.`,
              },
            ],
          };
        }
        overlayDef = candidate;
      }

      const requestedGeos = geos && geos.length > 0 ? geos : [...def.defaultGeo];
      const normalizedGeos = dedupe(requestedGeos.map(normalizeGeoCode).filter(Boolean));
      const loaded = await store.getTimeSeries(indicatorId, {
        live,
        geos: normalizedGeos,
        fromPeriod,
      });
      if (!loaded) {
        return {
          isError: true,
          content: [{ type: 'text', text: formatDatasetUnavailable(def) }],
        };
      }

      const overlayLoaded = overlayDef
        ? await store.getTimeSeries(overlayDef.id, { live, fromPeriod })
        : null;

      const availableGeos = Object.keys(loaded.dataset.series);
      const matchedGeos = normalizedGeos.filter((g) => loaded.dataset.series[g]);
      const missingGeos = normalizedGeos.filter((g) => !loaded.dataset.series[g]);

      if (matchedGeos.length === 0) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `None of [${normalizedGeos.join(', ')}] have data in "${indicatorId}". Available geos: ${availableGeos.join(', ')}.`,
            },
          ],
        };
      }

      const ranking = matchedGeos
        .map((g) => {
          const stats = computeSeriesStats(loaded.dataset.series[g], fromPeriod);
          return {
            geo: g,
            name: getGeoLabel(g, lang),
            latestPeriod: stats?.latest.period,
            latestValue: stats?.latest.value,
            peakPeriod: stats?.max.period,
            peakValue: stats?.max.value,
            minValue: stats?.min.value,
            deltaFromStart: stats ? Number(stats.deltaFromStart.toFixed(2)) : null,
            deltaFromPeak: stats ? Number(stats.deltaFromPeak.toFixed(2)) : null,
            forecastEndPeriod: stats?.lastForecastPoint?.period,
            forecastEndValue: stats?.lastForecastPoint?.value,
          };
        })
        .sort((a, b) => (b.latestValue ?? -Infinity) - (a.latestValue ?? -Infinity));

      const insights = generatePlainLanguageInsights({
        indicator: def,
        dataset: loaded.dataset,
        geos: matchedGeos,
        fromPeriod,
        locale: lang,
        overlayIndicator: overlayDef,
        overlayDataset: overlayLoaded?.dataset ?? null,
      });

      const workbenchUrl = buildWorkbenchUrl({
        tab: def.isForecastCapable ? 'forecasts' : 'compare',
        indicator: def.id,
        overlay: overlayDef?.id ?? null,
        geo: matchedGeos,
        from: fromPeriod.slice(0, 4),
        lang,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                indicator: t(def.title, lang),
                source: `${def.source} (${def.datasetCode})`,
                origin: loaded.origin,
                ...(loaded.warning ? { warning: loaded.warning } : {}),
                ...(missingGeos.length > 0 ? { missingGeos } : {}),
                ranking,
                insights: insights.map((i) => i.text),
                workbenchUrl,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    'compute_macro_stats',
    'Compute specialized macro metrics: real interest rate (ECB policy rate minus HICP inflation), Pearson correlation between two indicators (supports automatic monthly-to-quarterly alignment), or Maastricht fiscal threshold check (60% debt / -3% deficit, realized + 2028 forecast).',
    {
      mode: z.enum(['real_rate', 'correlation', 'maastricht_check']),
      geo: z.string().default('DE').describe('Primary country code or EA21/EA20'),
      indicatorA: z.string().default('de_mortgage_10y').describe('Used for correlation mode'),
      indicatorB: z.string().default('de_bund_10y').describe('Used for correlation mode'),
      fromPeriod: z.string().default('2021'),
      lang: z.enum(['de', 'en']).default('de'),
    },
    async ({ mode, geo, indicatorA, indicatorB, fromPeriod, lang }) => {
      const targetGeo = normalizeGeoCode(geo);

      if (mode === 'real_rate') {
        const [hicp, ecb] = await Promise.all([
          store.getTimeSeries('hicp_inflation'),
          store.getTimeSeries('ecb_dfr'),
        ]);
        if (!hicp || !ecb) {
          return {
            isError: true,
            content: [{ type: 'text', text: 'Failed to load HICP or ECB DFR data.' }],
          };
        }
        const infPts = hicp.dataset.series[targetGeo];
        const ratePts =
          ecb.dataset.series[EURO_AREA_CODE] ?? Object.values(ecb.dataset.series)[0];
        if (!infPts || !ratePts) {
          return {
            isError: true,
            content: [{ type: 'text', text: `No HICP inflation data found for "${targetGeo}".` }],
          };
        }
        const realSeries = computeRealInterestRateSeries(ratePts, infPts, fromPeriod);
        if (realSeries.length === 0) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `No overlapping inflation and ECB policy rate periods for "${targetGeo}" from "${fromPeriod}".`,
              },
            ],
          };
        }

        const latest = realSeries[realSeries.length - 1];
        const minReal = realSeries.reduce(
          (m, p) => (p.realRate < m.realRate ? p : m),
          realSeries[0]
        );
        const maxReal = realSeries.reduce(
          (m, p) => (p.realRate > m.realRate ? p : m),
          realSeries[0]
        );

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  mode,
                  geo: targetGeo,
                  country: getGeoLabel(targetGeo, lang),
                  latest,
                  lowestRealRate: minReal,
                  highestRealRate: maxReal,
                  recentPoints: realSeries.slice(-12),
                  workbenchUrl: buildWorkbenchUrl({
                    tab: 'compare',
                    indicator: 'hicp_inflation',
                    overlay: 'ecb_dfr',
                    geo: dedupe([targetGeo, EURO_AREA_CODE]),
                    from: fromPeriod.slice(0, 4),
                    lang,
                  }),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      if (mode === 'correlation') {
        const defA = getIndicator(indicatorA);
        const defB = getIndicator(indicatorB);
        if (!defA || defA.isRegional) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Invalid indicatorA "${indicatorA}". Must be a non-regional time-series indicator.`,
              },
            ],
          };
        }
        if (!defB || defB.isRegional) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Invalid indicatorB "${indicatorB}". Must be a non-regional time-series indicator.`,
              },
            ],
          };
        }

        const [a, b] = await Promise.all([
          store.getTimeSeries(defA.id),
          store.getTimeSeries(defB.id),
        ]);
        if (!a || !b) {
          const msg = !a ? formatDatasetUnavailable(defA) : formatDatasetUnavailable(defB);
          return {
            isError: true,
            content: [{ type: 'text', text: msg }],
          };
        }

        const resolveSeriesGeo = (
          series: Record<string, { period: string; value: number }[]>,
          indId: string
        ): { resolvedGeo: string | null; note?: string } => {
          if (series[targetGeo]) return { resolvedGeo: targetGeo };
          const keys = Object.keys(series);
          // Only allow automatic Euro Area benchmark fallback (e.g. ecb_dfr / eur_usd)
          if (keys.length === 1 && keys[0] === EURO_AREA_CODE) {
            return {
              resolvedGeo: EURO_AREA_CODE,
              note: `${indId} is a Euro Area-wide benchmark (${EURO_AREA_CODE}).`,
            };
          }
          return { resolvedGeo: null };
        };

        const resA = resolveSeriesGeo(a.dataset.series, defA.id);
        const resB = resolveSeriesGeo(b.dataset.series, defB.id);

        if (!resA.resolvedGeo) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Indicator "${defA.id}" does not contain geo "${targetGeo}". Available geos: ${Object.keys(a.dataset.series).join(', ')}.`,
              },
            ],
          };
        }
        if (!resB.resolvedGeo) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Indicator "${defB.id}" does not contain geo "${targetGeo}". Available geos: ${Object.keys(b.dataset.series).join(', ')}.`,
              },
            ],
          };
        }

        const ptsA = a.dataset.series[resA.resolvedGeo] ?? [];
        const ptsB = b.dataset.series[resB.resolvedGeo] ?? [];
        const corr = computePearsonCorrelation(ptsA, ptsB, fromPeriod);
        const notes = [resA.note, resB.note].filter(Boolean);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  mode,
                  geo: targetGeo,
                  indicatorA: defA.id,
                  indicatorB: defB.id,
                  resolvedGeoA: resA.resolvedGeo,
                  resolvedGeoB: resB.resolvedGeo,
                  frequencyA: defA.frequency,
                  frequencyB: defB.frequency,
                  fromPeriod,
                  correlation: corr,
                  ...(!corr
                    ? {
                        reason: `Fewer than 3 overlapping observations between ${defA.id} (${defA.frequency}) and ${defB.id} (${defB.frequency}) since ${fromPeriod}.`,
                      }
                    : {}),
                  ...(notes.length > 0 ? { notes } : {}),
                  workbenchUrl: buildWorkbenchUrl({
                    tab: 'compare',
                    indicator: defA.id,
                    overlay: defB.id,
                    geo: [resA.resolvedGeo],
                    from: fromPeriod.slice(0, 4),
                    lang,
                  }),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      // maastricht_check
      const [debt, fiscal] = await Promise.all([
        store.getTimeSeries('ameco_debt_gdp'),
        store.getTimeSeries('ameco_fiscal_balance'),
      ]);
      if (!debt || !fiscal) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Failed to load AMECO fiscal datasets.' }],
        };
      }
      const debtPts = debt.dataset.series[targetGeo] ?? [];
      const fiscalPts = fiscal.dataset.series[targetGeo] ?? [];
      if (debtPts.length === 0 && fiscalPts.length === 0) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `No AMECO fiscal data found for "${targetGeo}". Available geos: ${Object.keys(debt.dataset.series).join(', ')}.`,
            },
          ],
        };
      }

      const debtActuals = debtPts.filter((p) => !p.isForecast);
      const fiscalActuals = fiscalPts.filter((p) => !p.isForecast);
      const latestActualDebt = debtActuals[debtActuals.length - 1] ?? null;
      const latestActualFiscal = fiscalActuals[fiscalActuals.length - 1] ?? null;
      const projectedDebt = debtPts[debtPts.length - 1] ?? null;
      const projectedFiscal = fiscalPts[fiscalPts.length - 1] ?? null;

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                mode,
                geo: targetGeo,
                country: getGeoLabel(targetGeo, lang),
                maastrichtRules: { maxDebtPctGdp: 60, minFiscalBalancePctGdp: -3 },
                latestActualDebt: latestActualDebt
                  ? { ...latestActualDebt, exceeds60PctRule: latestActualDebt.value > 60 }
                  : null,
                latestActualFiscalBalance: latestActualFiscal
                  ? { ...latestActualFiscal, breachesMinus3PctRule: latestActualFiscal.value < -3 }
                  : null,
                projectedDebt: projectedDebt
                  ? { ...projectedDebt, exceeds60PctRule: projectedDebt.value > 60 }
                  : null,
                projectedFiscalBalance: projectedFiscal
                  ? { ...projectedFiscal, breachesMinus3PctRule: projectedFiscal.value < -3 }
                  : null,
                workbenchUrl: buildWorkbenchUrl({
                  tab: 'forecasts',
                  indicator: 'ameco_debt_gdp',
                  overlay: null,
                  geo: dedupe([targetGeo, 'DE', 'FR', 'IT', EURO_AREA_CODE]),
                  from: '2015',
                  lang,
                }),
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    'build_workbench_link',
    'Generate a direct clickable GitHub Pages URL for eu-wirtschaft-explorer that preloads the exact tab, indicator, overlay, countries, start year, map country filter, and language.',
    {
      tab: z.enum(['overview', 'compare', 'map', 'forecasts', 'germany']).default('compare'),
      indicator: z.string().default('hicp_inflation'),
      overlay: z.string().nullable().optional(),
      geos: z.array(z.string()).optional(),
      fromYear: z.string().default('2021'),
      mapMode: z.enum(['eu27', 'nuts2']).default('eu27'),
      mapIndicator: z.string().optional(),
      mapCountry: z.string().default('ALL'),
      lang: z.enum(['de', 'en']).default('de'),
    },
    async ({ tab, indicator, overlay, geos, fromYear, mapMode, mapIndicator, mapCountry, lang }) => {
      if (!VALID_PERIOD_RE.test(fromYear)) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Invalid fromYear "${fromYear}". Expected YYYY, YYYY-MM, or YYYY-Q1..Q4.`,
            },
          ],
        };
      }

      const def = getIndicator(indicator);
      if (!def || def.isRegional) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Invalid indicator "${indicator}". Must be a non-regional time-series indicator from list_indicators.`,
            },
          ],
        };
      }

      let resolvedOverlay: string | null =
        overlay !== undefined
          ? overlay
          : indicator === 'hicp_inflation'
            ? 'ecb_dfr'
            : null;
      if (resolvedOverlay !== null) {
        const ovDef = getIndicator(resolvedOverlay);
        if (!ovDef || ovDef.isRegional) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Invalid overlay "${resolvedOverlay}". Must be null or a non-regional time-series indicator.`,
              },
            ],
          };
        }
        if (resolvedOverlay === indicator) {
          resolvedOverlay = null;
        }
      }

      const resolvedMapIndicator =
        mapIndicator ?? (mapMode === 'nuts2' ? 'nuts2_gdp_per_capita' : 'hicp_inflation');
      if (
        tab === 'map' &&
        ((mapMode === 'nuts2' && !VALID_NUTS2_MAP_SET.has(resolvedMapIndicator)) ||
          (mapMode === 'eu27' && !VALID_EU27_MAP_SET.has(resolvedMapIndicator)))
      ) {
        const allowed =
          mapMode === 'nuts2'
            ? Array.from(VALID_NUTS2_MAP_SET)
            : Array.from(VALID_EU27_MAP_SET);
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Invalid mapIndicator "${resolvedMapIndicator}" for mapMode "${mapMode}". Allowed: ${allowed.join(', ')}.`,
            },
          ],
        };
      }

      const resolvedGeos = geos && geos.length > 0 ? geos : [...def.defaultGeo];
      const url = buildWorkbenchUrl({
        tab,
        indicator,
        overlay: resolvedOverlay,
        geo: dedupe(resolvedGeos.map(normalizeGeoCode).filter(Boolean)),
        from: fromYear,
        mapMode,
        mapIndicator: resolvedMapIndicator,
        mapCountry,
        lang,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ url }, null, 2),
          },
        ],
      };
    }
  );

  // =========================================================================
  // RESOURCES
  // =========================================================================

  server.resource(
    'eu-glossary',
    'eu://glossary',
    {
      description: 'Bilingual (DE/EN) plain-language economics & EU Open Data glossary.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(GLOSSARY_ENTRIES, null, 2),
        },
      ],
    })
  );

  server.resource(
    'eu-sources',
    'eu://sources',
    {
      description: 'Metadata and live snapshot status for all 7 EU & OECD Open Data sources (Eurostat, ECB, AMECO, Bundesbank, EU Vocabularies, OECD, Destatis).',
      mimeType: 'application/json',
    },
    async (uri) => {
      const manifest = await store.loadManifest();
      const statusMap = new Map(manifest?.sources.map((s) => [s.source, s]) ?? []);
      const enriched = DATA_SOURCES.map((src) => {
        const live = statusMap.get(src.id);
        return {
          ...src,
          status: live?.status ?? (src.wave === 1 ? 'active' : 'planned'),
          indicatorCount: live?.indicatorCount ?? 0,
          ...(live?.lastFetchedAt ? { lastFetchedAt: live.lastFetchedAt } : {}),
          ...(live?.note ? { note: live.note } : {}),
        };
      });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(enriched, null, 2),
          },
        ],
      };
    }
  );

  server.resource(
    'eu-manifest',
    'eu://manifest',
    {
      description: 'Live snapshot freshness manifest showing dataset timestamps, coverage, and latest periods.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const manifest = await store.loadManifest();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(manifest ?? { status: 'no_local_snapshot_found' }, null, 2),
          },
        ],
      };
    }
  );

  // =========================================================================
  // PROMPTS
  // =========================================================================

  server.prompt(
    'inflation_rate_check',
    'Compare HICP inflation, ECB Deposit Facility Rate, and resulting real interest rates for EU countries since a given start year.',
    {
      countries: z.string().default(`AT,DE,ES,${EURO_AREA_CODE}`).describe('Comma-separated ISO-2 codes'),
      fromYear: z.string().default('2021').describe('Start year'),
    },
    ({ countries, fromYear }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Vergleiche die HVPI-Inflation (hicp_inflation) für ${countries} seit ${fromYear} mit dem EZB-Leitzins (ecb_dfr). Nutze compare_countries und compute_macro_stats (mode: "real_rate"), erkläre die Ergebnisse leicht verständlich ohne Fachjargon und liefere am Ende den klickbaren Workbench-Deep-Link aus build_workbench_link.`,
          },
        },
      ],
    })
  );

  server.prompt(
    'country_macro_briefing',
    'Generate a concise, plain-language macroeconomic briefing for an EU country across inflation, GDP, unemployment, and EU Commission AMECO forecasts through 2028.',
    {
      country: z.string().default('DE').describe('ISO-2 country code, e.g. DE, AT, ES, FR'),
    },
    ({ country }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Erstelle ein kompaktes, leicht verständliches Makro-Briefing für ${country} im Vergleich zur Eurozone (${EURO_AREA_CODE}). Frage dazu Inflation (hicp_inflation), BIP-Wachstum (gdp_growth_q), Arbeitslosigkeit (unemployment_m), EU-Prognosen bis 2028 (ameco_gdp_growth) sowie den Maastricht-Check (compute_macro_stats mode: "maastricht_check") ab und füge einen klickbaren Workbench-Link hinzu.`,
          },
        },
      ],
    })
  );

  server.prompt(
    'de_mortgage_vs_ecb',
    'Analyze how ECB policy rates and 10-year German Bund yields transmit to German >10-year residential mortgage rates.',
    {
      fromYear: z.string().default('2019').describe('Start year'),
    },
    ({ fromYear }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Untersuche für Deutschland seit ${fromYear}, wie stark deutsche Bauzinsen (de_mortgage_10y) mit der 10-Jahres-Bundesanleihe (de_bund_10y) im Vergleich zum EZB-Leitzins (ecb_dfr) zusammenhängen. Berechne beide Korrelationen via compute_macro_stats (mode: "correlation"), erkläre den Unterschied laienverständlich und erzeuge den passenden Workbench-Link (tab: "germany", fromYear: "${fromYear}").`,
          },
        },
      ],
    })
  );

  server.prompt(
    'global_leading_indicators',
    'Compare OECD Composite Leading Indicators (CLI) for Major 4 European economies against US, UK, Japan, China, and G7.',
    {
      fromYear: z.string().default('2019').describe('Start year'),
    },
    ({ fromYear }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Vergleiche den OECD-Konjunkturfrühindikator (oecd_cli) seit ${fromYear} für DE, FR, IT, ES, US, GB, JP, CN und G7 via compare_countries. Erkläre verständlich, welche Regionen über der Trendlinie von 100 liegen und wohin die Konjunktur dreht, und liefere einen klickbaren Workbench-Link (indicator: "oecd_cli").`,
          },
        },
      ],
    })
  );
}
