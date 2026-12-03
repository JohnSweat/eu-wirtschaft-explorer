import type { DataPoint, IndicatorDefinition, IndicatorDataset } from './schemas.js';
import {
  formatNumber,
  formatPeriodLabel,
  formatSignedDelta,
  formatUnitValue,
  type Locale,
} from './i18n.js';
import { EURO_AREA_CODE, getGeoLabel } from './vocabulary.js';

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

function periodToMonthBounds(period: string): { start: number; end: number } | null {
  const trimmed = period.trim();
  const yOnly = /^(\d{4})$/.exec(trimmed);
  if (yOnly) {
    const y = Number(yOnly[1]);
    return { start: y * 12 + 1, end: y * 12 + 12 };
  }
  const ym = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(trimmed);
  if (ym) {
    const m = Number(ym[1]) * 12 + Number(ym[2]);
    return { start: m, end: m };
  }
  const yq = /^(\d{4})-Q([1-4])$/i.exec(trimmed);
  if (yq) {
    const y = Number(yq[1]);
    const q = Number(yq[2]);
    return { start: y * 12 + (q - 1) * 3 + 1, end: y * 12 + q * 3 };
  }
  return null;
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

  const sorted = [...filtered].sort((a, b) => a.period.localeCompare(b.period));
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
    mean: sum / basis.length,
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
  strength:
    | 'strong_positive'
    | 'moderate_positive'
    | 'weak'
    | 'moderate_negative'
    | 'strong_negative';
  alignment: 'exact' | 'monthly_to_quarterly';
}

function aggregateMonthlyToQuarterly(points: readonly DataPoint[]): DataPoint[] {
  const buckets = new Map<string, number[]>();
  for (const pt of points) {
    const m = /^(\d{4})-(\d{2})$/.exec(pt.period);
    if (!m) continue;
    const q = Math.ceil(Number(m[2]) / 3);
    const key = `${m[1]}-Q${q}`;
    const list = buckets.get(key) ?? [];
    list.push(pt.value);
    buckets.set(key, list);
  }
  const out: DataPoint[] = [];
  for (const [period, vals] of buckets.entries()) {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    out.push({ period, value: Number(avg.toFixed(3)) });
  }
  return out.sort((a, b) => a.period.localeCompare(b.period));
}

function detectFreq(points: readonly DataPoint[]): 'M' | 'Q' | 'A' | 'unknown' {
  const sample = points[0]?.period ?? '';
  if (/^\d{4}-\d{2}$/.test(sample)) return 'M';
  if (/^\d{4}-Q[1-4]$/.test(sample)) return 'Q';
  if (/^\d{4}$/.test(sample)) return 'A';
  return 'unknown';
}

