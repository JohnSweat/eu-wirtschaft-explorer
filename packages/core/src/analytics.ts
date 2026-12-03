import type { DataPoint, IndicatorDefinition, IndicatorDataset } from './schemas.js';
import {
  formatNumber,
  formatPeriodLabel,
  formatSignedDelta,
  formatUnitValue,
  type Locale,
} from './i18n.js';
import { comparePeriods, periodToMonthBounds } from './period.js';
import { getIndicator } from './catalog.js';
import {
  EURO_AREA_CODE,
  getGeoEntity,
  getGeoLabel,
  isEcbRateApplicable,
} from './vocabulary.js';

export interface SeriesStats {
  count: number;
  earliest: DataPoint;
  latest: DataPoint;
  min: DataPoint;
  max: DataPoint;
  mean: number;
  deltaFromStart: number;
  deltaFromPeak: number;
  lastForecastPoint?: DataPoint;
}

function round3(n: number): number {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Selects the Euro Area (EA21) benchmark series from a single-area dataset (ECB policy rates / FX).
 */
export function selectEuroAreaSeries(
  dataset: IndicatorDataset | undefined | null
): DataPoint[] | undefined {
  if (!dataset) return undefined;
  return dataset.series[EURO_AREA_CODE] ?? Object.values(dataset.series)[0];
}

/**
 * True when primary + overlay form a valid Ex-Post Real Interest Rate comparison pair.
 */
export function isRealRatePair(
  indicatorId: string,
  overlayId: string | null | undefined
): boolean {
  if (!overlayId) return false;
  return (
    (indicatorId === 'hicp_inflation' || indicatorId === 'hicp_core') &&
    (overlayId === 'ecb_dfr' || overlayId === 'ecb_mrr')
  );
}

export type RealRateBand =
  | 'clearly_accommodative'
  | 'mildly_accommodative'
  | 'neutral'
  | 'mildly_restrictive'
  | 'clearly_restrictive';

export interface RealRateClassification {
  band: RealRateBand;
  shortLabel: string;
  detailLabel: string;
  tone: 'good' | 'bad' | 'neutral';
}

/**
 * Unified 5-band ex-post real interest rate classification (relative to r* ≈ 0% simplified benchmark).
 * Used consistently across KpiStrip, CompareTab insights, and MCP compute_macro_stats.
 */
export function classifyRealRate(
  realRate: number,
  locale: Locale,
  isCore = false
): RealRateClassification {
  const inflDe = isCore ? 'Kerninflation' : 'Inflation';
  const inflEn = isCore ? 'core inflation' : 'inflation';

  if (realRate < -1.0) {
    return {
      band: 'clearly_accommodative',
      shortLabel: locale === 'de' ? 'Deutlich expansiv' : 'Clearly accommodative',
      detailLabel:
        locale === 'de'
          ? `deutlich expansiv (${inflDe} deutlich über Leitzins; vereinfacht vs. r* ≈ 0 %)`
          : `clearly accommodative (${inflEn} well above policy rate; simplified vs. r* ≈ 0%)`,
      tone: 'bad',
    };
  }
  if (realRate < -0.2) {
    return {
      band: 'mildly_accommodative',
      shortLabel: locale === 'de' ? 'Leicht expansiv' : 'Mildly accommodative',
      detailLabel:
        locale === 'de'
          ? `leicht expansiv (${inflDe} über Leitzins; vereinfacht vs. r* ≈ 0 %)`
          : `mildly accommodative (${inflEn} above policy rate; simplified vs. r* ≈ 0%)`,
      tone: 'bad',
    };
  }
  if (realRate <= 0.2) {
    return {
      band: 'neutral',
      shortLabel: locale === 'de' ? 'Nahezu neutral' : 'Roughly neutral',
      detailLabel:
        locale === 'de'
          ? `nahezu neutral (Leitzins und ${inflDe} auf Augenhöhe; vereinfacht vs. r* ≈ 0 %)`
          : `roughly neutral (policy rate and ${inflEn} balanced; simplified vs. r* ≈ 0%)`,
      tone: 'neutral',
    };
  }
  if (realRate <= 1.0) {
    return {
      band: 'mildly_restrictive',
      shortLabel: locale === 'de' ? 'Leicht restriktiv' : 'Mildly restrictive',
      detailLabel:
        locale === 'de'
          ? `leicht restriktiv (Leitzins über ${inflDe}; vereinfacht vs. r* ≈ 0 %)`
          : `mildly restrictive (policy rate above ${inflEn}; simplified vs. r* ≈ 0%)`,
      tone: 'good',
    };
  }
  return {
    band: 'clearly_restrictive',
    shortLabel: locale === 'de' ? 'Deutlich restriktiv' : 'Clearly restrictive',
    detailLabel:
      locale === 'de'
        ? `deutlich restriktiv (Leitzins spürbar über ${inflDe}; vereinfacht vs. r* ≈ 0 %)`
        : `clearly restrictive (policy rate well above ${inflEn}; simplified vs. r* ≈ 0%)`,
    tone: 'good',
  };
}

export interface MaastrichtCheckResult {
  geo: string;
  isAggregate: boolean;
  debtThreshold: number;
  fiscalThreshold: number;
  latestActualDebt: DataPoint | null;
  projectedDebt: DataPoint | null;
  latestActualFiscal: DataPoint | null;
  projectedFiscal: DataPoint | null;
  actualDebtBreach: boolean;
  projectedDebtBreach: boolean;
  actualFiscalBreach: boolean;
  projectedFiscalBreach: boolean;
}

/**
 * Evaluates Maastricht fiscal benchmarks (60% gross debt, -3% fiscal balance) on both
 * latest realized actuals AND final AMECO forecast horizon, clearly flagging EU/Euro Area aggregates
 * where Art. 126 TFEU EDP thresholds are informational rather than legally binding.
 */
export function checkMaastricht(
  debtPoints: readonly DataPoint[] | undefined,
  fiscalPoints: readonly DataPoint[] | undefined,
  geo: string
): MaastrichtCheckResult {
  const debtThreshold =
    getIndicator('ameco_debt_gdp')?.referenceLines.find((r) => r.tone === 'warning')?.value ?? 60;
  const fiscalThreshold =
    getIndicator('ameco_fiscal_balance')?.referenceLines.find((r) => r.tone === 'warning')?.value ??
    -3;

  const sortedDebt = debtPoints ? [...debtPoints].sort((a, b) => comparePeriods(a.period, b.period)) : [];
  const sortedFiscal = fiscalPoints
    ? [...fiscalPoints].sort((a, b) => comparePeriods(a.period, b.period))
    : [];

  const actualDebts = sortedDebt.filter((p) => !p.isForecast);
  const forecastDebts = sortedDebt.filter((p) => p.isForecast);
  const actualFiscals = sortedFiscal.filter((p) => !p.isForecast);
  const forecastFiscals = sortedFiscal.filter((p) => p.isForecast);

  const latestActualDebt = actualDebts[actualDebts.length - 1] ?? null;
  const projectedDebt = forecastDebts[forecastDebts.length - 1] ?? latestActualDebt;
  const latestActualFiscal = actualFiscals[actualFiscals.length - 1] ?? null;
  const projectedFiscal = forecastFiscals[forecastFiscals.length - 1] ?? latestActualFiscal;

  return {
    geo,
    isAggregate: Boolean(getGeoEntity(geo)?.isAggregate),
    debtThreshold,
    fiscalThreshold,
    latestActualDebt,
    projectedDebt,
    latestActualFiscal,
    projectedFiscal,
    actualDebtBreach: latestActualDebt !== null && latestActualDebt.value > debtThreshold,
    projectedDebtBreach: projectedDebt !== null && projectedDebt.value > debtThreshold,
    actualFiscalBreach: latestActualFiscal !== null && latestActualFiscal.value < fiscalThreshold,
    projectedFiscalBreach: projectedFiscal !== null && projectedFiscal.value < fiscalThreshold,
  };
}

/**
 * Resolves the economically valid overlay geo for a given primary focus geo.
 * Never falls back to an arbitrary country (like Object.keys(series)[0]).
 */
export function resolveOverlayGeo(
  primaryGeo: string,
  overlayDataset: IndicatorDataset,
  overlayIndicatorId: string
): string | null {
  if (overlayDataset.series[primaryGeo]?.length) {
    return primaryGeo;
  }
  if (overlayIndicatorId === 'ecb_dfr' || overlayIndicatorId === 'ecb_mrr') {
    if (isEcbRateApplicable(primaryGeo) && overlayDataset.series[EURO_AREA_CODE]?.length) {
      return EURO_AREA_CODE;
    }
    return null;
  }
  if (overlayIndicatorId === 'eur_usd' && overlayDataset.series[EURO_AREA_CODE]?.length) {
    return EURO_AREA_CODE;
  }
  return null;
}

const RATE_INDICATORS = new Set([
  'ecb_dfr',
  'ecb_mrr',
  'de_mortgage_10y',
  'de_bund_10y',
  'gov_bond_10y',
]);
const INFLATION_INDICATORS = new Set([
  'hicp_inflation',
  'hicp_core',
  'hicp_energy',
  'hicp_food',
  'hicp_neig',
  'hicp_services',
  'destatis_cpi',
]);
const GDP_GROWTH_INDICATORS = new Set(['gdp_growth_q', 'ameco_gdp_growth']);
const UNEMPLOYMENT_INDICATORS = new Set(['unemployment_m', 'ameco_unemployment']);

/**
 * Returns true only when subtracting overlay from primary produces a meaningful economic spread
 * (e.g. two interest rates, two inflation rates, two GDP growth series, or two unemployment series).
 */
export function isComparableDiffPair(primaryId: string, overlayId: string): boolean {
  if (primaryId === overlayId) return true;
  if (RATE_INDICATORS.has(primaryId) && RATE_INDICATORS.has(overlayId)) return true;
  if (INFLATION_INDICATORS.has(primaryId) && INFLATION_INDICATORS.has(overlayId)) return true;
  if (GDP_GROWTH_INDICATORS.has(primaryId) && GDP_GROWTH_INDICATORS.has(overlayId)) return true;
  if (UNEMPLOYMENT_INDICATORS.has(primaryId) && UNEMPLOYMENT_INDICATORS.has(overlayId)) return true;
  return false;
}

/**
 * Finds the most recent realized (non-forecast) period present across ALL requested geos.
 */
export function findCommonLatestPeriod(
  dataset: IndicatorDataset,
  geos: readonly string[],
  fromPeriod?: string
): string | null {
  const activeGeos = geos.filter((g) => (dataset.series[g]?.length ?? 0) > 0);
  if (activeGeos.length === 0) return null;

  let common: Set<string> | null = null;
  for (const geo of activeGeos) {
    const pts = filterPointsFrom(dataset.series[geo] ?? [], fromPeriod).filter((p) => !p.isForecast);
    const periods = new Set(pts.map((p) => p.period));
    if (common === null) {
      common = periods;
    } else {
      const next = new Set<string>();
      for (const p of common) {
        if (periods.has(p)) next.add(p);
      }
      common = next;
    }
  }
  if (!common || common.size === 0) return null;
  const sorted = Array.from(common).sort(comparePeriods);
  return sorted[sorted.length - 1] ?? null;
}

/**
 * Evaluates whether a change from prevValue to latestValue is favorable ('good'), unfavorable ('bad'),
 * or neutral — respecting symmetric policy targets (e.g. 2.0% HICP) when configured.
 */
export function evaluateIndicatorDeltaTone(
  indicator: IndicatorDefinition,
  latestValue: number,
  prevValue: number
): 'good' | 'bad' | 'neutral' {
  const delta = latestValue - prevValue;
  if (Math.abs(delta) < 0.05) return 'neutral';

  if (indicator.targetValue !== undefined) {
    const prevDist = Math.abs(prevValue - indicator.targetValue);
    const currDist = Math.abs(latestValue - indicator.targetValue);
    if (Math.abs(currDist - prevDist) < 0.05) return 'neutral';
    return currDist < prevDist ? 'good' : 'bad';
  }

  if (indicator.higherIsBetter === null) return 'neutral';
  return (delta > 0) === indicator.higherIsBetter ? 'good' : 'bad';
}

/**
 * Filter a time series to points whose period falls within [fromPeriod, toPeriod],
 * properly normalizing annual (YYYY), quarterly (YYYY-Q#), and monthly (YYYY-MM) bounds.
 */
export function filterPointsFrom(
  points: readonly DataPoint[],
  fromPeriod?: string,
  toPeriod?: string
): DataPoint[] {
  const fromBounds = fromPeriod ? periodToMonthBounds(fromPeriod) : null;
  const toBounds = toPeriod ? periodToMonthBounds(toPeriod) : null;

  return points.filter((p) => {
    const ptBounds = periodToMonthBounds(p.period);
    if (ptBounds) {
      if (fromBounds && ptBounds.end < fromBounds.start) return false;
      if (toBounds && ptBounds.start > toBounds.end) return false;
      return true;
    }
    if (fromPeriod && p.period < fromPeriod) return false;
    if (toPeriod && p.period > `${toPeriod}\uffff`) return false;
    return true;
  });
}

/**
 * Computes summary statistics strictly over realized (non-forecast) points so future projections
 * never masquerade as past peaks, while exposing `lastForecastPoint` separately.
 */
export function computeSeriesStats(
  points: readonly DataPoint[],
  fromPeriod?: string
): SeriesStats | null {
  const filtered = filterPointsFrom(points, fromPeriod);
  if (filtered.length === 0) return null;

  const sorted = [...filtered].sort((a, b) => comparePeriods(a.period, b.period));
  const actuals = sorted.filter((p) => !p.isForecast);
  const basis = actuals.length > 0 ? actuals : sorted;

  const earliest = basis[0];
  const latest = basis[basis.length - 1];
  const lastForecastPoint = sorted.some((p) => p.isForecast)
    ? sorted[sorted.length - 1]
    : undefined;

  let min = basis[0];
  let max = basis[0];
  let sum = 0;

  for (const pt of basis) {
    sum += pt.value;
    if (pt.value < min.value) min = pt;
    if (pt.value > max.value) max = pt;
  }

  return {
    count: basis.length,
    earliest,
    latest,
    min,
    max,
    mean: round3(sum / basis.length),
    deltaFromStart: round3(latest.value - earliest.value),
    deltaFromPeak: round3(latest.value - max.value),
    lastForecastPoint,
  };
}

export interface RealRatePoint {
  period: string;
  policyRate: number;
  inflation: number;
  realRate: number;
}

/**
 * Aligns policy-rate and inflation monthly series by period and computes
 * Ex-Post Real Interest Rate = Policy Rate - Inflation.
 * When `geo` is provided, filters out periods where the economy was NOT governed by the ECB
 * (e.g. PL/SE/EU27 always excluded; HR before 2023-01 and BG before 2026-01 excluded).
 */
export function computeRealInterestRateSeries(
  policyRatePoints: readonly DataPoint[],
  inflationPoints: readonly DataPoint[],
  fromPeriod?: string,
  geo?: string
): RealRatePoint[] {
  const rateByPeriod = new Map<string, number>();
  for (const pt of filterPointsFrom(policyRatePoints, fromPeriod)) {
    rateByPeriod.set(pt.period, pt.value);
  }

  const out: RealRatePoint[] = [];
  for (const inf of filterPointsFrom(inflationPoints, fromPeriod)) {
    if (geo && !isEcbRateApplicable(geo, inf.period)) continue;
    const rate = rateByPeriod.get(inf.period);
    if (rate !== undefined) {
      const rr = Number((rate - inf.value).toFixed(2));
      out.push({
        period: inf.period,
        policyRate: rate,
        inflation: inf.value,
        realRate: Object.is(rr, -0) ? 0 : rr,
      });
    }
  }
  return out.sort((a, b) => comparePeriods(a.period, b.period));
}

export interface CorrelationResult {
  overlapCount: number;
  pearsonR: number;
  /** First-difference (period-to-period Δ) Pearson correlation — guards against spurious trend correlation */
  changesPearsonR: number | null;
  changesOverlapCount: number;
  strength:
    | 'strong_positive'
    | 'moderate_positive'
    | 'weak'
    | 'moderate_negative'
    | 'strong_negative';
  alignment: 'exact' | 'monthly_to_quarterly' | 'monthly_to_annual' | 'quarterly_to_annual';
}

export interface DetailedCorrelationOutcome {
  result: CorrelationResult | null;
  reason?: 'frequency_mismatch' | 'insufficient_overlap' | 'zero_variance';
  overlapCount: number;
  requiredOverlap: number;
}

function aggregateMonthlyToQuarterly(points: readonly DataPoint[]): DataPoint[] {
  const buckets = new Map<string, Map<string, number>>();
  for (const pt of points) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(pt.period);
    if (!m) continue;
    const q = Math.ceil(Number(m[2]) / 3);
    const key = `${m[1]}-Q${q}`;
    const monthMap = buckets.get(key) ?? new Map<string, number>();
    monthMap.set(m[2], pt.value);
    buckets.set(key, monthMap);
  }
  const out: DataPoint[] = [];
  for (const [period, monthMap] of buckets.entries()) {
    // Require all 3 complete months so partial in-progress quarters never distort averages
    if (monthMap.size < 3) continue;
    const vals = Array.from(monthMap.values());
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    out.push({ period, value: round3(avg) });
  }
  return out.sort((a, b) => comparePeriods(a.period, b.period));
}

