import { useEffect, useMemo, useRef } from 'react';
import {
  alignPeriodKey,
  comparePeriods,
  escapeHtml,
  filterPointsFrom,
  formatNumber,
  formatPeriodLabel,
  formatUnitValue,
  getGeoLabel,
  resolveOverlayGeo,
  t,
  type IndicatorDataset,
  type IndicatorDefinition,
  type Locale,
} from '@eu-wirtschaft/core';
import {
  echarts,
  type ECharts,
  type EChartsCoreOption,
  type LineSeriesOption,
  type YAXisComponentOption,
} from '../lib/echarts';
import { OVERLAY_COLOR, SERIES_COLORS } from '../constants/colors';

interface ExtraSeriesItem {
  name: string;
  points: Array<{ period: string; value: number }>;
  color: string;
  step?: boolean;
  dashed?: boolean;
}

interface MacroChartProps {
  indicator: IndicatorDefinition;
  dataset: IndicatorDataset;
  geos: string[];
  fromPeriod: string;
  lang: Locale;
  overlayIndicator?: IndicatorDefinition | null;
  overlayDataset?: IndicatorDataset | null;
  extraSeries?: ExtraSeriesItem[];
  primarySeriesLabel?: string;
  heightClass?: 'chart-host' | 'chart-host-tall' | 'chart-host-compact';
}

