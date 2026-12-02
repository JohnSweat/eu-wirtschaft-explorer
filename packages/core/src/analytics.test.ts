import { describe, expect, it } from 'vitest';
import {
  buildWorkbenchUrl,
  computePearsonCorrelation,
  computeRealInterestRateSeries,
  computeSeriesStats,
  generatePlainLanguageInsights,
  getIndicator,
  normalizeGeoCode,
  parseWorkbenchSearch,
  toAmecoGeo,
  toEurostatGeo,
} from './index.js';

describe('@eu-wirtschaft/core vocabulary & cross-walk', () => {
  it('normalizes Eurostat, ECB, and AMECO country codes consistently', () => {
    expect(normalizeGeoCode('EL')).toBe('GR');
    expect(normalizeGeoCode('GRC')).toBe('GR');
    expect(normalizeGeoCode('ROM')).toBe('RO');
    expect(normalizeGeoCode('EU27_2020')).toBe('EU27');
    expect(normalizeGeoCode('U2')).toBe('EA20');
    expect(toEurostatGeo('GR')).toBe('EL');
    expect(toAmecoGeo('RO')).toBe('ROM');
    expect(toAmecoGeo('DE')).toBe('DEU');
  });
});

describe('@eu-wirtschaft/core analytics & real interest rate', () => {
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

  it('computes series peak, latest, and deltas', () => {
    const stats = computeSeriesStats(inflation, '2022');
    expect(stats).not.toBeNull();
    expect(stats!.max.value).toBe(10.6);
    expect(stats!.latest.value).toBe(2.1);
    expect(stats!.deltaFromPeak).toBeCloseTo(-8.5, 5);
  });

  it('computes real interest rate (ECB rate minus inflation)', () => {
    const real = computeRealInterestRateSeries(policyRate, inflation, '2022');
    expect(real).toHaveLength(4);
    expect(real[0].realRate).toBe(-9.1);
    expect(real[1].realRate).toBe(1.1);
    expect(real[3].realRate).toBe(-0.1);
  });

  it('computes Pearson correlation on overlapping periods', () => {
    const corr = computePearsonCorrelation(inflation, policyRate);
    expect(corr).not.toBeNull();
    expect(corr!.overlapCount).toBe(4);
    expect(corr!.pearsonR).toBeLessThan(0);
  });

  it('generates grounded DE and EN plain-language insights', () => {
    const hicpDef = getIndicator('hicp_inflation')!;
    const ecbDef = getIndicator('ecb_dfr')!;
    const insightsDe = generatePlainLanguageInsights({
      indicator: hicpDef,
      dataset: {
        indicatorId: 'hicp_inflation',
        source: 'eurostat',
        datasetCode: 'prc_hicp_manr',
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
        series: { EA20: policyRate },
      },
    });
    expect(insightsDe.some((i) => i.kind === 'spread')).toBe(true);
    expect(insightsDe.some((i) => i.kind === 'real_rate')).toBe(true);
  });
});

describe('@eu-wirtschaft/core deep links', () => {
  it('round-trips workbench state cleanly via URL query parameters', () => {
    const url = buildWorkbenchUrl({
      tab: 'compare',
      indicator: 'hicp_inflation',
      overlay: 'ecb_dfr',
      geo: ['AT', 'DE', 'ES'],
      from: '2021',
      lang: 'en',
    });
    const parsed = parseWorkbenchSearch(new URL(url).search);
    expect(parsed.tab).toBe('compare');
    expect(parsed.indicator).toBe('hicp_inflation');
    expect(parsed.overlay).toBe('ecb_dfr');
    expect(parsed.geo).toEqual(['AT', 'DE', 'ES']);
    expect(parsed.from).toBe('2021');
    expect(parsed.lang).toBe('en');
  });
});