function aggregateMonthlyToAnnual(points: readonly DataPoint[]): DataPoint[] {
  const buckets = new Map<string, Map<string, number>>();
  for (const pt of points) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(pt.period);
    if (!m) continue;
    const monthMap = buckets.get(m[1]) ?? new Map<string, number>();
    monthMap.set(m[2], pt.value);
    buckets.set(m[1], monthMap);
  }
  const out: DataPoint[] = [];
  for (const [period, monthMap] of buckets.entries()) {
    if (monthMap.size < 12) continue;
    const vals = Array.from(monthMap.values());
    out.push({ period, value: round3(vals.reduce((a, b) => a + b, 0) / vals.length) });
  }
  return out.sort((a, b) => comparePeriods(a.period, b.period));
}

function aggregateQuarterlyToAnnual(points: readonly DataPoint[]): DataPoint[] {
  const buckets = new Map<string, Map<string, number>>();
  for (const pt of points) {
    const q = /^(\d{4})-Q([1-4])$/.exec(pt.period);
    if (!q) continue;
    const qMap = buckets.get(q[1]) ?? new Map<string, number>();
    qMap.set(q[2], pt.value);
    buckets.set(q[1], qMap);
  }
  const out: DataPoint[] = [];
  for (const [period, qMap] of buckets.entries()) {
    if (qMap.size < 4) continue;
    const vals = Array.from(qMap.values());
    out.push({ period, value: round3(vals.reduce((a, b) => a + b, 0) / vals.length) });
  }
  return out.sort((a, b) => comparePeriods(a.period, b.period));
}

