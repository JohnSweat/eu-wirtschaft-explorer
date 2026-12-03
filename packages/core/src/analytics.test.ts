import { describe, expect, it } from 'vitest';
import {
  EU27_COUNTRY_CODES,
  GEO_PRESETS,
  GLOSSARY_ENTRIES,
  GLOSSARY_MAP,
  INDICATOR_CATALOG,
  IndicatorDefinitionSchema,
  PeriodSchema,
  STORY_PRESETS,
  buildWorkbenchUrl,
  checkMaastricht,
  classifyRealRate,
  computePearsonCorrelation,
  computePearsonCorrelationDetailed,
  computeRealInterestRateSeries,
  computeSeriesStats,
  escapeHtml,
  evaluateIndicatorDeltaTone,
  filterPointsFrom,
  formatPeriodLabel,
  formatSignedDelta,
  generatePlainLanguageInsights,
  getAllTimeSeriesIndicators,
  getGeoLabel,
  getIndicator,
  isComparableDiffPair,
  isEcbRateApplicable,
  normalizeGeoCode,
  parseWorkbenchSearch,
  resolveOverlayGeo,
  sanitizeWorkbenchState,
  toAmecoGeo,
  toEurostatGeo,
} from './index.js';

describe('@eu-wirtschaft/core catalog & schema integrity (ARCH-07)', () => {
  it('validates every catalog indicator against IndicatorDefinitionSchema and checks all cross-references', () => {
    expect(() => IndicatorDefinitionSchema.array().parse(INDICATOR_CATALOG)).not.toThrow();

    const indicatorIds = new Set(INDICATOR_CATALOG.map((i) => i.id));
    expect(indicatorIds.has('hicp_neig')).toBe(true);
    expect(indicatorIds.has('destatis_cpi')).toBe(true);
    expect(getIndicator('destatis_cpi_energy')?.id).toBe('destatis_cpi'); // legacy alias

    for (const ind of INDICATOR_CATALOG) {
      for (const gid of ind.glossaryIds) {
        expect(GLOSSARY_MAP.has(gid), `Missing glossary entry ${gid} for ${ind.id}`).toBe(true);
      }
    }
    for (const entry of GLOSSARY_ENTRIES) {
      for (const rel of entry.relatedIndicators) {
        expect(indicatorIds.has(rel), `Missing indicator ${rel} in glossary ${entry.id}`).toBe(true);
      }
    }
    for (const story of STORY_PRESETS) {
      if (story.targetState.indicator) {
        expect(indicatorIds.has(story.targetState.indicator)).toBe(true);
      }
      if (story.targetState.fcIndicator) {
        expect(getIndicator(story.targetState.fcIndicator)?.isForecastCapable).toBe(true);
      }
      if (story.targetState.mapIndicator) {
        expect(indicatorIds.has(story.targetState.mapIndicator)).toBe(true);
      }
    }
    for (const preset of GEO_PRESETS) {
      expect(preset.geos.length).toBeGreaterThan(0);
    }
  });
});

