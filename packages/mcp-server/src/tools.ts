import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  DataSourceIdSchema,
  EU27_MAP_INDICATOR_IDS,
  EURO_AREA_CODE,
  GermanyFocusSchema,
  INDICATOR_CATALOG,
  IndicatorCategorySchema,
  LocaleSchema,
  NUTS2_MAP_INDICATOR_IDS,
  PeriodSchema,
  WorkbenchTabSchema,
  buildWorkbenchUrl,
  checkMaastricht,
  classifyRealRate,
  computePearsonCorrelationDetailed,
  computeRealInterestRateSeries,
  computeSeriesStats,
  filterPointsFrom,
  findCommonLatestPeriod,
  generatePlainLanguageInsights,
  getGeoLabel,
  getIndicator,
  isEcbRateApplicable,
  isIndicatorAvailable,
  normalizeGeoCode,
  resolveOverlayGeo,
  resolveTabForIndicator,
  selectEuroAreaSeries,
  t,
  type Locale,
} from '@eu-wirtschaft/core';
import type { HybridDataStore, Provenance } from './data-store.js';
import {
  READONLY_LIVE_ANNOTATIONS,
  READONLY_LOCAL_ANNOTATIONS,
  dedupe,
  errorResult,
  formatDatasetUnavailable,
  textResult,
} from './tools/helpers.js';
import { registerResourcesAndPrompts } from './tools/resources-prompts.js';

const VALID_EU27_MAP_SET = new Set<string>(EU27_MAP_INDICATOR_IDS);
const VALID_NUTS2_MAP_SET = new Set<string>(NUTS2_MAP_INDICATOR_IDS);