function detectFreq(points: readonly DataPoint[]): 'M' | 'Q' | 'A' | 'unknown' {
  const sample = points[0]?.period ?? '';
  if (/^\d{4}-\d{2}$/.test(sample)) return 'M';
  if (/^\d{4}-Q[1-4]$/.test(sample)) return 'Q';
  if (/^\d{4}$/.test(sample)) return 'A';
  return 'unknown';
}

function pearsonFromPairs(pairs: ReadonlyArray<readonly [number, number]>): number | null {
  const n = pairs.length;
  if (n < 3) return null;
  const meanA = pairs.reduce((acc, [a]) => acc + a, 0) / n;
  const meanB = pairs.reduce((acc, [, b]) => acc + b, 0) / n;

  let cov = 0;
  let varA = 0;
  let varB = 0;

  for (const [a, b] of pairs) {
    const da = a - meanA;
    const db = b - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }

  const denom = Math.sqrt(varA * varB);
  if (denom === 0) return null;
  return round3(cov / denom);
}

export function computePearsonCorrelationDetailed(
  seriesA: readonly DataPoint[],
  seriesB: readonly DataPoint[],
  fromPeriod?: string,
  options?: { minOverlap?: number }
): DetailedCorrelationOutcome {
  let aPts = filterPointsFrom(seriesA, fromPeriod)
    .filter((p) => !p.isForecast)
    .sort((a, b) => comparePeriods(a.period, b.period));
  let bPts = filterPointsFrom(seriesB, fromPeriod)
    .filter((p) => !p.isForecast)
    .sort((a, b) => comparePeriods(a.period, b.period));

  let alignment: CorrelationResult['alignment'] = 'exact';
  const freqA = detectFreq(aPts);
  const freqB = detectFreq(bPts);

  if (freqA === 'unknown' || freqB === 'unknown') {
    return { result: null, reason: 'insufficient_overlap', overlapCount: 0, requiredOverlap: 5 };
  }

  let effectiveFreq: 'M' | 'Q' | 'A' = freqA;
  if (freqA !== freqB) {
    if (freqA === 'Q' && freqB === 'M') {
      bPts = aggregateMonthlyToQuarterly(bPts);
      alignment = 'monthly_to_quarterly';
      effectiveFreq = 'Q';
    } else if (freqA === 'M' && freqB === 'Q') {
      aPts = aggregateMonthlyToQuarterly(aPts);
      alignment = 'monthly_to_quarterly';
      effectiveFreq = 'Q';
    } else if (freqA === 'A' && freqB === 'M') {
      bPts = aggregateMonthlyToAnnual(bPts);
      alignment = 'monthly_to_annual';
      effectiveFreq = 'A';
    } else if (freqA === 'M' && freqB === 'A') {
      aPts = aggregateMonthlyToAnnual(aPts);
      alignment = 'monthly_to_annual';
      effectiveFreq = 'A';
    } else if (freqA === 'A' && freqB === 'Q') {
      bPts = aggregateQuarterlyToAnnual(bPts);
      alignment = 'quarterly_to_annual';
      effectiveFreq = 'A';
    } else if (freqA === 'Q' && freqB === 'A') {
      aPts = aggregateQuarterlyToAnnual(aPts);
      alignment = 'quarterly_to_annual';
      effectiveFreq = 'A';
    } else {
      return { result: null, reason: 'frequency_mismatch', overlapCount: 0, requiredOverlap: 5 };
    }
  }

  const defaultRequired = effectiveFreq === 'M' ? 12 : effectiveFreq === 'Q' ? 6 : 5;
  const requiredOverlap = options?.minOverlap ?? defaultRequired;

  const mapB = new Map<string, number>();
  for (const pt of bPts) {
    mapB.set(pt.period, pt.value);
  }

  const aligned: Array<{ period: string; a: number; b: number }> = [];
  for (const pt of aPts) {
    const bVal = mapB.get(pt.period);
    if (bVal !== undefined) {
      aligned.push({ period: pt.period, a: pt.value, b: bVal });
    }
  }

  if (aligned.length < requiredOverlap) {
    return {
      result: null,
      reason: 'insufficient_overlap',
      overlapCount: aligned.length,
      requiredOverlap,
    };
  }

  const pairs = aligned.map((p) => [p.a, p.b] as const);
  const r = pearsonFromPairs(pairs);
  if (r === null) {
    return {
      result: null,
      reason: 'zero_variance',
      overlapCount: aligned.length,
      requiredOverlap,
    };
  }

  const diffPairs: Array<readonly [number, number]> = [];
  for (let i = 1; i < aligned.length; i++) {
    diffPairs.push([aligned[i].a - aligned[i - 1].a, aligned[i].b - aligned[i - 1].b]);
  }
  const changesPearsonR = diffPairs.length >= 3 ? pearsonFromPairs(diffPairs) : null;

  let strength: CorrelationResult['strength'] = 'weak';
  if (r >= 0.7) strength = 'strong_positive';
  else if (r >= 0.35) strength = 'moderate_positive';
  else if (r <= -0.7) strength = 'strong_negative';
  else if (r <= -0.35) strength = 'moderate_negative';

  return {
    result: {
      overlapCount: aligned.length,
      pearsonR: r,
      changesPearsonR,
      changesOverlapCount: diffPairs.length,
      strength,
      alignment,
    },
    overlapCount: aligned.length,
    requiredOverlap,
  };
}