describe('@eu-wirtschaft/core vocabulary, Eurozone guards & formatting', () => {
  it('normalizes Eurostat, ECB, AMECO, OECD international, and legacy EA20/U2 codes consistently', () => {
    expect(normalizeGeoCode('EL')).toBe('GR');
    expect(normalizeGeoCode('GRC')).toBe('GR');
    expect(normalizeGeoCode('ROM')).toBe('RO');
    expect(normalizeGeoCode('EU27_2020')).toBe('EU27');
    expect(normalizeGeoCode('U2')).toBe('EA21');
    expect(normalizeGeoCode('EA20')).toBe('EA21');
    expect(normalizeGeoCode('EA')).toBe('EA21');
    expect(normalizeGeoCode('USA')).toBe('US');
    expect(normalizeGeoCode('GBR')).toBe('GB');
    expect(normalizeGeoCode('UK')).toBe('GB');
    expect(normalizeGeoCode('JPN')).toBe('JP');
    expect(normalizeGeoCode('CHN')).toBe('CN');
    expect(normalizeGeoCode('G7')).toBe('G7');
    expect(normalizeGeoCode('G4E')).toBe('G4E');
    expect(getGeoLabel('G4E', 'en')).toContain('DE/FR/IT/UK');
    expect(toEurostatGeo('GR')).toBe('EL');
    expect(toEurostatGeo('EA21')).toBe('EA21');
    expect(toAmecoGeo('RO')).toBe('ROM');
    expect(toAmecoGeo('DE')).toBe('DEU');
    expect(EU27_COUNTRY_CODES).toHaveLength(27);
    expect(EU27_COUNTRY_CODES).not.toContain('US');
    expect(EU27_COUNTRY_CODES).not.toContain('GB');
    expect(getAllTimeSeriesIndicators().map((i) => i.id)).toEqual(
      expect.arrayContaining([
        'oecd_cli',
        'hicp_core',
        'hicp_energy',
        'hicp_food',
        'hicp_neig',
        'hicp_services',
        'destatis_cpi',
      ])
    );
  });

  it('guards ECB rate applicability by Eurozone membership & accession date (CALC-01)', () => {
    expect(isEcbRateApplicable('DE')).toBe(true);
    expect(isEcbRateApplicable('EA21')).toBe(true);
    expect(isEcbRateApplicable('PL')).toBe(false);
    expect(isEcbRateApplicable('SE')).toBe(false);
    expect(isEcbRateApplicable('EU27')).toBe(false);
    expect(isEcbRateApplicable('HR', '2022-12')).toBe(false);
    expect(isEcbRateApplicable('HR', '2023-01')).toBe(true);
    expect(isEcbRateApplicable('BG', '2025-12')).toBe(false);
    expect(isEcbRateApplicable('BG', '2026-01')).toBe(true);
  });

  it('formats zero-rounded deltas without -0,0/+0,0, localizes quarterly periods, validates PeriodSchema, and escapes HTML', () => {
    expect(formatSignedDelta(-0.04, 'pct', 'de')).toBe('0,0\u00A0Pkt.');
    expect(formatSignedDelta(0.04, 'pct', 'en')).toBe('0.0\u00A0pp');
    expect(formatSignedDelta(-0.04, 'pct', 'de', 2)).toBe('-0,04\u00A0Pkt.');
    expect(formatPeriodLabel('2026-Q3', 'de')).toBe('Q3 2026');
    expect(formatPeriodLabel('2026-Q3', 'en')).toBe('2026 Q3');
    expect(PeriodSchema.safeParse('2026-11').success).toBe(true);
    expect(PeriodSchema.safeParse('2026-Q4').success).toBe(true);
    expect(PeriodSchema.safeParse('2026').success).toBe(true);
    expect(PeriodSchema.safeParse('2026-13').success).toBe(false);
    expect(PeriodSchema.safeParse('abc').success).toBe(false);
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'
    );
  });
});

