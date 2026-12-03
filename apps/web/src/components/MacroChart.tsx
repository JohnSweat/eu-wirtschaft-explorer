import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import {
  filterPointsFrom,
  formatPeriodLabel,
  formatUnitValue,
  getGeoLabel,
  t,
  type IndicatorDataset,
  type IndicatorDefinition,
  type Locale,
} from '@eu-wirtschaft/core';
import { OVERLAY_COLOR, SERIES_COLORS } from '../constants/colors';

interface MacroChartProps {
  indicator: IndicatorDefinition;
  dataset: IndicatorDataset;
  geos: string[];
  fromPeriod: string;
  lang: Locale;
  overlayIndicator?: IndicatorDefinition | null;
  overlayDataset?: IndicatorDataset | null;
  extraSeries?: Array<{
    name: string;
    points: Array<{ period: string; value: number }>;
    color: string;
    step?: boolean;
    dashed?: boolean;
  }>;
  primarySeriesLabel?: string;
  heightClass?: 'chart-host' | 'chart-host-tall' | 'chart-host-compact';
}

/**
 * Aligns quarterly periods (2024-Q1) to monthly timeline positions (2024-03) when overlaid with monthly data.
 */
function alignPeriodKey(period: string, timelineHasMonths: boolean): string {
  if (!timelineHasMonths) return period;
  const qMatch = /^(\d{4})-Q([1-4])$/.exec(period);
  if (qMatch) {
    const month = String(Number(qMatch[2]) * 3).padStart(2, '0');
    return `${qMatch[1]}-${month}`;
  }
  return period;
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
  const instanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (instanceRef.current && instanceRef.current.getDom() !== el) {
      instanceRef.current.dispose();
      instanceRef.current = null;
    }

    const chart = instanceRef.current ?? echarts.init(el, undefined, { renderer: 'canvas' });
    instanceRef.current = chart;

    const timelineHasMonths =
      dataset.frequency === 'M' ||
      overlayDataset?.frequency === 'M' ||
      Boolean(extraSeries?.some((s) => s.points.some((p) => /^\d{4}-\d{2}$/.test(p.period))));

    // Collect unified sorted timeline periods
    const periodSet = new Set<string>();
    const activeGeos =
      geos.filter((g) => (dataset.series[g]?.length ?? 0) > 0).length > 0
        ? geos.filter((g) => (dataset.series[g]?.length ?? 0) > 0)
        : Object.keys(dataset.series).slice(0, 4);

    for (const g of activeGeos) {
      for (const pt of filterPointsFrom(dataset.series[g] ?? [], fromPeriod)) {
        periodSet.add(alignPeriodKey(pt.period, timelineHasMonths));
      }
    }

    let overlayPts: Array<{ period: string; value: number }> = [];
    let overlayLabel = '';
    if (overlayIndicator && overlayDataset) {
      const preferredGeo =
        activeGeos.length === 1 && overlayDataset.series[activeGeos[0]]
          ? activeGeos[0]
          : overlayDataset.series.EA21
            ? 'EA21'
            : overlayDataset.series.EA20
              ? 'EA20'
              : Object.keys(overlayDataset.series)[0];
      if (preferredGeo) {
        overlayPts = filterPointsFrom(overlayDataset.series[preferredGeo] ?? [], fromPeriod);
        overlayLabel = `${t(overlayIndicator.shortTitle, lang)} (${preferredGeo})`;
        for (const pt of overlayPts) {
          periodSet.add(alignPeriodKey(pt.period, timelineHasMonths));
        }
      }
    }

    if (extraSeries) {
      for (const extra of extraSeries) {
        for (const pt of filterPointsFrom(extra.points, fromPeriod)) {
          periodSet.add(alignPeriodKey(pt.period, timelineHasMonths));
        }
      }
    }

    const periods = Array.from(periodSet).sort((a, b) => a.localeCompare(b));
    const useSecondaryAxis =
      Boolean(overlayIndicator && overlayPts.length > 0) &&
      overlayIndicator!.unit !== indicator.unit;

    const series: echarts.SeriesOption[] = [];

    // Reference lines (ECB 2% target, Maastricht 60% / -3%, Zero line)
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

    // Forecast corridor markArea for AMECO series
    const forecastStart = dataset.forecastStartPeriod;
    const lastPeriod = periods[periods.length - 1];
    const forecastMarkArea =
      indicator.isForecastCapable && forecastStart && lastPeriod && forecastStart <= lastPeriod
        ? {
            silent: true,
            itemStyle: { color: 'rgba(56, 189, 248, 0.065)' },
            label: {
              show: true,
              position: 'insideTop' as const,
              color: '#38BDF8',
              fontFamily: 'IBM Plex Mono',
              fontSize: 10.5,
              formatter:
                lang === 'de' ? 'EU-Prognose (AMECO)' : 'EU Forecast (AMECO)',
            },
            data: [
              [{ xAxis: forecastStart }, { xAxis: lastPeriod }] as [
                { xAxis: string },
                { xAxis: string },
              ],
            ],
          }
        : undefined;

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

      if (indicator.isForecastCapable && forecastStart) {
        // Split solid actuals + dashed forecast cleanly with bridge at last actual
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

        // Connect bridge point so solid line meets dashed forecast seamlessly
        if (lastActualIdx >= 0 && actualData[lastActualIdx] !== null) {
          forecastData[lastActualIdx] = actualData[lastActualIdx];
        }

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
          ...(idx === 0 && markLineData.length > 0
            ? { markLine: { silent: true, symbol: 'none', data: markLineData } }
            : {}),
          ...(idx === 0 && forecastMarkArea ? { markArea: forecastMarkArea } : {}),
        });

        series.push({
          name: `${geoName} (${lang === 'de' ? 'Prognose' : 'Forecast'})`,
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
          ...(idx === 0 && markLineData.length > 0
            ? { markLine: { silent: true, symbol: 'none', data: markLineData } }
            : {}),
        });
      }
    });

    // Optional Overlay series (e.g. ECB Deposit Rate overlaid on HICP Inflation)
    if (overlayIndicator && overlayPts.length > 0) {
      const ovMap = new Map<string, number>();
      for (const pt of overlayPts) {
        ovMap.set(alignPeriodKey(pt.period, timelineHasMonths), pt.value);
      }
      const isOverlayStep =
        overlayIndicator.id === 'ecb_dfr' || overlayIndicator.id === 'ecb_mrr';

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
        areaStyle: isOverlayStep
          ? { color: 'rgba(240, 180, 41, 0.06)' }
          : undefined,
      });
    }

    // Optional extra custom series (e.g. Germany Markets multi-rate transmission)
    if (extraSeries) {
      for (const extra of extraSeries) {
        const exMap = new Map<string, number>();
        for (const pt of filterPointsFrom(extra.points, fromPeriod)) {
          exMap.set(alignPeriodKey(pt.period, timelineHasMonths), pt.value);
        }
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

    const primaryScale =
      indicator.unit === 'index' || indicator.unit === 'usd_per_eur';

    const yAxes: echarts.YAXisComponentOption[] = [
      {
        type: 'value',
        scale: primaryScale,
        name: t(indicator.unitLabel, lang),
        nameLocation: 'end',
        nameGap: 14,
        nameTextStyle: {
          color: '#69798F',
          fontFamily: 'IBM Plex Mono',
          fontSize: 10.5,
          align: 'left',
          padding: [0, 0, 0, -40],
        },
        axisLabel: {
          color: '#8C9BB0',
          fontFamily: 'IBM Plex Mono',
          fontSize: 11,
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
        },
        splitLine: { show: false },
      });
    }

    const option: echarts.EChartsOption = {
      backgroundColor: 'transparent',
      animationDuration: 360,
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
        formatter: (rawParams) => {
          const items = Array.isArray(rawParams) ? rawParams : [rawParams];
          if (items.length === 0) return '';
          const p = String((items[0] as { axisValue?: string }).axisValue ?? '');
          const seen = new Set<string>();
          const lines: string[] = [
            `<div style="font-weight:600;margin-bottom:5px;color:#38BDF8">${formatPeriodLabel(p, lang)}</div>`,
          ];
          for (const item of items as Array<{
            seriesName?: string;
            value?: number | null;
            color?: string;
          }>) {
            if (item.value === null || item.value === undefined) continue;
            const sName = item.seriesName ?? '';
            const dedupeKey = sName.replace(/\s*\((Prognose|Forecast)\)$/, '');
            // Actual series always precedes paired forecast series, so dedupeKey suppresses bridge duplicates cleanly
            if (seen.has(dedupeKey)) continue;
            seen.add(dedupeKey);
            const isSec = useSecondaryAxis && sName === overlayLabel;
            const unit = isSec && overlayIndicator ? overlayIndicator.unit : indicator.unit;
            const formatted = formatUnitValue(Number(item.value), unit, lang);
            lines.push(
              `<div style="display:flex;justify-content:space-between;gap:16px;line-height:1.6">
                <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${item.color};margin-right:7px"></span>${sName}</span>
                <span style="font-weight:600">${formatted}</span>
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
        data: series
          .map((s) => String(s.name ?? ''))
          .filter((name) => !/\((Prognose|Forecast)\)$/.test(name)),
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

    chart.setOption(option, true);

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
    geos,
    fromPeriod,
    lang,
    overlayIndicator,
    overlayDataset,
    extraSeries,
    primarySeriesLabel,
  ]);

  useEffect(() => {
    return () => {
      instanceRef.current?.dispose();
      instanceRef.current = null;
    };
  }, []);

  return <div ref={containerRef} className={heightClass} />;
}