export function computePearsonCorrelation(
  seriesA: readonly DataPoint[],
  seriesB: readonly DataPoint[],
  fromPeriod?: string
): CorrelationResult | null {
  let aPts = filterPointsFrom(seriesA, fromPeriod).filter((p) => !p.isForecast);
  let bPts = filterPointsFrom(seriesB, fromPeriod).filter((p) => !p.isForecast);
  let alignment: CorrelationResult['alignment'] = 'exact';

  const freqA = detectFreq(aPts);
  const freqB = detectFreq(bPts);
  if (freqA === 'Q' && freqB === 'M') {
    bPts = aggregateMonthlyToQuarterly(bPts);
    alignment = 'monthly_to_quarterly';
  } else if (freqA === 'M' && freqB === 'Q') {
    aPts = aggregateMonthlyToQuarterly(aPts);
    alignment = 'monthly_to_quarterly';
  }

  const mapB = new Map<string, number>();
  for (const pt of bPts) {
    mapB.set(pt.period, pt.value);
  }

  const pairs: Array<[number, number]> = [];
  for (const pt of aPts) {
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

  return { overlapCount: n, pearsonR: r, strength, alignment };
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

    const samePeriod = highest.stats.latest.period === lowest.stats.latest.period;
    const hiPeriod = formatPeriodLabel(highest.stats.latest.period, locale);
    const loPeriod = formatPeriodLabel(lowest.stats.latest.period, locale);
    const spreadText = formatSignedDelta(spread, indicator.unit, locale).replace(/^\+/, '');

    insights.push({
      kind: 'spread',
      text: samePeriod
        ? locale === 'de'
          ? `Aktueller Stand (${hiPeriod}): ${getGeoLabel(highest.geo, locale)} liegt mit ${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)} am höchsten, ${getGeoLabel(lowest.geo, locale)} mit ${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)} am niedrigsten (Spanne: ${spreadText}).`
          : `Latest reading (${hiPeriod}): ${getGeoLabel(highest.geo, locale)} is highest at ${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)} and ${getGeoLabel(lowest.geo, locale)} is lowest at ${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)} (spread: ${spreadText}).`
        : locale === 'de'
          ? `Aktueller Stand: ${getGeoLabel(highest.geo, locale)} liegt am höchsten (${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)}, ${hiPeriod}), ${getGeoLabel(lowest.geo, locale)} am niedrigsten (${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)}, ${loPeriod}; Spanne: ${spreadText}).`
          : `Latest readings: ${getGeoLabel(highest.geo, locale)} is highest (${formatUnitValue(highest.stats.latest.value, indicator.unit, locale)}, ${hiPeriod}) and ${getGeoLabel(lowest.geo, locale)} is lowest (${formatUnitValue(lowest.stats.latest.value, indicator.unit, locale)}, ${loPeriod}; spread: ${spreadText}).`,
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

  // 3. Special Real Interest Rate insight when comparing HICP Inflation (or Core HICP) + ECB Policy Rate
  if (
    (indicator.id === 'hicp_inflation' || indicator.id === 'hicp_core') &&
    overlayIndicator &&
    (overlayIndicator.id === 'ecb_dfr' || overlayIndicator.id === 'ecb_mrr') &&
    overlayDataset
  ) {
    const ratePoints =
      overlayDataset.series[EURO_AREA_CODE] ??
      overlayDataset.series.EA20 ??
      Object.values(overlayDataset.series)[0];
    const refGeo =
      statsByGeo.find((s) => s.geo === EURO_AREA_CODE || s.geo === 'EA20') ??
      statsByGeo[0];
    if (ratePoints && refGeo) {
      const realSeries = computeRealInterestRateSeries(
        ratePoints,
        dataset.series[refGeo.geo] ?? [],
        fromPeriod
      );
      const latestReal = realSeries[realSeries.length - 1];
      if (latestReal) {
        const isCore = indicator.id === 'hicp_core';
        const inflLabelDe = isCore ? 'Kerninflation' : 'Inflation';
        const inflLabelEn = isCore ? 'core inflation' : 'inflation';
        const stanceDe =
          latestReal.realRate > 0.2
            ? `leicht restriktiv (Zins liegt über der ${inflLabelDe})`
            : latestReal.realRate < -0.2
              ? `expansiv (${inflLabelDe} liegt über dem Leitzins)`
              : `nahezu neutral (Zins und ${inflLabelDe} auf Augenhöhe)`;
        const stanceEn =
          latestReal.realRate > 0.2
            ? `mildly restrictive (policy rate sits above ${inflLabelEn})`
            : latestReal.realRate < -0.2
              ? `accommodative (${inflLabelEn} exceeds the policy rate)`
              : `roughly neutral (rate and ${inflLabelEn} are balanced)`;
        insights.push({
          kind: 'real_rate',
          text:
            locale === 'de'
              ? `Realzins-Check (${getGeoLabel(refGeo.geo, locale)}, ${formatPeriodLabel(latestReal.period, locale)}): Leitzins ${formatNumber(latestReal.policyRate, locale, 2)}\u00A0% minus ${inflLabelDe} ${formatNumber(latestReal.inflation, locale, 1)}\u00A0% = ${formatSignedDelta(latestReal.realRate, 'pct', locale)} → geldpolitisch ${stanceDe}.`
              : `Real-rate check (${getGeoLabel(refGeo.geo, locale)}, ${formatPeriodLabel(latestReal.period, locale)}): Policy rate ${formatNumber(latestReal.policyRate, locale, 2)}% minus ${inflLabelEn} ${formatNumber(latestReal.inflation, locale, 1)}% = ${formatSignedDelta(latestReal.realRate, 'pct', locale)} → monetary stance is ${stanceEn}.`,
        });
      }
    }
  } else if (overlayIndicator && overlayDataset) {
    const overlayGeoKey = overlayDataset.series[focus.geo]
      ? focus.geo
      : Object.keys(overlayDataset.series)[0];
    const overlayPts = overlayGeoKey ? overlayDataset.series[overlayGeoKey] : undefined;
    if (overlayPts && overlayPts.length > 0) {
      const ovStats = computeSeriesStats(overlayPts, fromPeriod);
      const corr = computePearsonCorrelation(
        dataset.series[focus.geo] ?? [],
        overlayPts,
        fromPeriod
      );
      if (ovStats) {
        let diff: number | null = null;
        if (indicator.unit === overlayIndicator.unit) {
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
              break;
            }
          }
          if (diff === null) {
            diff = focus.stats.latest.value - ovStats.latest.value;
          }
        }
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