describe('@eu-wirtschaft/core analytics, Maastricht, correlation & insights', () => {
  const inflation = [
    { period: '2022-10', value: 10.6 },
    { period: '2023-10', value: 2.9 },
    { period: '2024-10', value: 2.0 },
    { period: '2025-10', value: 2.1 },
  ];
  const policyRate = [
    { period: '2022-10', value: 1.5 },
    { period: '2023-10', value: 4.0 },
    { period: '2024-10', value: 3.25 },
    { period: '2025-10', value: 2.0 },
  ];

  it('filters monthly points cleanly when fromPeriod is quarterly (e.g. 2025-Q1)', () => {
    const monthly = [
      { period: '2024-12', value: 3.0 },
      { period: '2025-01', value: 2.75 },
      { period: '2025-06', value: 2.0 },
      { period: '2026-01', value: 2.0 },
    ];
    expect(filterPointsFrom(monthly, '2025-Q1').map((p) => p.period)).toEqual([
      '2025-01',
      '2025-06',
      '2026-01',
    ]);
    expect(filterPointsFrom(monthly, '2025-Q2').map((p) => p.period)).toEqual([
      '2025-06',
      '2026-01',
    ]);
  });

  it('computes series peak, latest, rounded stats, and excludes future forecast points', () => {
    const stats = computeSeriesStats(inflation, '2022');
    expect(stats).not.toBeNull();
    expect(stats!.max.value).toBe(10.6);
    expect(stats!.latest.value).toBe(2.1);
    expect(stats!.deltaFromPeak).toBe(-8.5);
    expect(stats!.mean).toBe(4.4);

    const debt = [
      { period: '2023', value: 110.0 },
      { period: '2024', value: 113.0 },
      { period: '2025', value: 115.7 },
      { period: '2026', value: 119.2, isForecast: true },
      { period: '2028', value: 123.2, isForecast: true },
    ];
    const debtStats = computeSeriesStats(debt, '2023');
    expect(debtStats!.latest.period).toBe('2025');
    expect(debtStats!.max.value).toBe(115.7);
    expect(debtStats!.deltaFromPeak).toBe(0);
    expect(debtStats!.lastForecastPoint?.period).toBe('2028');
  });

  it('evaluates target-aware delta tones (2.0% HICP target, CALC-07) and unified 5-band real rates (CALC-11)', () => {
    const hicp = getIndicator('hicp_inflation')!;
    // Moving from 0.5% to 1.8% moves closer to 2.0% target -> good
    expect(evaluateIndicatorDeltaTone(hicp, 1.8, 0.5)).toBe('good');
    // Moving from 2.1% to 3.4% moves away from 2.0% target -> bad
    expect(evaluateIndicatorDeltaTone(hicp, 3.4, 2.1)).toBe('bad');
    // Moving from 1.8% to 0.4% moves away from 2.0% target -> bad (deflation drift)
    expect(evaluateIndicatorDeltaTone(hicp, 0.4, 1.8)).toBe('bad');

    expect(classifyRealRate(-1.5, 'de').band).toBe('clearly_accommodative');
    expect(classifyRealRate(-0.5, 'de').band).toBe('mildly_accommodative');
    expect(classifyRealRate(0.0, 'de').band).toBe('neutral');
    expect(classifyRealRate(0.6, 'de').band).toBe('mildly_restrictive');
    expect(classifyRealRate(1.5, 'de').band).toBe('clearly_restrictive');
  });

  it('checks Maastricht thresholds on actual vs projected years and flags aggregates (CALC-04, CALC-16)', () => {
    const check = checkMaastricht(
      [
        { period: '2025', value: 58.0 },
        { period: '2028', value: 64.5, isForecast: true },
      ],
      [
        { period: '2025', value: -2.5 },
        { period: '2028', value: -3.4, isForecast: true },
      ],
      'DE'
    );
    expect(check.isAggregate).toBe(false);
    expect(check.actualDebtBreach).toBe(false);
    expect(check.projectedDebtBreach).toBe(true);
    expect(check.actualFiscalBreach).toBe(false);
    expect(check.projectedFiscalBreach).toBe(true);

    const eaCheck = checkMaastricht(
      [{ period: '2025', value: 88.0 }],
      [{ period: '2025', value: -3.2 }],
      'EA21'
    );
    expect(eaCheck.isAggregate).toBe(true);
  });

  it('computes real interest rate strictly for Eurozone-applicable periods (CALC-01)', () => {
    const realDe = computeRealInterestRateSeries(policyRate, inflation, '2022', 'DE');
    expect(realDe).toHaveLength(4);
    expect(realDe[0].realRate).toBe(-9.1);
    expect(realDe[1].realRate).toBe(1.1);
    expect(realDe[3].realRate).toBe(-0.1);

    // Non-Euro country Poland returns empty
    expect(computeRealInterestRateSeries(policyRate, inflation, '2022', 'PL')).toEqual([]);
    // Croatia joined 2023-01 -> 2022-10 excluded
    const realHr = computeRealInterestRateSeries(policyRate, inflation, '2022', 'HR');
    expect(realHr.map((r) => r.period)).toEqual(['2023-10', '2024-10', '2025-10']);
  });

  it('computes Pearson correlation with full-period alignment (M/Q/A), minimum overlap, and first-difference Δ r (CALC-03, CALC-14)', () => {
    // 12 monthly points
    const mA = Array.from({ length: 12 }, (_, i) => ({
      period: `2025-${String(i + 1).padStart(2, '0')}`,
      value: 1 + i * 0.25 + (i % 2 === 0 ? 0.1 : -0.1),
    }));
    const mB = Array.from({ length: 12 }, (_, i) => ({
      period: `2025-${String(i + 1).padStart(2, '0')}`,
      value: 2 + i * 0.5 + (i % 2 === 0 ? 0.2 : -0.2),
    }));
    const corr = computePearsonCorrelation(mA, mB);
    expect(corr).not.toBeNull();
    expect(corr!.alignment).toBe('exact');
    expect(corr!.overlapCount).toBe(12);
    expect(corr!.pearsonR).toBe(1);
    expect(corr!.changesPearsonR).toBe(1);

    // Partial quarters (< 3 months) are excluded from M↔Q aggregation
    const quarterly = [
      { period: '2024-Q1', value: 1 },
      { period: '2024-Q2', value: 2 },
      { period: '2024-Q3', value: 3 },
      { period: '2024-Q4', value: 4 },
      { period: '2025-Q1', value: 5 },
      { period: '2025-Q2', value: 6 },
    ];
    const monthlyFull = [
      '2024-01', '2024-02', '2024-03',
      '2024-04', '2024-05', '2024-06',
      '2024-07', '2024-08', '2024-09',
      '2024-10', '2024-11', '2024-12',
      '2025-01', '2025-02', '2025-03',
      '2025-04', '2025-05', '2025-06',
    ].map((period, idx) => ({ period, value: Math.floor(idx / 3) + 1 }));
    const qm = computePearsonCorrelation(quarterly, monthlyFull);
    expect(qm).not.toBeNull();
    expect(qm!.alignment).toBe('monthly_to_quarterly');
    expect(qm!.overlapCount).toBe(6);
    expect(qm!.pearsonR).toBe(1);

    // Insufficient overlap returns clear reason
    const tooShort = computePearsonCorrelationDetailed(inflation, policyRate);
    expect(tooShort.result).toBeNull();
    expect(tooShort.reason).toBe('insufficient_overlap');

    // A↔M alignment across 5 full years
    const annual = [2021, 2022, 2023, 2024, 2025].map((y, i) => ({
      period: String(y),
      value: i + 1,
    }));
    const monthly5y: Array<{ period: string; value: number }> = [];
    for (let y = 2021; y <= 2025; y++) {
      for (let m = 1; m <= 12; m++) {
        monthly5y.push({ period: `${y}-${String(m).padStart(2, '0')}`, value: (y - 2020) * 2 });
      }
    }
    const am = computePearsonCorrelation(annual, monthly5y);
    expect(am).not.toBeNull();
    expect(am!.alignment).toBe('monthly_to_annual');
    expect(am!.pearsonR).toBe(1);
  });

  it('never picks an arbitrary country in resolveOverlayGeo and guards comparable diffs (CALC-02, CORE-02)', () => {
    const deOnlyDataset = {
      indicatorId: 'de_bund_10y',
      source: 'bundesbank' as const,
      datasetCode: 'BBSIS',
      frequency: 'M' as const,
      unit: 'pct' as const,
      fetchedAt: '2026-12-03T00:00:00Z',
      series: { DE: [{ period: '2026-10', value: 2.4 }] },
    };
    expect(resolveOverlayGeo('AT', deOnlyDataset, 'de_bund_10y')).toBeNull();
    expect(resolveOverlayGeo('DE', deOnlyDataset, 'de_bund_10y')).toBe('DE');
    expect(isComparableDiffPair('de_mortgage_10y', 'de_bund_10y')).toBe(true);
    expect(isComparableDiffPair('de_mortgage_10y', 'unemployment_m')).toBe(false);
  });

  it('generates grounded DE insights without double negatives and guards non-Euro real rate (CALC-01, CALC-12)', () => {
    const hicpDef = getIndicator('hicp_inflation')!;
    const ecbDef = getIndicator('ecb_dfr')!;
    const insightsDe = generatePlainLanguageInsights({
      indicator: hicpDef,
      dataset: {
        indicatorId: 'hicp_inflation',
        source: 'eurostat',
        datasetCode: 'prc_hicp_minr',
        frequency: 'M',
        unit: 'pct',
        fetchedAt: '2026-12-02T00:00:00Z',
        series: {
          DE: inflation,
          AT: inflation.map((p) => ({ ...p, value: p.value + 0.5 })),
        },
      },
      geos: ['AT', 'DE'],
      fromPeriod: '2022',
      locale: 'de',
      overlayIndicator: ecbDef,
      overlayDataset: {
        indicatorId: 'ecb_dfr',
        source: 'ecb',
        datasetCode: 'FM/B.U2.EUR.4F.KR.DFR.LEV',
        frequency: 'M',
        unit: 'pct',
        fetchedAt: '2026-12-02T00:00:00Z',
        series: { EA21: policyRate },
      },
    });
    expect(insightsDe.some((i) => i.kind === 'spread')).toBe(true);
    const rr = insightsDe.find((i) => i.kind === 'real_rate');
    expect(rr?.text).toContain('Ex-post-Realzins');
    expect(rr?.text).toContain('-0,60\u00A0Pkt.');
    const trend = insightsDe.find((i) => i.kind === 'trend');
    expect(trend?.text).not.toContain('-8,5');
    expect(trend?.text).toContain('8,5\u00A0Pkt. darunter');

    // Non-Euro country only (PL) gets explicit disclaimer instead of bogus ECB real rate
    const plInsights = generatePlainLanguageInsights({
      indicator: hicpDef,
      dataset: {
        indicatorId: 'hicp_inflation',
        source: 'eurostat',
        datasetCode: 'prc_hicp_minr',
        frequency: 'M',
        unit: 'pct',
        fetchedAt: '2026-12-02T00:00:00Z',
        series: { PL: inflation },
      },
      geos: ['PL'],
      fromPeriod: '2022',
      locale: 'de',
      overlayIndicator: ecbDef,
      overlayDataset: {
        indicatorId: 'ecb_dfr',
        source: 'ecb',
        datasetCode: 'FM/B.U2.EUR.4F.KR.DFR.LEV',
        frequency: 'M',
        unit: 'pct',
        fetchedAt: '2026-12-02T00:00:00Z',
        series: { EA21: policyRate },
      },
    });
    expect(plInsights.find((i) => i.kind === 'real_rate')?.text).toContain('Nicht-Euro-Länder');
  });
});