export function computePearsonCorrelation(
  seriesA: readonly DataPoint[],
  seriesB: readonly DataPoint[],
  fromPeriod?: string,
  options?: { minOverlap?: number }
): CorrelationResult | null {
  return computePearsonCorrelationDetailed(seriesA, seriesB, fromPeriod, options).result;
}

export interface PlainLanguageInsight {
  kind: 'highlight' | 'spread' | 'real_rate' | 'forecast' | 'trend';
  text: string;
}

/**
 * Generates deterministic, 100% data-grounded plain-language insights (zero AI hallucination risk).
 */
export function generatePlainLanguageInsights(params: {
  indicator: IndicatorDefinition;
  dataset: IndicatorDataset;
  geos: readonly string[];
  fromPeriod: string;
  locale: Locale;
  overlayIndicator?: IndicatorDefinition | null;
  overlayDataset?: IndicatorDataset | null;
}): PlainLanguageInsight[] {
  const {
    indicator,
    dataset,
    geos,
    fromPeriod,
    locale,
    overlayIndicator,
    overlayDataset,
  } = params;

  const insights: PlainLanguageInsight[] = [];
  const statsByGeo: Array<{ geo: string; stats: SeriesStats }> = [];

  for (const geo of geos) {
    const pts = dataset.series[geo];
    if (!pts || pts.length === 0) continue;
    const stats = computeSeriesStats(pts, fromPeriod);
    if (stats) statsByGeo.push({ geo, stats });
  }

  if (statsByGeo.length === 0) return insights;

  // 1. Latest cross-country ranking or single-series latest summary
  if (statsByGeo.length > 1) {
    const sortedLatest = [...statsByGeo].sort(
      (a, b) => b.stats.latest.value - a.stats.latest.value
    );
    const highest = sortedLatest[0];
    const lowest = sortedLatest[sortedLatest.length - 1];
    const spread = Math.abs(highest.stats.latest.value - lowest.stats.latest.value);

    const uniquePeriods = new Set(statsByGeo.map((s) => s.stats.latest.period));
    const allSamePeriod = uniquePeriods.size === 1;
    const hiPeriod = formatPeriodLabel(highest.stats.latest.period, locale);
    const loPeriod = formatPeriodLabel(lowest.stats.latest.period, locale);
    const spreadText = formatSignedDelta(spread, indicator.unit, locale).replace(/^\+/, '');

    insights.push({
      kind: 'spread',
      text: allSamePeriod
        ? locale === 'de'
          ? `Aktueller Stand (${hiPeriod}): ${getGeoLabel(highest.geo, locale)} liegt mit ${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)} am höchsten, ${getGeoLabel(lowest.geo, locale)} mit ${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)} am niedrigsten (Spanne: ${spreadText}).`
          : `Latest reading (${hiPeriod}): ${getGeoLabel(highest.geo, locale)} is highest at ${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)} and ${getGeoLabel(lowest.geo, locale)} is lowest at ${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)} (spread: ${spreadText}).`
        : locale === 'de'
          ? `Aktuelle Stände (teils unterschiedliche Meldestände): ${getGeoLabel(highest.geo, locale)} liegt am höchsten (${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)}, ${hiPeriod}), ${getGeoLabel(lowest.geo, locale)} am niedrigsten (${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)}, ${loPeriod}; Spanne: ${spreadText}).`
          : `Latest readings (mixed reporting periods): ${getGeoLabel(highest.geo, locale)} is highest (${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)}, ${hiPeriod}) and ${getGeoLabel(lowest.geo, locale)} is lowest (${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)}, ${loPeriod}; spread: ${spreadText}).`,
    });
  } else {
    const only = statsByGeo[0];
    insights.push({
      kind: 'highlight',
      text:
        locale === 'de'
          ? `${getGeoLabel(only.geo, locale)} steht aktuell (${formatPeriodLabel(only.stats.latest.period, locale)}) bei ${formatUnitValue(only.stats.latest.value, indicator.unit, locale)} – eine Veränderung von ${formatSignedDelta(only.stats.deltaFromStart, indicator.unit, locale)} seit ${formatPeriodLabel(only.stats.earliest.period, locale)}.`
          : `${getGeoLabel(only.geo, locale)} currently stands at ${formatUnitValue(only.stats.latest.value, indicator.unit, locale)} (${formatPeriodLabel(only.stats.latest.period, locale)}), a change of ${formatSignedDelta(only.stats.deltaFromStart, indicator.unit, locale)} since ${formatPeriodLabel(only.stats.earliest.period, locale)}.`,
    });
  }

  // 2. Peak & pullback since fromPeriod (strictly realized actuals; no double negative!)
  const focus = statsByGeo[0];
  const pullbackMag = Math.abs(focus.stats.deltaFromPeak);
  if (pullbackMag >= 0.3) {
    const peakIsYearOnly = /^\d{4}$/.test(focus.stats.max.period);
    const peakPeriodDe = peakIsYearOnly
      ? `im Jahr ${focus.stats.max.period}`
      : `im ${formatPeriodLabel(focus.stats.max.period, locale)}`;
    const pullbackStr = formatSignedDelta(pullbackMag, indicator.unit, locale).replace(/^\+/, '');
    insights.push({
      kind: 'trend',
      text:
        locale === 'de'
          ? `Höchststand seit ${fromPeriod}: ${getGeoLabel(focus.geo, locale)} erreichte ${formatUnitValue(focus.stats.max.value, indicator.unit, locale)} ${peakPeriodDe} und liegt heute ${pullbackStr} darunter.`
          : `Peak since ${fromPeriod}: ${getGeoLabel(focus.geo, locale)} peaked at ${formatUnitValue(focus.stats.max.value, indicator.unit, locale)} in ${formatPeriodLabel(focus.stats.max.period, locale)} and is now ${pullbackStr} below that high.`,
    });
  }

  // 3. Special Ex-Post Real Interest Rate insight when comparing HICP Inflation (or Core HICP) + ECB Policy Rate
  if (isRealRatePair(indicator.id, overlayIndicator?.id) && overlayIndicator && overlayDataset) {
    const ratePoints = selectEuroAreaSeries(overlayDataset);
    const eurozoneGeos = statsByGeo.filter((s) => isEcbRateApplicable(s.geo, s.stats.latest.period));
    const refGeo =
      eurozoneGeos.find((s) => s.geo === EURO_AREA_CODE) ?? eurozoneGeos[0];

    if (ratePoints && refGeo) {
      const realSeries = computeRealInterestRateSeries(
        ratePoints,
        dataset.series[refGeo.geo] ?? [],
        fromPeriod,
        refGeo.geo
      );
      const latestReal = realSeries[realSeries.length - 1];
      if (latestReal) {
        const isCore = indicator.id === 'hicp_core';
        const inflLabelDe = isCore ? 'Kerninflation' : 'Inflation';
        const inflLabelEn = isCore ? 'core inflation' : 'inflation';
        const stance = classifyRealRate(latestReal.realRate, locale, isCore);
        insights.push({
          kind: 'real_rate',
          text:
            locale === 'de'
              ? `Ex-post-Realzins (${getGeoLabel(refGeo.geo, locale)}, ${formatPeriodLabel(latestReal.period, locale)}): Leitzins ${formatNumber(latestReal.policyRate, locale, 2)}\u00A0% minus ${inflLabelDe} ${formatNumber(latestReal.inflation, locale, 1)}\u00A0% = ${formatSignedDelta(latestReal.realRate, 'pct', locale, 2)} → geldpolitisch ${stance.detailLabel}.`
              : `Ex-post real rate (${getGeoLabel(refGeo.geo, locale)}, ${formatPeriodLabel(latestReal.period, locale)}): Policy rate ${formatNumber(latestReal.policyRate, locale, 2)}% minus ${inflLabelEn} ${formatNumber(latestReal.inflation, locale, 1)}% = ${formatSignedDelta(latestReal.realRate, 'pct', locale, 2)} → ${stance.detailLabel}.`,
        });
      }
    } else if (eurozoneGeos.length === 0) {
      insights.push({
        kind: 'real_rate',
        text:
          locale === 'de'
            ? `Realzins-Hinweis: Der EZB-Leitzins gilt nur im Euroraum. Für die gewählten Nicht-Euro-Länder (${statsByGeo.map((s) => getGeoLabel(s.geo, locale)).join(', ')}) wird kein EZB-Realzins berechnet.`
            : `Real-rate note: The ECB policy rate only governs the Euro Area. No ECB real interest rate is computed for the selected non-Euro economies (${statsByGeo.map((s) => getGeoLabel(s.geo, locale)).join(', ')}).`,
      });
    }
  } else if (overlayIndicator && overlayDataset) {
    const overlayGeoKey = resolveOverlayGeo(focus.geo, overlayDataset, overlayIndicator.id);
    const overlayPts = overlayGeoKey ? overlayDataset.series[overlayGeoKey] : undefined;
    if (overlayGeoKey && overlayPts && overlayPts.length > 0) {
      const ovStats = computeSeriesStats(overlayPts, fromPeriod);
      const corr = computePearsonCorrelation(
        dataset.series[focus.geo] ?? [],
        overlayPts,
        fromPeriod
      );
      if (ovStats) {
        let diff: number | null = null;
        let diffPeriod: string | null = null;
        if (
          indicator.unit === overlayIndicator.unit &&
          isComparableDiffPair(indicator.id, overlayIndicator.id)
        ) {
          const primaryPts = filterPointsFrom(dataset.series[focus.geo] ?? [], fromPeriod).filter(
            (p) => !p.isForecast
          );
          const ovMap = new Map(
            filterPointsFrom(overlayPts, fromPeriod)
              .filter((p) => !p.isForecast)
              .map((p) => [p.period, p.value])
          );
          for (let i = primaryPts.length - 1; i >= 0; i--) {
            const matchedOv = ovMap.get(primaryPts[i].period);
            if (matchedOv !== undefined) {
              diff = primaryPts[i].value - matchedOv;
              diffPeriod = primaryPts[i].period;
              break;
            }
          }
        }
        const ovGeoTag =
          overlayGeoKey !== focus.geo ? ` (${getGeoLabel(overlayGeoKey, locale)})` : '';
        const corrLabelDe =
          corr && corr.pearsonR < -0.15
            ? 'Gegenlauf'
            : corr && corr.pearsonR > 0.15
              ? 'Gleichlauf'
              : 'Korrelation';
        const corrLabelEn =
          corr && corr.pearsonR < -0.15
            ? 'inverse correlation'
            : corr && corr.pearsonR > 0.15
              ? 'co-movement'
              : 'correlation';
        const diffPart =
          diff !== null && diffPeriod
            ? locale === 'de'
              ? ` (Abstand ${getGeoLabel(focus.geo, locale)} vs. ${getGeoLabel(overlayGeoKey, locale)} im ${formatPeriodLabel(diffPeriod, locale)}: ${formatSignedDelta(diff, indicator.unit, locale)})`
              : ` (gap ${getGeoLabel(focus.geo, locale)} vs. ${getGeoLabel(overlayGeoKey, locale)} in ${formatPeriodLabel(diffPeriod, locale)}: ${formatSignedDelta(diff, indicator.unit, locale)})`
            : '';
        const corrText = corr
          ? locale === 'de'
            ? ` (${corrLabelDe} Niveau r = ${formatNumber(corr.pearsonR, locale, 2)}${corr.changesPearsonR !== null ? `, Δ r = ${formatNumber(corr.changesPearsonR, locale, 2)}` : ''})`
            : ` (${corrLabelEn} level r = ${formatNumber(corr.pearsonR, locale, 2)}${corr.changesPearsonR !== null ? `, Δ r = ${formatNumber(corr.changesPearsonR, locale, 2)}` : ''})`
          : '';
        insights.push({
          kind: 'real_rate',
          text:
            locale === 'de'
              ? `Vergleich mit ${overlayIndicator.shortTitle.de}${ovGeoTag}: Aktuell ${formatUnitValue(ovStats.latest.value, overlayIndicator.unit, locale)} (${formatPeriodLabel(ovStats.latest.period, locale)})${diffPart}${corrText}.`
              : `Compared with ${overlayIndicator.shortTitle.en}${ovGeoTag}: Currently ${formatUnitValue(ovStats.latest.value, overlayIndicator.unit, locale)} (${formatPeriodLabel(ovStats.latest.period, locale)})${diffPart}${corrText}.`,
        });
      }
    }
  }

  // 4. Forecast outlook for AMECO forecast series
  if (indicator.isForecastCapable) {
    const forecastPoints = statsByGeo
      .filter((s) => s.stats.lastForecastPoint)
      .sort(
        (a, b) =>
          (b.stats.lastForecastPoint?.value ?? -Infinity) -
          (a.stats.lastForecastPoint?.value ?? -Infinity)
      );
    if (forecastPoints.length > 0) {
      const top = forecastPoints[0];
      const bottom = forecastPoints[forecastPoints.length - 1];
      const horizon = top.stats.lastForecastPoint!.period;
      insights.push({
        kind: 'forecast',
        text:
          locale === 'de'
            ? `EU-Kommissionsprognose bis ${horizon}: Am höchsten prognostiziert für ${getGeoLabel(top.geo, locale)} (${formatUnitValue(top.stats.lastForecastPoint!.value, indicator.unit, locale)}), am niedrigsten für ${getGeoLabel(bottom.geo, locale)} (${formatUnitValue(bottom.stats.lastForecastPoint!.value, indicator.unit, locale)}).`
            : `EU Commission forecast for ${horizon}: Highest projected for ${getGeoLabel(top.geo, locale)} (${formatUnitValue(top.stats.lastForecastPoint!.value, indicator.unit, locale)}), lowest for ${getGeoLabel(bottom.geo, locale)} (${formatUnitValue(bottom.stats.lastForecastPoint!.value, indicator.unit, locale)}).`,
      });
    }
  }

  return insights;
}
