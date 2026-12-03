import { describe, expect, it } from 'vitest';
import {
  EU27_COUNTRY_CODES,
  buildWorkbenchUrl,
  computePearsonCorrelation,
  computeRealInterestRateSeries,
  computeSeriesStats,
  filterPointsFrom,
  generatePlainLanguageInsights,
  getAllTimeSeriesIndicators,
  getIndicator,
  normalizeGeoCode,
  parseWorkbenchSearch,
  toAmecoGeo,
  toEurostatGeo,
} from './index.js';

describe('@eu-wirtschaft/core vocabulary & cross-walk', () => {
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
    expect(toEurostatGeo('GR')).toBe('EL');
    expect(toEurostatGeo('EA21')).toBe('EA21');
    expect(toAmecoGeo('RO')).toBe('ROM');
    expect(toAmecoGeo('DE')).toBe('DEU');
    expect(EU27_COUNTRY_CODES).toHaveLength(27);
    expect(EU27_COUNTRY_CODES).not.toContain('US');
    expect(EU27_COUNTRY_CODES).not.toContain('GB');
    expect(getAllTimeSeriesIndicators().map((i) => i.id)).toEqual(
      expect.arrayContaining(['oecd_cli', 'hicp_core', 'hicp_energy', 'hicp_food', 'hicp_services'])
    );
  });
});

describe('@eu-wirtschaft/core analytics, forecast guards & real interest rate', () => {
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

  it('computes series peak, latest, and deltas', () => {
    const stats = computeSeriesStats(inflation, '2022');
    expect(stats).not.toBeNull();
    expect(stats!.max.value).toBe(10.6);
    expect(stats!.latest.value).toBe(2.1);
    expect(stats!.deltaFromPeak).toBeCloseTo(-8.5, 5);
  });

  it('excludes future forecast points from historical max/min/mean while preserving lastForecastPoint', () => {
    const debt = [
      { period: '2023', value: 110.0 },
      { period: '2024', value: 113.0 },
      { period: '2025', value: 115.7 },
      { period: '2026', value: 119.2, isForecast: true },
      { period: '2028', value: 123.2, isForecast: true },
    ];
    const stats = computeSeriesStats(debt, '2023');
    expect(stats).not.toBeNull();
    expect(stats!.latest.period).toBe('2025');
    expect(stats!.max.period).toBe('2025');
    expect(stats!.max.value).toBe(115.7);
    expect(stats!.deltaFromPeak).toBe(0);
    expect(stats!.lastForecastPoint?.period).toBe('2028');
    expect(stats!.lastForecastPoint?.value).toBe(123.2);
  });

  it('computes real interest rate (ECB rate minus inflation)', () => {
    const real = computeRealInterestRateSeries(policyRate, inflation, '2022');
    expect(real).toHaveLength(4);
    expect(real[0].realRate).toBe(-9.1);
    expect(real[1].realRate).toBe(1.1);
    expect(real[3].realRate).toBe(-0.1);
  });

  it('computes Pearson correlation on exact periods and aligns monthly-to-quarterly series', () => {
    const corr = computePearsonCorrelation(inflation, policyRate);
    expect(corr).not.toBeNull();
    expect(corr!.alignment).toBe('exact');
    expect(corr!.overlapCount).toBe(4);
    expect(corr!.pearsonR).toBeLessThan(0);

    const quarterly = [
      { period: '2024-Q1', value: 0.5 },
      { period: '2024-Q2', value: 1.0 },
      { period: '2024-Q3', value: 1.5 },
      { period: '2024-Q4', value: 2.0 },
    ];
    const monthly = [
      { period: '2024-01', value: 1.0 },
      { period: '2024-02', value: 1.0 },
      { period: '2024-04', value: 2.0 },
      { period: '2024-07', value: 3.0 },
      { period: '2024-10', value: 4.0 },
    ];
    const qmCorr = computePearsonCorrelation(quarterly, monthly);
    expect(qmCorr).not.toBeNull();
    expect(qmCorr!.alignment).toBe('monthly_to_quarterly');
    expect(qmCorr!.pearsonR).toBe(1);
  });

  it('generates grounded DE insights without double negatives', () => {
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
    expect(insightsDe.some((i) => i.kind === 'real_rate')).toBe(true);
    const trend = insightsDe.find((i) => i.kind === 'trend');
    expect(trend?.text).not.toContain('-8,5');
    expect(trend?.text).toContain('8,5\u00A0Pkt. darunter');
  });
});