describe('@eu-wirtschaft/core deep links & state isolation (WEB-01, CORE-09)', () => {
  it('round-trips map, forecasts (fcIndicator), and germany (deFocus) workbench URLs cleanly', () => {
    const mapUrl = buildWorkbenchUrl({
      tab: 'map',
      mapMode: 'nuts2',
      mapIndicator: 'nuts2_gdp_per_capita',
      mapCountry: 'DE',
      lang: 'en',
    });
    const parsedMap = parseWorkbenchSearch(new URL(mapUrl).search);
    expect(parsedMap.tab).toBe('map');
    expect(parsedMap.mapMode).toBe('nuts2');
    expect(parsedMap.mapIndicator).toBe('nuts2_gdp_per_capita');
    expect(parsedMap.mapCountry).toBe('DE');
    expect(parsedMap.lang).toBe('en');

    const fcUrl = buildWorkbenchUrl({
      tab: 'forecasts',
      fcIndicator: 'ameco_debt_gdp',
      geo: ['DE', 'IT'],
      from: '2015',
    });
    const parsedFc = parseWorkbenchSearch(new URL(fcUrl).search);
    expect(parsedFc.tab).toBe('forecasts');
    expect(parsedFc.fcIndicator).toBe('ameco_debt_gdp');
    expect(parsedFc.indicator).toBe('hicp_inflation'); // Compare tab indicator untouched!

    const deUrl = buildWorkbenchUrl({ tab: 'germany', deFocus: 'drivers', from: '2021' });
    const parsedDe = parseWorkbenchSearch(new URL(deUrl).search);
    expect(parsedDe.tab).toBe('germany');
    expect(parsedDe.deFocus).toBe('drivers');
  });

  it('strips undefined values, falls back on mismatched mapIndicator, and resolves legacy aliases', () => {
    const sanitized = sanitizeWorkbenchState({
      tab: 'compare',
      indicator: undefined,
      from: undefined,
    });
    expect(sanitized.indicator).toBe('hicp_inflation');
    expect(sanitized.from).toBe('2021');

    const badNuts = parseWorkbenchSearch('?tab=map&mapMode=nuts2&mapIndicator=hicp_inflation');
    expect(badNuts.mapIndicator).toBe('nuts2_gdp_per_capita');

    const legacyDestatis = parseWorkbenchSearch('?tab=compare&indicator=destatis_cpi_energy');
    expect(legacyDestatis.indicator).toBe('destatis_cpi');

    const parsed = parseWorkbenchSearch(
      '?tab=bogus&lang=en&indicator=nuts2_gdp_per_capita&geo=DE,DE,EA20&from=2023-Q1'
    );
    expect(parsed.tab).toBe('overview');
    expect(parsed.lang).toBe('en');
    expect(parsed.indicator).toBe('hicp_inflation');
    expect(parsed.geo).toEqual(['DE', 'EA21']);
    expect(parsed.from).toBe('2023-Q1');
  });
});