export function registerEuWirtschaftCapabilities(
  server: McpServer,
  store: HybridDataStore
): void {
  // =========================================================================
  // TOOLS (Modern registerTool API + ReadOnly annotations + Compact JSON)
  // =========================================================================

  server.registerTool(
    'list_indicators',
    {
      title: 'List EU & OECD Economic Indicators',
      description:
        'List available EU and OECD economic indicators across Eurostat, ECB, AMECO, Bundesbank, OECD, and Destatis with official dataset codes, live availability, and plain-language explanations.',
      inputSchema: {
        category: IndicatorCategorySchema.optional().describe('Optional category filter'),
        source: DataSourceIdSchema.optional().describe('Optional data source filter'),
        wave: z
          .union([z.literal(1), z.literal(2)])
          .optional()
          .describe('Optional Wave 1 or Wave 2 filter'),
        lang: LocaleSchema.default('de'),
      },
      annotations: READONLY_LOCAL_ANNOTATIONS,
    },
    async ({ category, source, wave, lang }) => {
      const locale: Locale = lang;
      const manifest = await store.loadManifest();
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
        unit: ind.unit,
        unitLabel: t(ind.unitLabel, locale),
        datasetCode: ind.datasetCode,
        isRegional: ind.isRegional,
        isForecastCapable: ind.isForecastCapable,
        higherIsBetter: ind.higherIsBetter,
        ...(ind.targetValue !== undefined ? { targetValue: ind.targetValue } : {}),
        requiresSecret: ind.requiresSecret ?? null,
        available: isIndicatorAvailable(ind, manifest),
        explanation: t(ind.shortExplanation, locale),
        defaultGeo: ind.defaultGeo,
      }));

      return textResult({ count: items.length, indicators: items });
    }
  );

  server.registerTool(
    'query_series',
    {
      title: 'Query Economic Time Series or NUTS-2 Regions',
      description:
        'Query EU & OECD economic time-series or NUTS-2 regional observations (reads fast local snapshots by default, with optional live API refresh). Supports fromPeriod, toPeriod, maxPointsPerGeo truncation, and geos:["ALL"] for regional queries.',
      inputSchema: {
        indicatorId: z
          .string()
          .describe(
            'Indicator ID from list_indicators, e.g. hicp_inflation, hicp_core, hicp_neig, oecd_cli, ecb_dfr, de_mortgage_10y, ameco_gdp_growth, nuts2_gdp_per_capita'
          ),
        geos: z
          .array(z.string())
          .optional()
          .describe(
            'ISO-2 codes, aggregates (EA21, EU27, G4E, G7), international OECD codes (US, GB, JP, CN), NUTS-2 codes (DE21), or ["ALL"] for all NUTS-2 regions.'
          ),
        fromPeriod: PeriodSchema.default('2021').describe(
          'Start period (YYYY, YYYY-MM, or YYYY-Q1..Q4)'
        ),
        toPeriod: PeriodSchema.optional().describe(
          'Optional inclusive end period (YYYY, YYYY-MM, or YYYY-Q1..Q4)'
        ),
        maxPointsPerGeo: z
          .number()
          .int()
          .min(1)
          .max(240)
          .default(60)
          .describe('Maximum data points returned per geo (most recent points kept when truncated)'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(300)
          .default(50)
          .describe('Max regions to return for regional NUTS-2 queries'),
        live: z
          .boolean()
          .default(false)
          .describe('Force live fetch directly from the official API instead of snapshot'),
        lang: LocaleSchema.default('de'),
      },
      annotations: READONLY_LIVE_ANNOTATIONS,
    },
    async ({ indicatorId, geos, fromPeriod, toPeriod, maxPointsPerGeo, limit, live, lang }) => {
      const def = getIndicator(indicatorId);
      if (!def) {
        return errorResult(`Unknown indicatorId "${indicatorId}". Call list_indicators first.`);
      }

      const basePagesUrl = await store.resolveBasePagesUrl();
      const requestedGeos = geos && geos.length > 0 ? geos : [...def.defaultGeo];
      const wantsAllRegional =
        def.isRegional &&
        (requestedGeos.some((g) => g.trim().toUpperCase() === 'ALL') ||
          (!geos || geos.length === 0));
      const normalizedGeos = dedupe(
        requestedGeos
          .filter((g) => g.trim().toUpperCase() !== 'ALL')
          .map(normalizeGeoCode)
          .filter(Boolean)
      );

      if (def.isRegional) {
        const reg = await store.getRegional(def.id, { live });
        if (!reg) {
          return errorResult(formatDatasetUnavailable(def));
        }

        const filterSet = wantsAllRegional ? new Set<string>() : new Set(normalizedGeos);
        const matched =
          filterSet.size === 0
            ? reg.dataset.regions
            : reg.dataset.regions.filter(
                (r) => filterSet.has(r.countryCode) || filterSet.has(r.nutsId)
              );

        if (filterSet.size > 0 && matched.length === 0) {
          return errorResult(
            `No NUTS-2 regions matched [${normalizedGeos.join(', ')}] in "${def.id}". Pass ["ALL"], ISO-2 country codes (e.g. DE, AT), or NUTS-2 IDs (e.g. DE21, AT13).`
          );
        }

        const returned = matched.slice(0, limit);
        const singleCountry =
          !wantsAllRegional && normalizedGeos.length === 1 && normalizedGeos[0].length === 2
            ? normalizedGeos[0]
            : 'ALL';

        return textResult({
          indicator: {
            id: def.id,
            title: t(def.title, lang),
            source: def.source,
            datasetCode: def.datasetCode,
            unit: def.unit,
            unitLabel: t(def.unitLabel, lang),
          },
          origin: reg.origin,
          sources: [reg.provenance],
          ...(reg.warning ? { warning: reg.warning } : {}),
          latestPeriod: reg.dataset.latestPeriod,
          totalMatched: matched.length,
          returnedCount: returned.length,
          truncated: matched.length > returned.length,
          regions: returned,
          workbenchUrl: buildWorkbenchUrl(
            {
              tab: 'map',
              mapMode: 'nuts2',
              mapIndicator: def.id,
              mapCountry: singleCountry,
              lang,
            },
            basePagesUrl
          ),
        });
      }

      const loaded = await store.getTimeSeries(def.id, {
        live,
        geos: normalizedGeos,
        fromPeriod,
      });
      if (!loaded) {
        return errorResult(formatDatasetUnavailable(def));
      }

      const availableGeos = Object.keys(loaded.dataset.series);
      const matchedGeos = normalizedGeos.filter((g) => loaded.dataset.series[g]);
      const missingGeos = normalizedGeos.filter((g) => !loaded.dataset.series[g]);

      if (normalizedGeos.length > 0 && matchedGeos.length === 0) {
        return errorResult(
          `None of the requested geos [${normalizedGeos.join(', ')}] exist in "${def.id}". Available geos: ${availableGeos.join(', ')}.`
        );
      }

      const effectiveGeos = matchedGeos.length > 0 ? matchedGeos : availableGeos.slice(0, 4);
      let anyTruncated = false;

      const seriesOut: Record<
        string,
        {
          label: string;
          stats: ReturnType<typeof computeSeriesStats>;
          totalPoints: number;
          truncated: boolean;
          points: ReturnType<typeof filterPointsFrom>;
        }
      > = {};

      for (const g of effectiveGeos) {
        const filtered = filterPointsFrom(loaded.dataset.series[g] ?? [], fromPeriod, toPeriod);
        const truncated = filtered.length > maxPointsPerGeo;
        if (truncated) anyTruncated = true;
        seriesOut[g] = {
          label: getGeoLabel(g, lang),
          stats: computeSeriesStats(filtered),
          totalPoints: filtered.length,
          truncated,
          points: truncated ? filtered.slice(-maxPointsPerGeo) : filtered,
        };
      }

      const tab = resolveTabForIndicator(def);
      const workbenchUrl = buildWorkbenchUrl(
        {
          tab,
          ...(def.isForecastCapable ? { fcIndicator: def.id } : { indicator: def.id }),
          overlay: def.id === 'hicp_inflation' ? 'ecb_dfr' : null,
          geo: effectiveGeos,
          from: fromPeriod,
          lang,
        },
        basePagesUrl
      );

      return textResult({
        indicator: {
          id: def.id,
          title: t(def.title, lang),
          source: def.source,
          datasetCode: def.datasetCode,
          frequency: def.frequency,
          unit: def.unit,
          unitLabel: t(def.unitLabel, lang),
          higherIsBetter: def.higherIsBetter,
          explanation: t(def.shortExplanation, lang),
        },
        origin: loaded.origin,
        sources: [loaded.provenance],
        ...(loaded.warning ? { warning: loaded.warning } : {}),
        ...(missingGeos.length > 0 ? { missingGeos } : {}),
        fetchedAt: loaded.dataset.fetchedAt,
        truncated: anyTruncated,
        series: seriesOut,
        workbenchUrl,
      });
    }
  );

  server.registerTool(
    'compare_countries',
    {
      title: 'Compare & Rank EU/OECD Economies',
      description:
        'Rank and compare EU or OECD economies on an indicator with peak/trough stats, common reporting period, deterministic plain-language takeaways, optional overlay comparison, and a clickable Workbench deep-link.',
      inputSchema: {
        indicatorId: z.string().default('hicp_inflation'),
        overlayIndicatorId: z
          .string()
          .optional()
          .describe(
            'Optional second time-series indicator to compare against, e.g. ecb_dfr or de_bund_10y'
          ),
        geos: z
          .array(z.string())
          .optional()
          .describe('Country/region codes to compare. Defaults to the indicator defaultGeo.'),
        fromPeriod: PeriodSchema.default('2021'),
        toPeriod: PeriodSchema.optional(),
        live: z.boolean().default(false),
        lang: LocaleSchema.default('de'),
      },
      annotations: READONLY_LIVE_ANNOTATIONS,
    },
    async ({ indicatorId, overlayIndicatorId, geos, fromPeriod, toPeriod, live, lang }) => {
      const def = getIndicator(indicatorId);
      if (!def || def.isRegional) {
        return errorResult(`Time-series indicator "${indicatorId}" not found.`);
      }

      let overlayDef: ReturnType<typeof getIndicator> | null = null;
      if (overlayIndicatorId) {
        const candidate = getIndicator(overlayIndicatorId);
        if (!candidate || candidate.isRegional) {
          return errorResult(
            `Invalid overlayIndicatorId "${overlayIndicatorId}". Must be a non-regional time-series indicator from list_indicators.`
          );
        }
        overlayDef = candidate;
      }

      const basePagesUrl = await store.resolveBasePagesUrl();
      const requestedGeos = geos && geos.length > 0 ? geos : [...def.defaultGeo];
      const normalizedGeos = dedupe(requestedGeos.map(normalizeGeoCode).filter(Boolean));

      const loaded = await store.getTimeSeries(def.id, {
        live,
        geos: normalizedGeos,
        fromPeriod,
      });
      if (!loaded) {
        return errorResult(formatDatasetUnavailable(def));
      }

      const overlayLoaded = overlayDef
        ? await store.getTimeSeries(overlayDef.id, { live, fromPeriod })
        : null;

      const availableGeos = Object.keys(loaded.dataset.series);
      const matchedGeos = normalizedGeos.filter((g) => loaded.dataset.series[g]);
      const missingGeos = normalizedGeos.filter((g) => !loaded.dataset.series[g]);

      if (matchedGeos.length === 0) {
        return errorResult(
          `None of [${normalizedGeos.join(', ')}] have data in "${def.id}". Available geos: ${availableGeos.join(', ')}.`
        );
      }

      const commonLatestPeriod = findCommonLatestPeriod(loaded.dataset, matchedGeos, fromPeriod);

      const ranking = matchedGeos
        .map((g) => {
          const pts = filterPointsFrom(loaded.dataset.series[g], fromPeriod, toPeriod);
          const stats = computeSeriesStats(pts);
          return {
            geo: g,
            name: getGeoLabel(g, lang),
            latestPeriod: stats?.latest.period,
            latestValue: stats?.latest.value,
            ...(stats?.latest.status ? { latestStatus: stats.latest.status } : {}),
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

      const tab = resolveTabForIndicator(def);
      const workbenchUrl = buildWorkbenchUrl(
        {
          tab,
          ...(def.isForecastCapable ? { fcIndicator: def.id } : { indicator: def.id }),
          overlay: overlayDef?.id ?? null,
          geo: matchedGeos,
          from: fromPeriod,
          lang,
        },
        basePagesUrl
      );

      const sources: Provenance[] = [loaded.provenance];
      if (overlayLoaded) sources.push(overlayLoaded.provenance);

      return textResult({
        indicatorId: def.id,
        indicator: t(def.title, lang),
        source: `${def.source} (${def.datasetCode})`,
        frequency: def.frequency,
        unit: def.unit,
        unitLabel: t(def.unitLabel, lang),
        higherIsBetter: def.higherIsBetter,
        ...(def.targetValue !== undefined ? { targetValue: def.targetValue } : {}),
        rankedBy: 'latestValue_desc',
        commonLatestPeriod,
        origin: loaded.origin,
        sources,
        ...(loaded.warning ? { warning: loaded.warning } : {}),
        ...(missingGeos.length > 0 ? { missingGeos } : {}),
        ranking,
        insights: insights.map((i) => i.text),
        workbenchUrl,
      });
    }
  );

  server.registerTool(
    'compute_macro_stats',
    {
      title: 'Compute Macro Analytics (Real Rate, Correlation, Maastricht)',
      description:
        'Compute specialized macro metrics: ex-post real interest rate (ECB policy rate minus HICP inflation, strictly Eurozone-guarded), Pearson level + first-difference (Δ) correlation across M/Q/A frequencies, or Maastricht fiscal threshold check (60% debt / -3% deficit, realized + 2028 forecast).',
      inputSchema: {
        mode: z.enum(['real_rate', 'correlation', 'maastricht_check']),
        geo: z.string().default('DE').describe('Primary country code or EA21/EU27'),
        indicatorA: z.string().default('de_mortgage_10y').describe('Used for correlation mode'),
        indicatorB: z.string().default('de_bund_10y').describe('Used for correlation mode'),
        fromPeriod: PeriodSchema.default('2021'),
        lang: LocaleSchema.default('de'),
      },
      annotations: READONLY_LOCAL_ANNOTATIONS,
    },
    async ({ mode, geo, indicatorA, indicatorB, fromPeriod, lang }) => {
      const targetGeo = normalizeGeoCode(geo);
      const basePagesUrl = await store.resolveBasePagesUrl();

      if (mode === 'real_rate') {
        if (!isEcbRateApplicable(targetGeo)) {
          return errorResult(
            `ECB policy rate real_rate calculation is only applicable to Euro Area members (EA21). "${targetGeo}" (${getGeoLabel(targetGeo, lang)}) does not use the Euro and is not governed by the ECB Deposit Facility Rate.`
          );
        }

        const [hicp, ecb] = await Promise.all([
          store.getTimeSeries('hicp_inflation'),
          store.getTimeSeries('ecb_dfr'),
        ]);
        if (!hicp || !ecb) {
          return errorResult('Failed to load HICP or ECB DFR data.');
        }

        const infPts = hicp.dataset.series[targetGeo];
        const ratePts = selectEuroAreaSeries(ecb.dataset);
        if (!infPts || !ratePts) {
          return errorResult(`No HICP inflation data found for "${targetGeo}".`);
        }

        const realSeries = computeRealInterestRateSeries(ratePts, infPts, fromPeriod, targetGeo);
        if (realSeries.length === 0) {
          return errorResult(
            `No Eurozone-eligible overlapping inflation and ECB policy rate periods for "${targetGeo}" from "${fromPeriod}".`
          );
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
        const stance = classifyRealRate(latest.realRate, lang);

        return textResult({
          mode,
          geo: targetGeo,
          country: getGeoLabel(targetGeo, lang),
          methodology: 'ex_post_ecb_dfr_minus_hicp_yoy',
          latest,
          stance: {
            band: stance.band,
            label: stance.shortLabel,
            detail: stance.detailLabel,
          },
          lowestRealRate: minReal,
          highestRealRate: maxReal,
          recentPoints: realSeries.slice(-12),
          sources: [hicp.provenance, ecb.provenance],
          workbenchUrl: buildWorkbenchUrl(
            {
              tab: 'compare',
              indicator: 'hicp_inflation',
              overlay: 'ecb_dfr',
              geo: dedupe([targetGeo, EURO_AREA_CODE]),
              from: fromPeriod,
              lang,
            },
            basePagesUrl
          ),
        });
      }

      if (mode === 'correlation') {
        const defA = getIndicator(indicatorA);
        const defB = getIndicator(indicatorB);
        if (!defA || defA.isRegional) {
          return errorResult(
            `Invalid indicatorA "${indicatorA}". Must be a non-regional time-series indicator.`
          );
        }
        if (!defB || defB.isRegional) {
          return errorResult(
            `Invalid indicatorB "${indicatorB}". Must be a non-regional time-series indicator.`
          );
        }

        const [a, b] = await Promise.all([
          store.getTimeSeries(defA.id),
          store.getTimeSeries(defB.id),
        ]);
        if (!a || !b) {
          return errorResult(!a ? formatDatasetUnavailable(defA) : formatDatasetUnavailable(defB));
        }

        const resolvedGeoA = resolveOverlayGeo(targetGeo, a.dataset, defA.id);
        const resolvedGeoB = resolveOverlayGeo(targetGeo, b.dataset, defB.id);

        if (!resolvedGeoA) {
          return errorResult(
            `Indicator "${defA.id}" does not cover "${targetGeo}" (or ECB policy rate is not applicable). Available geos: ${Object.keys(a.dataset.series).join(', ')}.`
          );
        }
        if (!resolvedGeoB) {
          return errorResult(
            `Indicator "${defB.id}" does not cover "${targetGeo}" (or ECB policy rate is not applicable). Available geos: ${Object.keys(b.dataset.series).join(', ')}.`
          );
        }

        const ptsA = a.dataset.series[resolvedGeoA] ?? [];
        const ptsB = b.dataset.series[resolvedGeoB] ?? [];
        const outcome = computePearsonCorrelationDetailed(ptsA, ptsB, fromPeriod);
        const notes: string[] = [];
        if (resolvedGeoA !== targetGeo) {
          notes.push(`${defA.id} uses Euro Area benchmark (${resolvedGeoA}).`);
        }
        if (resolvedGeoB !== targetGeo) {
          notes.push(`${defB.id} uses Euro Area benchmark (${resolvedGeoB}).`);
        }

        const reasonMessage =
          outcome.reason === 'frequency_mismatch'
            ? `Cannot align frequencies ${defA.frequency} and ${defB.frequency}.`
            : outcome.reason === 'zero_variance'
              ? `Zero variance in at least one series over ${outcome.overlapCount} overlapping periods since ${fromPeriod}.`
              : outcome.reason === 'insufficient_overlap'
                ? `Only ${outcome.overlapCount} full overlapping periods since ${fromPeriod} (minimum required: ${outcome.requiredOverlap}).`
                : undefined;

        return textResult({
          mode,
          geo: targetGeo,
          indicatorA: defA.id,
          indicatorB: defB.id,
          resolvedGeoA,
          resolvedGeoB,
          frequencyA: defA.frequency,
          frequencyB: defB.frequency,
          fromPeriod,
          correlation: outcome.result,
          disclaimer:
            lang === 'de'
              ? 'Korrelation ist keine Kausalität. Vergleiche Niveau-r stets mit der Periodenänderungs-Korrelation (changesPearsonR).'
              : 'Correlation does not imply causation. Always compare level pearsonR against first-difference changesPearsonR.',
          ...(reasonMessage ? { reason: reasonMessage, reasonCode: outcome.reason } : {}),
          ...(notes.length > 0 ? { notes } : {}),
          sources: [a.provenance, b.provenance],
          workbenchUrl: buildWorkbenchUrl(
            {
              tab: 'compare',
              indicator: defA.id,
              overlay: defB.id,
              geo: [resolvedGeoA],
              from: fromPeriod,
              lang,
            },
            basePagesUrl
          ),
        });
      }

      // maastricht_check (unified Core helper — ARCH-06, CALC-04, CALC-16)
      const [debt, fiscal] = await Promise.all([
        store.getTimeSeries('ameco_debt_gdp'),
        store.getTimeSeries('ameco_fiscal_balance'),
      ]);
      if (!debt || !fiscal) {
        return errorResult('Failed to load AMECO fiscal datasets.');
      }

      const debtPts = debt.dataset.series[targetGeo] ?? [];
      const fiscalPts = fiscal.dataset.series[targetGeo] ?? [];
      if (debtPts.length === 0 && fiscalPts.length === 0) {
        return errorResult(
          `No AMECO fiscal data found for "${targetGeo}". Available geos: ${Object.keys(debt.dataset.series).join(', ')}.`
        );
      }

      const check = checkMaastricht(debtPts, fiscalPts, targetGeo);

      return textResult({
        mode,
        geo: targetGeo,
        country: getGeoLabel(targetGeo, lang),
        isAggregate: check.isAggregate,
        ...(check.isAggregate
          ? {
              aggregateNote:
                lang === 'de'
                  ? 'Aggregatwert (EA21/EU27): Art.-126-AEUV-Defizitverfahren gelten rechtlich nur für einzelne Mitgliedstaaten.'
                  : 'Aggregate benchmark (EA21/EU27): Art. 126 TFEU Excessive Deficit Procedures legally apply only to individual member states.',
            }
          : {}),
        maastrichtRules: {
          maxDebtPctGdp: check.debtThreshold,
          minFiscalBalancePctGdp: check.fiscalThreshold,
        },
        latestActualDebt: check.latestActualDebt
          ? { ...check.latestActualDebt, exceeds60PctRule: check.actualDebtBreach }
          : null,
        latestActualFiscalBalance: check.latestActualFiscal
          ? { ...check.latestActualFiscal, breachesMinus3PctRule: check.actualFiscalBreach }
          : null,
        projectedDebt: check.projectedDebt
          ? { ...check.projectedDebt, exceeds60PctRule: check.projectedDebtBreach }
          : null,
        projectedFiscalBalance: check.projectedFiscal
          ? { ...check.projectedFiscal, breachesMinus3PctRule: check.projectedFiscalBreach }
          : null,
        sources: [debt.provenance, fiscal.provenance],
        workbenchUrl: buildWorkbenchUrl(
          {
            tab: 'forecasts',
            fcIndicator: 'ameco_debt_gdp',
            geo: dedupe([targetGeo, 'DE', 'FR', 'IT', EURO_AREA_CODE]),
            from: '2015',
            lang,
          },
          basePagesUrl
        ),
      });
    }
  );

  server.registerTool(
    'build_workbench_link',
    {
      title: 'Build Shareable Workbench Deep-Link',
      description:
        'Generate a direct clickable GitHub Pages URL for eu-wirtschaft-explorer that preloads the exact tab, indicator/forecast/focus, overlay, countries, start period, map filter, and language.',
      inputSchema: {
        tab: WorkbenchTabSchema.optional().describe(
          'Optional tab override; auto-resolved from indicator when omitted'
        ),
        indicator: z.string().default('hicp_inflation'),
        overlay: z.string().nullable().optional(),
        geos: z.array(z.string()).optional(),
        fromYear: PeriodSchema.default('2021'),
        deFocus: GermanyFocusSchema.optional().describe(
          'Optional focus panel for germany tab (rates or drivers)'
        ),
        mapMode: z.enum(['eu27', 'nuts2']).default('eu27'),
        mapIndicator: z.string().optional(),
        mapCountry: z.string().default('ALL'),
        lang: LocaleSchema.default('de'),
      },
      annotations: READONLY_LOCAL_ANNOTATIONS,
    },
    async ({
      tab,
      indicator,
      overlay,
      geos,
      fromYear,
      deFocus,
      mapMode,
      mapIndicator,
      mapCountry,
      lang,
    }) => {
      const def = getIndicator(indicator);
      if (!def) {
        return errorResult(
          `Invalid indicator "${indicator}". Must be an indicator from list_indicators.`
        );
      }

      const resolvedTab = tab ?? resolveTabForIndicator(def);
      if (resolvedTab !== 'map' && def.isRegional) {
        return errorResult(
          `Regional indicator "${def.id}" can only be displayed on tab "map" (mapMode: "nuts2").`
        );
      }

      let resolvedOverlay: string | null =
        overlay !== undefined
          ? overlay
          : def.id === 'hicp_inflation'
            ? 'ecb_dfr'
            : null;
      if (resolvedOverlay !== null) {
        const ovDef = getIndicator(resolvedOverlay);
        if (!ovDef || ovDef.isRegional) {
          return errorResult(
            `Invalid overlay "${resolvedOverlay}". Must be null or a non-regional time-series indicator.`
          );
        }
        resolvedOverlay = ovDef.id === def.id ? null : ovDef.id;
      }

      const resolvedMapIndicator =
        mapIndicator ??
        (def.isRegional
          ? def.id
          : mapMode === 'nuts2'
            ? 'nuts2_gdp_per_capita'
            : 'hicp_inflation');
      const effectiveMapMode = def.isRegional ? 'nuts2' : mapMode;

      if (
        resolvedTab === 'map' &&
        ((effectiveMapMode === 'nuts2' && !VALID_NUTS2_MAP_SET.has(resolvedMapIndicator)) ||
          (effectiveMapMode === 'eu27' && !VALID_EU27_MAP_SET.has(resolvedMapIndicator)))
      ) {
        const allowed =
          effectiveMapMode === 'nuts2'
            ? Array.from(VALID_NUTS2_MAP_SET)
            : Array.from(VALID_EU27_MAP_SET);
        return errorResult(
          `Invalid mapIndicator "${resolvedMapIndicator}" for mapMode "${effectiveMapMode}". Allowed: ${allowed.join(', ')}.`
        );
      }

      const basePagesUrl = await store.resolveBasePagesUrl();
      const resolvedGeos = geos && geos.length > 0 ? geos : [...def.defaultGeo];

      const url = buildWorkbenchUrl(
        {
          tab: resolvedTab,
          ...(def.isForecastCapable ? { fcIndicator: def.id } : { indicator: def.id }),
          overlay: resolvedOverlay,
          geo: dedupe(resolvedGeos.map(normalizeGeoCode).filter(Boolean)),
          from: fromYear,
          ...(deFocus ? { deFocus } : {}),
          mapMode: effectiveMapMode,
          mapIndicator: resolvedMapIndicator,
          mapCountry,
          lang,
        },
        basePagesUrl
      );

      return textResult({ url });
    }
  );

  // Register resources & prompts cleanly in modular sibling
  registerResourcesAndPrompts(server, store);
}
