import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  DATA_SOURCES,
  GLOSSARY_ENTRIES,
  INDICATOR_CATALOG,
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
  type Locale,
} from '@eu-wirtschaft/core';
import type { HybridDataStore } from './data-store.js';

export function registerEuWirtschaftCapabilities(
  server: McpServer,
  store: HybridDataStore
): void {
  // =========================================================================
  // TOOLS
  // =========================================================================

  server.tool(
    'list_indicators',
    'List available EU economic indicators across Eurostat, ECB, AMECO, Bundesbank, OECD, and Destatis with official dataset codes and plain-language explanations.',
    {
      category: z
        .enum(['prices_rates', 'growth_labor', 'forecasts_fiscal', 'markets_germany', 'regions'])
        .optional()
        .describe('Optional category filter'),
      source: z
        .enum(['eurostat', 'ecb', 'ameco', 'bundesbank', 'eu_vocabularies', 'oecd', 'destatis'])
        .optional()
        .describe('Optional data source filter'),
      wave: z.union([z.literal(1), z.literal(2)]).optional().describe('Wave 1 (active) or Wave 2'),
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
    'Query EU economic time-series observations for an indicator and countries (reads fast local JSON snapshots by default, with optional live API refresh from Eurostat/ECB/Bundesbank/AMECO).',
    {
      indicatorId: z.string().describe('Indicator ID from list_indicators, e.g. hicp_inflation, ecb_dfr, de_mortgage_10y, ameco_gdp_growth'),
      geos: z.array(z.string()).default(['AT', 'DE', 'ES', 'EA20']).describe('ISO-2 country codes or aggregates (EA20, EU27)'),
      fromPeriod: z.string().default('2021').describe('Start year or period, e.g. 2021 or 2021-01'),
      live: z.boolean().default(false).describe('Force live fetch directly from the official EU API instead of snapshot'),
      lang: z.enum(['de', 'en']).default('de'),
    },
    async ({ indicatorId, geos, fromPeriod, live, lang }) => {
      const def = getIndicator(indicatorId);
      if (!def) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Unknown indicatorId "${indicatorId}". Call list_indicators first.` }],
        };
      }
      if (def.isRegional) {
        const reg = await store.getRegional(indicatorId, { live });
        if (!reg) {
          return {
            isError: true,
            content: [{ type: 'text', text: `Regional dataset "${indicatorId}" unavailable.` }],
          };
        }
        const normalizedCountries = new Set(geos.map(normalizeGeoCode));
        const filtered = reg.dataset.regions
          .filter((r) => normalizedCountries.size === 0 || normalizedCountries.has(r.countryCode))
          .slice(0, 40);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  indicator: { id: def.id, title: t(def.title, lang), source: def.source, datasetCode: def.datasetCode },
                  origin: reg.origin,
                  latestPeriod: reg.dataset.latestPeriod,
                  regions: filtered,
                  workbenchUrl: buildWorkbenchUrl({ tab: 'map', mapMode: 'nuts2', mapIndicator: def.id, lang }),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const normalizedGeos = geos.map(normalizeGeoCode);
      const loaded = await store.getTimeSeries(indicatorId, { live, geos: normalizedGeos, fromPeriod });
      if (!loaded) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Dataset "${indicatorId}" could not be loaded (Wave ${def.wave}).` }],
        };
      }

      const availableGeos = Object.keys(loaded.dataset.series);
      const effectiveGeos =
        normalizedGeos.filter((g) => loaded.dataset.series[g]).length > 0
          ? normalizedGeos.filter((g) => loaded.dataset.series[g])
          : availableGeos.slice(0, 4);

      const seriesOut: Record<string, { label: string; stats: ReturnType<typeof computeSeriesStats>; points: ReturnType<typeof filterPointsFrom> }> = {};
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
    'Rank and compare EU countries on an indicator with peak/trough stats, deterministic plain-language takeaways, optional overlay comparison, and a clickable Workbench deep-link.',
    {
      indicatorId: z.string().default('hicp_inflation'),
      overlayIndicatorId: z.string().optional().describe('Optional second indicator to compare against, e.g. ecb_dfr or de_bund_10y'),
      geos: z.array(z.string()).default(['AT', 'DE', 'ES', 'EA20']),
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

      const normalizedGeos = geos.map(normalizeGeoCode);
      const loaded = await store.getTimeSeries(indicatorId, { live, geos: normalizedGeos, fromPeriod });
      if (!loaded) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Could not load dataset for "${indicatorId}".` }],
        };
      }

      const overlayDef = overlayIndicatorId ? getIndicator(overlayIndicatorId) ?? null : null;
      const overlayLoaded = overlayDef
        ? await store.getTimeSeries(overlayDef.id, { live, fromPeriod })
        : null;

      const ranking = normalizedGeos
        .filter((g) => loaded.dataset.series[g])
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
        geos: normalizedGeos,
        fromPeriod,
        locale: lang,
        overlayIndicator: overlayDef,
        overlayDataset: overlayLoaded?.dataset ?? null,
      });

      const workbenchUrl = buildWorkbenchUrl({
        tab: def.isForecastCapable ? 'forecasts' : 'compare',
        indicator: def.id,
        overlay: overlayDef?.id ?? null,
        geo: normalizedGeos,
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
    'Compute specialized macro metrics: real interest rate (ECB policy rate minus HICP inflation), Pearson correlation between two indicators, or Maastricht fiscal threshold check (60% debt / -3% deficit).',
    {
      mode: z.enum(['real_rate', 'correlation', 'maastricht_check']),
      geo: z.string().default('DE').describe('Primary country code or EA20'),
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
          return { isError: true, content: [{ type: 'text', text: 'Failed to load HICP or ECB DFR data.' }] };
        }
        const infPts = hicp.dataset.series[targetGeo];
        const ratePts = ecb.dataset.series.EA20;
        if (!infPts || !ratePts) {
          return { isError: true, content: [{ type: 'text', text: `No HICP data found for ${targetGeo}.` }] };
        }
        const realSeries = computeRealInterestRateSeries(ratePts, infPts, fromPeriod);
        const latest = realSeries[realSeries.length - 1];
        const minReal = realSeries.reduce((m, p) => (p.realRate < m.realRate ? p : m), realSeries[0]);
        const maxReal = realSeries.reduce((m, p) => (p.realRate > m.realRate ? p : m), realSeries[0]);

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
                    geo: [targetGeo, 'EA20'],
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
        const [a, b] = await Promise.all([
          store.getTimeSeries(indicatorA),
          store.getTimeSeries(indicatorB),
        ]);
        if (!a || !b) {
          return { isError: true, content: [{ type: 'text', text: 'Failed to load one or both indicators.' }] };
        }
        const ptsA = a.dataset.series[targetGeo] ?? Object.values(a.dataset.series)[0] ?? [];
        const ptsB = b.dataset.series[targetGeo] ?? Object.values(b.dataset.series)[0] ?? [];
        const corr = computePearsonCorrelation(ptsA, ptsB, fromPeriod);

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  mode,
                  geo: targetGeo,
                  indicatorA,
                  indicatorB,
                  fromPeriod,
                  correlation: corr,
                  workbenchUrl: buildWorkbenchUrl({
                    tab: 'compare',
                    indicator: indicatorA,
                    overlay: indicatorB,
                    geo: [targetGeo],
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
        return { isError: true, content: [{ type: 'text', text: 'Failed to load AMECO fiscal datasets.' }] };
      }
      const debtPts = debt.dataset.series[targetGeo] ?? [];
      const fiscalPts = fiscal.dataset.series[targetGeo] ?? [];
      const latestDebt = debtPts[debtPts.length - 1];
      const latestFiscal = fiscalPts[fiscalPts.length - 1];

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
                projectedDebt: latestDebt
                  ? { ...latestDebt, exceeds60PctRule: latestDebt.value > 60 }
                  : null,
                projectedFiscalBalance: latestFiscal
                  ? { ...latestFiscal, breachesMinus3PctRule: latestFiscal.value < -3 }
                  : null,
                workbenchUrl: buildWorkbenchUrl({
                  tab: 'forecasts',
                  indicator: 'ameco_debt_gdp',
                  overlay: null,
                  geo: [targetGeo, 'DE', 'FR', 'IT', 'EA20'],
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
    'Generate a direct clickable GitHub Pages URL for eu-wirtschaft-explorer that preloads the exact tab, indicator, overlay, countries, start year, and language.',
    {
      tab: z.enum(['overview', 'compare', 'map', 'forecasts', 'germany']).default('compare'),
      indicator: z.string().default('hicp_inflation'),
      overlay: z.string().nullable().default('ecb_dfr'),
      geos: z.array(z.string()).default(['AT', 'DE', 'ES', 'EA20']),
      fromYear: z.string().default('2021'),
      mapMode: z.enum(['eu27', 'nuts2']).default('eu27'),
      mapIndicator: z.string().default('hicp_inflation'),
      lang: z.enum(['de', 'en']).default('de'),
    },
    async ({ tab, indicator, overlay, geos, fromYear, mapMode, mapIndicator, lang }) => {
      const url = buildWorkbenchUrl({
        tab,
        indicator,
        overlay,
        geo: geos.map(normalizeGeoCode),
        from: fromYear,
        mapMode,
        mapIndicator,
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
      description: 'Metadata for all 7 EU Open Data sources (Eurostat, ECB, AMECO, Bundesbank, EU Vocabularies, OECD, Destatis).',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(DATA_SOURCES, null, 2),
        },
      ],
    })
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
      countries: z.string().default('AT,DE,ES,EA20').describe('Comma-separated ISO-2 codes'),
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
            text: `Erstelle ein kompaktes, leicht verständliches Makro-Briefing für ${country} im Vergleich zur Eurozone (EA20). Frage dazu Inflation (hicp_inflation), BIP-Wachstum (gdp_growth_q), Arbeitslosigkeit (unemployment_m), EU-Prognosen bis 2028 (ameco_gdp_growth) sowie den Maastricht-Check (compute_macro_stats mode: "maastricht_check") ab und füge einen klickbaren Workbench-Link hinzu.`,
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
            text: `Untersuche für Deutschland seit ${fromYear}, wie stark deutsche Bauzinsen (de_mortgage_10y) mit der 10-Jahres-Bundesanleihe (de_bund_10y) im Vergleich zum EZB-Leitzins (ecb_dfr) zusammenhängen. Berechne beide Korrelationen via compute_macro_stats (mode: "correlation"), erkläre den Unterschied laienverständlich und erzeuge den passenden Workbench-Link (tab: "germany").`,
          },
        },
      ],
    })
  );
}
