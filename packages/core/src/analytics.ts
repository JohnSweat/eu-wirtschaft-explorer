import type { DataPoint, IndicatorDefinition, IndicatorDataset } from './schemas.js';
import {
  formatNumber,
  formatPeriodLabel,
  formatSignedDelta,
  formatUnitValue,
  type Locale,
} from './i18n.js';
import { getGeoLabel } from './vocabulary.js';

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

/**
 * Filter a time series to points whose period starts at or after `fromPeriod` (e.g. "2021" or "2021-01").
 */
export function filterPointsFrom(
  points: readonly DataPoint[],
  fromPeriod?: string,
  toPeriod?: string
): DataPoint[] {
  return points.filter((p) => {
    if (fromPeriod && p.period < fromPeriod) return false;
    if (toPeriod && p.period > `${toPeriod}\uffff`) return false;
    return true;
  });
}

export function computeSeriesStats(
  points: readonly DataPoint[],
  fromPeriod?: string
): SeriesStats | null {
  const filtered = filterPointsFrom(points, fromPeriod);
  if (filtered.length === 0) return null;

  const sorted = [...filtered].sort((a, b) => a.period.localeCompare(b.period));
  const actuals = sorted.filter((p) => !p.isForecast);
  const latest = actuals.length > 0 ? actuals[actuals.length - 1] : sorted[sorted.length - 1];
  const lastForecastPoint =
    sorted.some((p) => p.isForecast) ? sorted[sorted.length - 1] : undefined;

  const earliest = sorted[0];
  let min = sorted[0];
  let max = sorted[0];
  let sum = 0;

  for (const pt of sorted) {
    sum += pt.value;
    if (pt.value < min.value) min = pt;
    if (pt.value > max.value) max = pt;
  }

  return {
    count: sorted.length,
    earliest,
    latest,
    min,
    max,
    mean: sum / sorted.length,
    deltaFromStart: latest.value - earliest.value,
    deltaFromPeak: latest.value - max.value,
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
 * Real Interest Rate = Policy Rate - Inflation.
 */
export function computeRealInterestRateSeries(
  policyRatePoints: readonly DataPoint[],
  inflationPoints: readonly DataPoint[],
  fromPeriod?: string
): RealRatePoint[] {
  const rateByPeriod = new Map<string, number>();
  for (const pt of filterPointsFrom(policyRatePoints, fromPeriod)) {
    rateByPeriod.set(pt.period, pt.value);
  }

  const out: RealRatePoint[] = [];
  for (const inf of filterPointsFrom(inflationPoints, fromPeriod)) {
    const rate = rateByPeriod.get(inf.period);
    if (rate !== undefined) {
      out.push({
        period: inf.period,
        policyRate: rate,
        inflation: inf.value,
        realRate: Number((rate - inf.value).toFixed(2)),
      });
    }
  }
  return out.sort((a, b) => a.period.localeCompare(b.period));
}

export interface CorrelationResult {
  overlapCount: number;
  pearsonR: number;
  strength: 'strong_positive' | 'moderate_positive' | 'weak' | 'moderate_negative' | 'strong_negative';
}

export function computePearsonCorrelation(
  seriesA: readonly DataPoint[],
  seriesB: readonly DataPoint[],
  fromPeriod?: string
): CorrelationResult | null {
  const mapB = new Map<string, number>();
  for (const pt of filterPointsFrom(seriesB, fromPeriod)) {
    mapB.set(pt.period, pt.value);
  }

  const pairs: Array<[number, number]> = [];
  for (const pt of filterPointsFrom(seriesA, fromPeriod)) {
    const bVal = mapB.get(pt.period);
    if (bVal !== undefined) {
      pairs.push([pt.value, bVal]);
    }
  }

  if (pairs.length < 3) return null;

  const n = pairs.length;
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

  const r = Number((cov / denom).toFixed(3));
  let strength: CorrelationResult['strength'] = 'weak';
  if (r >= 0.7) strength = 'strong_positive';
  else if (r >= 0.35) strength = 'moderate_positive';
  else if (r <= -0.7) strength = 'strong_negative';
  else if (r <= -0.35) strength = 'moderate_negative';

  return { overlapCount: n, pearsonR: r, strength };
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
    const spread = highest.stats.latest.value - lowest.stats.latest.value;

    const periodLabel = formatPeriodLabel(highest.stats.latest.period, locale);
    insights.push({
      kind: 'spread',
      text:
        locale === 'de'
          ? `Aktueller Stand (${periodLabel}): ${getGeoLabel(highest.geo, locale)} liegt mit ${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)} am höchsten, ${getGeoLabel(lowest.geo, locale)} mit ${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)} am niedrigsten (Spanne: ${formatSignedDelta(spread, indicator.unit, locale).replace(/^\+/, '')}).`
          : `Latest reading (${periodLabel}): ${getGeoLabel(highest.geo, locale)} is highest at ${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)} and ${getGeoLabel(lowest.geo, locale)} is lowest at ${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)} (spread: ${formatSignedDelta(spread, indicator.unit, locale).replace(/^\+/, '')}).`,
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

  // 2. Peak & pullback since fromPeriod (for primary focus country)
  const focus = statsByGeo[0];
  if (Math.abs(focus.stats.deltaFromPeak) >= 0.3) {
    const peakIsYearOnly = /^\d{4}$/.test(focus.stats.max.period);
    const peakPeriodDe = peakIsYearOnly
      ? `im Jahr ${focus.stats.max.period}`
      : `im ${formatPeriodLabel(focus.stats.max.period, locale)}`;
    insights.push({
      kind: 'trend',
      text:
        locale === 'de'
          ? `Höchststand seit ${fromPeriod}: ${getGeoLabel(focus.geo, locale)} erreichte ${formatUnitValue(focus.stats.max.value, indicator.unit, locale)} ${peakPeriodDe} und liegt heute ${formatSignedDelta(focus.stats.deltaFromPeak, indicator.unit, locale)} darunter.`
          : `Peak since ${fromPeriod}: ${getGeoLabel(focus.geo, locale)} peaked at ${formatUnitValue(focus.stats.max.value, indicator.unit, locale)} in ${formatPeriodLabel(focus.stats.max.period, locale)} and is now ${formatSignedDelta(focus.stats.deltaFromPeak, indicator.unit, locale)} below that high.`,
    });
  }

  // 3. Special Real Interest Rate insight when comparing HICP Inflation + ECB Policy Rate
  if (
    indicator.id === 'hicp_inflation' &&
    overlayIndicator &&
    (overlayIndicator.id === 'ecb_dfr' || overlayIndicator.id === 'ecb_mrr') &&
    overlayDataset
  ) {
    const ratePoints = overlayDataset.series['EA20'] ?? Object.values(overlayDataset.series)[0];
    const refGeo = statsByGeo.find((s) => s.geo === 'EA20') ?? statsByGeo[0];
    if (ratePoints && refGeo) {
      const realSeries = computeRealInterestRateSeries(
        ratePoints,
        dataset.series[refGeo.geo] ?? [],
        fromPeriod
      );
      const latestReal = realSeries[realSeries.length - 1];
      if (latestReal) {
        const stanceDe =
          latestReal.realRate > 0.2
            ? 'leicht restriktiv (Zins liegt über der Inflation)'
            : latestReal.realRate < -0.2
              ? 'expansiv (Inflation liegt über dem Leitzins)'
              : 'nahezu neutral (Zins und Inflation auf Augenhöhe)';
        const stanceEn =
          latestReal.realRate > 0.2
            ? 'mildly restrictive (policy rate sits above inflation)'
            : latestReal.realRate < -0.2
              ? 'accommodative (inflation exceeds the policy rate)'
              : 'roughly neutral (rate and inflation are balanced)';
        insights.push({
          kind: 'real_rate',
          text:
            locale === 'de'
              ? `Realzins-Check (${getGeoLabel(refGeo.geo, locale)}, ${formatPeriodLabel(latestReal.period, locale)}): Leitzins ${formatNumber(latestReal.policyRate, locale, 2)} % minus Inflation ${formatNumber(latestReal.inflation, locale, 1)} % = ${formatSignedDelta(latestReal.realRate, 'pct', locale)} → geldpolitisch ${stanceDe}.`
              : `Real-rate check (${getGeoLabel(refGeo.geo, locale)}, ${formatPeriodLabel(latestReal.period, locale)}): Policy rate ${formatNumber(latestReal.policyRate, locale, 2)}% minus inflation ${formatNumber(latestReal.inflation, locale, 1)}% = ${formatSignedDelta(latestReal.realRate, 'pct', locale)} → monetary stance is ${stanceEn}.`,
        });
      }
    }
  } else if (overlayIndicator && overlayDataset) {
    // Generic overlay comparison (e.g., German mortgages vs ECB DFR or 10Y Bund)
    const overlayGeoKey =
      overlayDataset.series[focus.geo] ? focus.geo : Object.keys(overlayDataset.series)[0];
    const overlayPts = overlayGeoKey ? overlayDataset.series[overlayGeoKey] : undefined;
    if (overlayPts && overlayPts.length > 0) {
      const ovStats = computeSeriesStats(overlayPts, fromPeriod);
      const corr = computePearsonCorrelation(
        dataset.series[focus.geo] ?? [],
        overlayPts,
        fromPeriod
      );
      if (ovStats) {
        const diff =
          indicator.unit === overlayIndicator.unit
            ? focus.stats.latest.value - ovStats.latest.value
            : null;
        const corrText = corr
          ? locale === 'de'
            ? ` (Gleichlauf r = ${formatNumber(corr.pearsonR, locale, 2)})`
            : ` (correlation r = ${formatNumber(corr.pearsonR, locale, 2)})`
          : '';
        insights.push({
          kind: 'real_rate',
          text:
            locale === 'de'
              ? `Vergleich mit ${overlayIndicator.shortTitle.de}: Aktuell ${formatUnitValue(ovStats.latest.value, overlayIndicator.unit, locale)}${diff !== null ? ` (Abstand zu ${getGeoLabel(focus.geo, locale)}: ${formatSignedDelta(diff, indicator.unit, locale)})` : ''}${corrText}.`
              : `Compared with ${overlayIndicator.shortTitle.en}: Currently ${formatUnitValue(ovStats.latest.value, overlayIndicator.unit, locale)}${diff !== null ? ` (gap vs. ${getGeoLabel(focus.geo, locale)}: ${formatSignedDelta(diff, indicator.unit, locale)})` : ''}${corrText}.`,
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