export function MacroChart({
  indicator,
  dataset,
  geos,
  fromPeriod,
  lang,
  overlayIndicator,
  overlayDataset,
  extraSeries,
  primarySeriesLabel,
  heightClass = 'chart-host',
}: MacroChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<ECharts | null>(null);

  // Stabilize array prop references across renders so chart doesn't needlessly reset (WEB-04)
  const geosKey = geos.join(',');
  const stableGeos = useMemo(() => (geosKey ? geosKey.split(',') : []), [geosKey]);
  const extraKey = extraSeries
    ? extraSeries
        .map(
          (s) =>
            `${s.name}:${s.color}:${s.points.length}:${s.points[s.points.length - 1]?.period ?? ''}`
        )
        .join('|')
    : '';
  const stableExtraSeries = useMemo(() => extraSeries, [extraKey]);

  const ariaLabel = `${t(indicator.title, lang)}${overlayIndicator ? ` + ${t(overlayIndicator.shortTitle, lang)}` : ''} (${stableGeos.join(', ')}, ${fromPeriod})`;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (instanceRef.current && instanceRef.current.getDom() !== el) {
      instanceRef.current.dispose();
      instanceRef.current = null;
    }

    const chart = instanceRef.current ?? echarts.init(el, undefined, { renderer: 'canvas' });
    instanceRef.current = chart;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const timelineHasMonths =
      dataset.frequency === 'M' ||
      overlayDataset?.frequency === 'M' ||
      Boolean(
        stableExtraSeries?.some((s) => s.points.some((p) => /^\d{4}-\d{2}$/.test(p.period)))
      );

    const periodSet = new Set<string>();
    const activeGeos =
      stableGeos.filter((g) => (dataset.series[g]?.length ?? 0) > 0).length > 0
        ? stableGeos.filter((g) => (dataset.series[g]?.length ?? 0) > 0)
        : Object.keys(dataset.series).slice(0, 4);

    for (const g of activeGeos) {
      for (const pt of filterPointsFrom(dataset.series[g] ?? [], fromPeriod)) {
        periodSet.add(alignPeriodKey(pt.period, timelineHasMonths));
      }
    }

    // Strict overlay geo resolution (never picks arbitrary country, CALC-02 / CORE-02)
    let overlayPts: Array<{ period: string; value: number }> = [];
    let overlayLabel = '';
    if (overlayIndicator && overlayDataset) {
      const focusGeo = activeGeos[0] ?? 'EA21';
      let preferredGeo = resolveOverlayGeo(focusGeo, overlayDataset, overlayIndicator.id);
      if (
        !preferredGeo &&
        (overlayIndicator.id === 'ecb_dfr' ||
          overlayIndicator.id === 'ecb_mrr' ||
          overlayIndicator.id === 'eur_usd') &&
        overlayDataset.series.EA21?.length
      ) {
        preferredGeo = 'EA21';
      }
      if (preferredGeo) {
        overlayPts = filterPointsFrom(overlayDataset.series[preferredGeo] ?? [], fromPeriod);
        overlayLabel = `${t(overlayIndicator.shortTitle, lang)} (${preferredGeo})`;
        for (const pt of overlayPts) {
          periodSet.add(alignPeriodKey(pt.period, timelineHasMonths));
        }
      }
    }

    if (stableExtraSeries) {
      for (const extra of stableExtraSeries) {
        for (const pt of filterPointsFrom(extra.points, fromPeriod)) {
          periodSet.add(alignPeriodKey(pt.period, timelineHasMonths));
        }
      }
    }

    const periods = Array.from(periodSet).sort(comparePeriods);
    const useSecondaryAxis =
      Boolean(overlayIndicator && overlayPts.length > 0) &&
      overlayIndicator!.unit !== indicator.unit;

    const series: LineSeriesOption[] = [];
    const legendNames: string[] = [];

    const markLineData = indicator.referenceLines.map((rl) => ({
      yAxis: rl.value,
      name: t(rl.label, lang),
      lineStyle: {
        color:
          rl.tone === 'target'
            ? '#22C58B'
            : rl.tone === 'warning'
              ? '#F26D6D'
              : '#64748B',
        type: 'dashed' as const,
        width: 1.2,
      },
      label: {
        formatter: t(rl.label, lang),
        color:
          rl.tone === 'target'
            ? '#22C58B'
            : rl.tone === 'warning'
              ? '#F26D6D'
              : '#94A3B8',
        backgroundColor: 'rgba(9, 13, 18, 0.86)',
        padding: [2, 6],
        borderRadius: 3,
        fontFamily: 'IBM Plex Mono',
        fontSize: 10.5,
        position: 'insideStartTop' as const,
      },
    }));

    const forecastStart = dataset.forecastStartPeriod;
    const lastPeriod = periods[periods.length - 1];
    const forecastMarkArea =
      indicator.isForecastCapable &&
      forecastStart &&
      lastPeriod &&
      comparePeriods(forecastStart, lastPeriod) <= 0
        ? {
            silent: true,
            itemStyle: { color: 'rgba(56, 189, 248, 0.065)' },
            label: {
              show: true,
              position: 'insideTop' as const,
              color: '#38BDF8',
              fontFamily: 'IBM Plex Mono',
              fontSize: 10.5,
              formatter: lang === 'de' ? 'EU-Prognose (AMECO)' : 'EU Forecast (AMECO)',
            },
            data: [
              [{ xAxis: forecastStart }, { xAxis: lastPeriod }] as [
                { xAxis: string },
                { xAxis: string },
              ],
            ],
          }
        : undefined;

    // Dedicated silent helper series so reference lines & forecast band stay visible even if user hides series 0 (WEB-12)
    if (markLineData.length > 0 || forecastMarkArea) {
      series.push({
        name: '__reference_guides__',
        type: 'line',
        silent: true,
        symbol: 'none',
        lineStyle: { opacity: 0 },
        tooltip: { show: false },
        data: [],
        ...(markLineData.length > 0
          ? { markLine: { silent: true, symbol: 'none', data: markLineData } }
          : {}),
        ...(forecastMarkArea ? { markArea: forecastMarkArea } : {}),
      });
    }

    const isPolicyStep = indicator.id === 'ecb_dfr' || indicator.id === 'ecb_mrr';

    activeGeos.forEach((geo, idx) => {
      const color = SERIES_COLORS[idx % SERIES_COLORS.length];
      const rawPts = filterPointsFrom(dataset.series[geo] ?? [], fromPeriod);
      const valMap = new Map<string, { value: number; isForecast?: boolean }>();
      for (const pt of rawPts) {
        valMap.set(alignPeriodKey(pt.period, timelineHasMonths), {
          value: pt.value,
          isForecast: pt.isForecast,
        });
      }

      const geoName =
        primarySeriesLabel && activeGeos.length === 1
          ? primarySeriesLabel
          : `${geo} · ${getGeoLabel(geo, lang)}`;
      legendNames.push(geoName);

      if (indicator.isForecastCapable && forecastStart) {
        const actualData: Array<number | null> = [];
        const forecastData: Array<number | null> = [];
        let lastActualIdx = -1;

        periods.forEach((p, pIdx) => {
          const hit = valMap.get(p);
          if (!hit) {
            actualData.push(null);
            forecastData.push(null);
            return;
          }
          if (hit.isForecast) {
            actualData.push(null);
            forecastData.push(hit.value);
          } else {
            actualData.push(hit.value);
            forecastData.push(null);
            lastActualIdx = pIdx;
          }
        });

        if (lastActualIdx >= 0 && actualData[lastActualIdx] !== null) {
          forecastData[lastActualIdx] = actualData[lastActualIdx];
        }

        // Same `name: geoName` on both actual + forecast ensures clicking the legend toggles both cleanly (WEB-12)
        series.push({
          name: geoName,
          type: 'line',
          data: actualData,
          connectNulls: true,
          showSymbol: periods.length <= 16,
          symbolSize: 5,
          smooth: false,
          lineStyle: { width: 2.2, color },
          itemStyle: { color },
        });

        series.push({
          name: geoName,
          type: 'line',
          data: forecastData,
          connectNulls: true,
          showSymbol: true,
          symbol: 'emptyCircle',
          symbolSize: 5.5,
          smooth: false,
          lineStyle: { width: 2, type: 'dashed', color },
          itemStyle: { color },
        });
      } else {
        const dataArr = periods.map((p) => valMap.get(p)?.value ?? null);
        series.push({
          name: geoName,
          type: 'line',
          step: isPolicyStep ? 'end' : false,
          data: dataArr,
          connectNulls: true,
          showSymbol: periods.length <= 24,
          symbolSize: 4.5,
          smooth: false,
          lineStyle: { width: 2.2, color },
          itemStyle: { color },
        });
      }
    });

    if (overlayIndicator && overlayPts.length > 0) {
      const ovMap = new Map<string, number>();
      for (const pt of overlayPts) {
        ovMap.set(alignPeriodKey(pt.period, timelineHasMonths), pt.value);
      }
      const isOverlayStep =
        overlayIndicator.id === 'ecb_dfr' || overlayIndicator.id === 'ecb_mrr';

      legendNames.push(overlayLabel);
      series.push({
        name: overlayLabel,
        type: 'line',
        yAxisIndex: useSecondaryAxis ? 1 : 0,
        step: isOverlayStep ? 'end' : false,
        data: periods.map((p) => ovMap.get(p) ?? null),
        connectNulls: true,
        showSymbol: false,
        lineStyle: {
          width: 2.4,
          color: OVERLAY_COLOR,
          type: isOverlayStep ? 'dashed' : 'solid',
        },
        itemStyle: { color: OVERLAY_COLOR },
        areaStyle: isOverlayStep ? { color: 'rgba(240, 180, 41, 0.06)' } : undefined,
      });
    }

    if (stableExtraSeries) {
      for (const extra of stableExtraSeries) {
        const exMap = new Map<string, number>();
        for (const pt of filterPointsFrom(extra.points, fromPeriod)) {
          exMap.set(alignPeriodKey(pt.period, timelineHasMonths), pt.value);
        }
        legendNames.push(extra.name);
        series.push({
          name: extra.name,
          type: 'line',
          step: extra.step ? 'end' : false,
          data: periods.map((p) => exMap.get(p) ?? null),
          connectNulls: true,
          showSymbol: false,
          lineStyle: {
            width: 2.2,
            color: extra.color,
            type: extra.dashed ? 'dashed' : 'solid',
          },
          itemStyle: { color: extra.color },
        });
      }
    }

    const primaryScale = indicator.unit === 'index' || indicator.unit === 'usd_per_eur';
    const axisDecimals = (unit: IndicatorDefinition['unit']) =>
      unit === 'usd_per_eur' ? 2 : unit === 'eur_hab' ? 0 : 1;

    const yAxes: YAXisComponentOption[] = [
      {
        type: 'value',
        scale: primaryScale,
        name: t(indicator.unitLabel, lang),
        nameLocation: 'end',
        nameGap: 14,
        nameTextStyle: {
          color: '#8293AA',
          fontFamily: 'IBM Plex Mono',
          fontSize: 10.5,
          align: 'left',
          padding: [0, 0, 0, -40],
        },
        axisLabel: {
          color: '#8C9BB0',
          fontFamily: 'IBM Plex Mono',
          fontSize: 11,
          formatter: (val: number) => formatNumber(val, lang, axisDecimals(indicator.unit)),
        },
        splitLine: {
          lineStyle: { color: 'rgba(148, 163, 184, 0.10)', type: 'dashed' },
        },
      },
    ];

    if (useSecondaryAxis && overlayIndicator) {
      const secondaryScale =
        overlayIndicator.unit === 'index' || overlayIndicator.unit === 'usd_per_eur';
      yAxes.push({
        type: 'value',
        scale: secondaryScale,
        name: t(overlayIndicator.unitLabel, lang),
        nameGap: 14,
        nameTextStyle: {
          color: OVERLAY_COLOR,
          fontFamily: 'IBM Plex Mono',
          fontSize: 10.5,
          align: 'right',
        },
        axisLabel: {
          color: OVERLAY_COLOR,
          fontFamily: 'IBM Plex Mono',
          fontSize: 11,
          formatter: (val: number) =>
            formatNumber(val, lang, axisDecimals(overlayIndicator.unit)),
        },
        splitLine: { show: false },
      });
    }

    const option: EChartsCoreOption = {
      backgroundColor: 'transparent',
      aria: { enabled: true },
      animation: !reducedMotion,
      animationDuration: reducedMotion ? 0 : 320,
      grid: {
        top: 44,
        left: 56,
        right: useSecondaryAxis ? 58 : 24,
        bottom: 52,
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0D131C',
        borderColor: 'rgba(148, 163, 184, 0.28)',
        borderWidth: 1,
        textStyle: {
          color: '#EDF2F7',
          fontFamily: 'IBM Plex Mono',
          fontSize: 12,
        },
        formatter: (rawParams: unknown) => {
          const items = Array.isArray(rawParams) ? rawParams : [rawParams];
          if (items.length === 0) return '';
          const p = String((items[0] as { axisValue?: string }).axisValue ?? '');
          const isForecastPeriod =
            Boolean(indicator.isForecastCapable && forecastStart) &&
            comparePeriods(p, forecastStart!) >= 0;
          const seen = new Set<string>();
          const headerSuffix = isForecastPeriod
            ? ` (${lang === 'de' ? 'Prognose' : 'Forecast'})`
            : '';
          const lines: string[] = [
            `<div style="font-weight:600;margin-bottom:5px;color:#38BDF8">${escapeHtml(formatPeriodLabel(p, lang))}${escapeHtml(headerSuffix)}</div>`,
          ];
          for (const item of items as Array<{
            seriesName?: string;
            value?: number | null;
            color?: string;
          }>) {
            if (item.value === null || item.value === undefined) continue;
            const sName = item.seriesName ?? '';
            if (!sName || sName === '__reference_guides__') continue;
            if (seen.has(sName)) continue;
            seen.add(sName);
            const isSec = useSecondaryAxis && sName === overlayLabel;
            const unit = isSec && overlayIndicator ? overlayIndicator.unit : indicator.unit;
            const formatted = formatUnitValue(Number(item.value), unit, lang);
            const safeColor = escapeHtml(String(item.color ?? '#38BDF8'));
            lines.push(
              `<div style="display:flex;justify-content:space-between;gap:16px;line-height:1.6">
                <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${safeColor};margin-right:7px"></span>${escapeHtml(sName)}</span>
                <span style="font-weight:600">${escapeHtml(formatted)}</span>
              </div>`
            );
          }
          return lines.join('');
        },
      },
      legend: {
        bottom: 6,
        left: 'center',
        type: 'scroll',
        textStyle: { color: '#9AA8BC', fontSize: 11.5, fontFamily: 'IBM Plex Sans' },
        pageIconColor: '#38BDF8',
        pageTextStyle: { color: '#9AA8BC' },
        data: legendNames,
      },
      xAxis: {
        type: 'category',
        data: periods,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.2)' } },
        axisTick: { show: false },
        axisLabel: {
          color: '#8C9BB0',
          fontFamily: 'IBM Plex Mono',
          fontSize: 11,
        },
      },
      yAxis: yAxes,
      series,
    };

    chart.setOption(option, { replaceMerge: ['series', 'yAxis'] });

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [
    indicator,
    dataset,
    stableGeos,
    fromPeriod,
    lang,
    overlayIndicator,
    overlayDataset,
    stableExtraSeries,
    primarySeriesLabel,
  ]);

  useEffect(() => {
    return () => {
      instanceRef.current?.dispose();
      instanceRef.current = null;
    };
  }, []);

  return <div ref={containerRef} className={heightClass} role="img" aria-label={ariaLabel} />;
}