describe('@eu-wirtschaft/core deep links', () => {
  it('round-trips workbench state including mapCountry cleanly', () => {
    const url = buildWorkbenchUrl({
      tab: 'map',
      mapMode: 'nuts2',
      mapIndicator: 'nuts2_gdp_per_capita',
      mapCountry: 'DE',
      lang: 'en',
    });
    const parsed = parseWorkbenchSearch(new URL(url).search);
    expect(parsed.tab).toBe('map');
    expect(parsed.mapMode).toBe('nuts2');
    expect(parsed.mapIndicator).toBe('nuts2_gdp_per_capita');
    expect(parsed.mapCountry).toBe('DE');
    expect(parsed.lang).toBe('en');
  });

  it('preserves valid query params when one param is malformed, enforces mapIndicator allowlist, and clears default overlay on non-headline deep links', () => {
    const parsed = parseWorkbenchSearch(
      '?tab=bogus&lang=en&indicator=nuts2_gdp_per_capita&geo=DE,DE,EA20&from=2023-Q1'
    );
    expect(parsed.tab).toBe('overview'); // fallback
    expect(parsed.lang).toBe('en'); // preserved!
    expect(parsed.indicator).toBe('hicp_inflation'); // regional rejected!
    expect(parsed.geo).toEqual(['DE', 'EA21']); // deduped + EA20 normalized!
    expect(parsed.from).toBe('2023-Q1');

    const oecdDeepLink = parseWorkbenchSearch('?tab=compare&indicator=oecd_cli&geo=DE,US,G7');
    expect(oecdDeepLink.indicator).toBe('oecd_cli');
    expect(oecdDeepLink.overlay).toBeNull();
    expect(oecdDeepLink.geo).toEqual(['DE', 'US', 'G7']);

    const badMapLink = parseWorkbenchSearch('?tab=map&mapMode=eu27&mapIndicator=oecd_cli');
    expect(badMapLink.mapIndicator).toBe('hicp_inflation'); // non-EU27-map indicator rejected
  });

  it('computes real-rate insight on hicp_core + ecb_dfr and appends unit suffix for index deltas', () => {
    const coreDef = getIndicator('hicp_core')!;
    const ecbDef = getIndicator('ecb_dfr')!;
    const oecdDef = getIndicator('oecd_cli')!;

    const coreInsights = generatePlainLanguageInsights({
      indicator: coreDef,
      dataset: {
        indicatorId: 'hicp_core',
        source: 'eurostat',
        datasetCode: 'prc_hicp_minr (TOT_X_NRG_FOOD)',
        frequency: 'M',
        unit: 'pct',
        fetchedAt: '2026-12-02T00:00:00Z',
        series: {
          EA21: [
            { period: '2026-10', value: 2.0 },
            { period: '2026-11', value: 1.9 },
          ],
        },
      },
      geos: ['EA21'],
      fromPeriod: '2026',
      locale: 'de',
      overlayIndicator: ecbDef,
      overlayDataset: {
        indicatorId: 'ecb_dfr',
        source: 'ecb',
        datasetCode: 'FM/B.U2.EUR.4F.KR.DFR.LEV',
        frequency: 'M',
        unit: 'pct',
        fetchedAt: '2026-12-02T00:00:00Z',
        series: {
          EA21: [
            { period: '2026-10', value: 2.0 },
            { period: '2026-11', value: 2.0 },
            { period: '2026-12', value: 2.0 },
          ],
        },
      },
    });
    const realRateInsight = coreInsights.find((i) => i.kind === 'real_rate');
    expect(realRateInsight?.text).toContain('Realzins-Check');
    expect(realRateInsight?.text).toContain('+0,1\u00A0Pkt.');

    const oecdInsightsEn = generatePlainLanguageInsights({
      indicator: oecdDef,
      dataset: {
        indicatorId: 'oecd_cli',
        source: 'oecd',
        datasetCode: 'OECD.SDD.STES,DSD_STES@DF_CLI',
        frequency: 'M',
        unit: 'index',
        fetchedAt: '2026-12-02T00:00:00Z',
        series: {
          DE: [
            { period: '2021-06', value: 102.0 },
            { period: '2026-10', value: 100.3 },
          ],
        },
      },
      geos: ['DE'],
      fromPeriod: '2021',
      locale: 'en',
    });
    const oecdTrend = oecdInsightsEn.find((i) => i.kind === 'trend');
    expect(oecdTrend?.text).toContain('1.7\u00A0pts');
  });
});
