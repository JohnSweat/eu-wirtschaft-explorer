import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import {
  EU27_COUNTRY_CODES,
  EU27_MAP_INDICATOR_IDS,
  EURO_AREA_CODE,
  NUTS2_MAP_INDICATOR_IDS,
  escapeHtml,
  formatPeriodLabel,
  formatUnitValue,
  getGeoLabel,
  getIndicator,
  t,
  type IndicatorDataset,
  type Locale,
  type RegionalDataset,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { echarts, type ECharts, type EChartsCoreOption } from '../lib/echarts';
import { useGeoJson, useRegionalDataset } from '../hooks/useDataStore';
import { ExplainerPanel } from './ExplainerPanel';
import { DataState } from './DataState';

interface EuropeMapViewProps {
  state: WorkbenchState;
  datasets: Record<string, IndicatorDataset>;
  errors?: Record<string, string>;
  lang: Locale;
  onChange: (patch: Partial<WorkbenchState>) => void;
  onOpenGlossaryTerm: (termId: string) => void;
  onRetry?: (id?: string) => void;
}

const EU27_MAP_INDICATORS: readonly string[] = EU27_MAP_INDICATOR_IDS;
const NUTS2_MAP_INDICATORS: readonly string[] = NUTS2_MAP_INDICATOR_IDS;

const COUNTRY_FILTER_META = [
  { code: 'ALL', label: { de: 'Alle EU-27 Regionen', en: 'All EU-27 Regions' } },
  { code: 'DE', label: { de: 'DE · Deutschland', en: 'DE · Germany' } },
  { code: 'AT', label: { de: 'AT · Österreich', en: 'AT · Austria' } },
  { code: 'FR', label: { de: 'FR · Frankreich', en: 'FR · France' } },
  { code: 'IT', label: { de: 'IT · Italien', en: 'IT · Italy' } },
  { code: 'ES', label: { de: 'ES · Spanien', en: 'ES · Spain' } },
  { code: 'PL', label: { de: 'PL · Polen', en: 'PL · Poland' } },
];

const VALID_COUNTRY_FILTERS = new Set(COUNTRY_FILTER_META.map((c) => c.code));
const registeredMaps = new Set<string>();

interface MapRow {
  code: string;
  countryCode: string;
  label: string;
  period: string;
  value: number;
  status?: string;
}

function quantile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = (sortedAsc.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

export function EuropeMapView({
  state,
  datasets,
  errors = {},
  lang,
  onChange,
  onOpenGlossaryTerm,
  onRetry,
}: EuropeMapViewProps) {
  const isNuts2 = state.mapMode === 'nuts2';
  const activeIndicatorId = isNuts2
    ? NUTS2_MAP_INDICATORS.includes(state.mapIndicator)
      ? state.mapIndicator
      : 'nuts2_gdp_per_capita'
    : EU27_MAP_INDICATORS.includes(state.mapIndicator)
      ? state.mapIndicator
      : 'hicp_inflation';

  const indicator = getIndicator(activeIndicatorId)!;
  const countryFilter =
    isNuts2 && VALID_COUNTRY_FILTERS.has(state.mapCountry) ? state.mapCountry : 'ALL';
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  const mapKey = isNuts2 ? 'eu-nuts2' : 'eu-nuts0';
  const {
    geoJson,
    loadedKey,
    loading: geoLoading,
    error: geoError,
    retry: retryGeo,
  } = useGeoJson(mapKey);
  const {
    dataset: regionalDs,
    loading: regionalLoading,
    error: regionalError,
    retry: retryRegional,
  } = useRegionalDataset(isNuts2 ? activeIndicatorId : null);
  const countryDs = !isNuts2 ? datasets[activeIndicatorId] ?? null : null;
  const dataError = isNuts2 ? regionalError : errors[activeIndicatorId] ?? null;

  const chartRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<ECharts | null>(null);

  // Extract exact polygon codes from GISCO GeoJSON so overseas regions outside the continental viewport
  // are never silently counted as mapped polygons or distorting visualMap bounds (DATA-05, WEB-03)
  const mappedCodeSet = useMemo(() => {
    if (loadedKey !== mapKey || !geoJson) return null;
    const fc = geoJson as {
      features?: Array<{ properties?: { name?: string } }>;
    };
    const set = new Set<string>();
    for (const f of fc.features ?? []) {
      const code = f.properties?.name;
      if (code) set.add(code);
    }
    return set;
  }, [geoJson, loadedKey, mapKey]);

  const allUnfilteredRegionalMappedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!isNuts2 || !regionalDs) return counts;
    for (const r of regionalDs.regions) {
      if (mappedCodeSet && !mappedCodeSet.has(r.nutsId)) continue;
      counts.set(r.countryCode, (counts.get(r.countryCode) ?? 0) + 1);
    }
    return counts;
  }, [isNuts2, regionalDs, mappedCodeSet]);

  const { mappedRows, overseasRows } = useMemo(() => {
    if (isNuts2) {
      if (!regionalDs) return { mappedRows: [] as MapRow[], overseasRows: [] as MapRow[] };
      const filtered = regionalDs.regions
        .filter((r) => countryFilter === 'ALL' || r.countryCode === countryFilter)
        .map<MapRow>((r) => ({
          code: r.nutsId,
          countryCode: r.countryCode,
          label: r.name,
          period: r.period,
          value: r.value,
        }))
        .sort((a, b) => b.value - a.value);

      if (!mappedCodeSet) {
        return { mappedRows: filtered, overseasRows: [] as MapRow[] };
      }
      const mapped: MapRow[] = [];
      const overseas: MapRow[] = [];
      for (const row of filtered) {
        if (mappedCodeSet.has(row.code)) mapped.push(row);
        else overseas.push(row);
      }
      return { mappedRows: mapped, overseasRows: overseas };
    }

    if (!countryDs) return { mappedRows: [] as MapRow[], overseasRows: [] as MapRow[] };
    const list: MapRow[] = [];
    for (const code of EU27_COUNTRY_CODES) {
      const pts = countryDs.series[code];
      if (!pts || pts.length === 0) continue;
      const actuals = pts.filter((p) => !p.isForecast);
      const latest = actuals.length > 0 ? actuals[actuals.length - 1] : pts[pts.length - 1];
      list.push({
        code,
        countryCode: code,
        label: getGeoLabel(code, lang),
        period: latest.period,
        value: latest.value,
        status: latest.status,
      });
    }
    return {
      mappedRows: list.sort((a, b) => b.value - a.value),
      overseasRows: [] as MapRow[],
    };
  }, [isNuts2, regionalDs, countryDs, countryFilter, lang, mappedCodeSet]);

  const distinctPeriods = useMemo(
    () => Array.from(new Set(mappedRows.map((r) => r.period))).sort(),
    [mappedRows]
  );

  const effectiveMapName = useMemo(() => {
    if (!isNuts2 || countryFilter === 'ALL') return mapKey;
    return `${mapKey}-${countryFilter}`;
  }, [isNuts2, mapKey, countryFilter]);

  const isMapReady = loadedKey === mapKey && Boolean(geoJson) && mappedRows.length > 0;
  const activeError = geoError ?? dataError;

  useEffect(() => {
    setZoomLevel(1);
  }, [effectiveMapName]);

  useEffect(() => {
    const el = chartRef.current;
    if (!el || loadedKey !== mapKey || !geoJson || mappedRows.length === 0) return;

    if (!registeredMaps.has(effectiveMapName)) {
      if (isNuts2 && countryFilter !== 'ALL') {
        const fc = geoJson as {
          type: 'FeatureCollection';
          features: Array<{ properties: { countryCode?: string } }>;
        };
        const subset = {
          type: 'FeatureCollection',
          features: fc.features.filter((f) => f.properties?.countryCode === countryFilter),
        };
        if (subset.features.length > 0) {
          echarts.registerMap(
            effectiveMapName,
            subset as Parameters<typeof echarts.registerMap>[1]
          );
          registeredMaps.add(effectiveMapName);
        }
      } else {
        echarts.registerMap(
          effectiveMapName,
          geoJson as Parameters<typeof echarts.registerMap>[1]
        );
        registeredMaps.add(effectiveMapName);
      }
    }

    if (instanceRef.current && instanceRef.current.getDom() !== el) {
      instanceRef.current.dispose();
      instanceRef.current = null;
    }

    const chart = instanceRef.current ?? echarts.init(el, undefined, { renderer: 'canvas' });
    instanceRef.current = chart;

    const sortedVals = mappedRows.map((r) => r.value).sort((a, b) => a - b);
    const rawMin = sortedVals[0];
    const rawMax = sortedVals[sortedVals.length - 1];

    // Quantile clamping (P5–P95) on wide regional GDP per capita so Dublin/Luxembourg don't flatten Europe (CALC-10)
    const useQuantileScale =
      activeIndicatorId === 'nuts2_gdp_per_capita' && sortedVals.length >= 20;
    const scaleMin = useQuantileScale ? quantile(sortedVals, 0.05) : rawMin;
    const scaleMax = useQuantileScale ? quantile(sortedVals, 0.95) : rawMax;

    // Diverging target-centered scale for 2.0% ECB HICP target (CALC-07)
    const isTargetCentered = indicator.targetValue !== undefined;
    const visualMapConfig: Record<string, unknown> = isTargetCentered
      ? {
          type: 'piecewise',
          left: 16,
          bottom: 14,
          orient: 'horizontal',
          itemWidth: 12,
          itemHeight: 10,
          textStyle: { color: '#9AA8BC', fontFamily: 'IBM Plex Mono', fontSize: 10.5 },
          pieces: [
            { lt: 1.5, label: '< 1,5 %', color: '#3B82F6' },
            { gte: 1.5, lte: 2.5, label: '1,5–2,5 % (Ziel)', color: '#22C58B' },
            { gt: 2.5, lte: 4.0, label: '2,5–4,0 %', color: '#F0B429' },
            { gt: 4.0, label: '> 4,0 %', color: '#E05252' },
          ].map((piece) => ({
            ...piece,
            label:
              lang === 'en'
                ? piece.label.replace(/,/g, '.').replace(' (Ziel)', ' (Target)')
                : piece.label,
          })),
        }
      : {
          type: 'continuous',
          min: scaleMin,
          max: scaleMax === scaleMin ? scaleMin + 1 : scaleMax,
          left: 16,
          bottom: 16,
          orient: 'horizontal',
          itemWidth: 12,
          itemHeight: 140,
          calculable: false,
          text: [
            `${useQuantileScale ? '≥ ' : ''}${formatUnitValue(scaleMax, indicator.unit, lang)}`,
            `${useQuantileScale ? '≤ ' : ''}${formatUnitValue(scaleMin, indicator.unit, lang)}`,
          ],
          textStyle: { color: '#9AA8BC', fontFamily: 'IBM Plex Mono', fontSize: 11 },
          inRange: {
            color:
              indicator.higherIsBetter === true
                ? ['#1C2736', '#1D4E6E', '#1E8296', '#22C58B']
                : ['#1E3A5F', '#2B7A9B', '#F0B429', '#E05252'],
          },
        };

    const labelByCode = new Map(mappedRows.map((r) => [r.code, r]));

    const option: EChartsCoreOption = {
      backgroundColor: 'transparent',
      aria: { enabled: true },
      tooltip: {
        trigger: 'item',
        backgroundColor: '#0D131C',
        borderColor: 'rgba(148, 163, 184, 0.28)',
        borderWidth: 1,
        textStyle: {
          color: '#EDF2F7',
          fontFamily: 'IBM Plex Mono',
          fontSize: 12,
        },
        formatter: (params: unknown) => {
          const item = params as { name?: string };
          const code = item.name ?? '';
          const meta = labelByCode.get(code);
          if (!meta) {
            return `<div style="color:#9AA8BC">${escapeHtml(code)}: ${lang === 'de' ? 'Keine Daten im aktuellen Stand' : 'No data available'}</div>`;
          }
          const statusTag =
            meta.status === 'e'
              ? ' (Flash)'
              : meta.status === 'p'
                ? lang === 'de'
                  ? ' (vorl.)'
                  : ' (prov.)'
                : '';
          return `
            <div style="font-weight:600;color:#38BDF8;margin-bottom:3px">${escapeHtml(meta.code)} · ${escapeHtml(meta.label)}</div>
            <div>${escapeHtml(t(indicator.shortTitle, lang))}: <strong>${escapeHtml(formatUnitValue(meta.value, indicator.unit, lang))}</strong></div>
            <div style="color:#9AA8BC;font-size:11px;margin-top:2px">${lang === 'de' ? 'Stand' : 'Period'}: ${escapeHtml(formatPeriodLabel(meta.period, lang))}${escapeHtml(statusTag)}</div>
          `;
        },
      },
      visualMap: visualMapConfig,
      series: [
        {
          name: t(indicator.shortTitle, lang),
          type: 'map',
          map: effectiveMapName,
          roam: 'move',
          zoom: zoomLevel,
          scaleLimit: { min: 1, max: 6 },
          selectedMode: false,
          // Distinct slate tone for regions without data (never confused with lowest data value, WEB-03)
          itemStyle: {
            areaColor: '#2B3544',
            borderColor: '#090D12',
            borderWidth: isNuts2 ? 0.6 : 0.9,
          },
          emphasis: {
            label: { show: false },
            itemStyle: {
              areaColor: '#38BDF8',
              borderColor: '#EDF2F7',
              borderWidth: 1.2,
            },
          },
          data: mappedRows.map((r) => ({ name: r.code, value: r.value })),
        },
      ],
    };

    chart.setOption(option, true);
    chart.resize();
    chart.off('click');
    chart.on('click', (params: { name?: string }) => {
      if (params.name) setSelectedCode(params.name);
    });

    const obs = new ResizeObserver(() => chart.resize());
    obs.observe(el);
    return () => obs.disconnect();
  }, [
    geoJson,
    loadedKey,
    mapKey,
    effectiveMapName,
    mappedRows,
    indicator,
    activeIndicatorId,
    isNuts2,
    countryFilter,
    lang,
    zoomLevel,
  ]);

  useEffect(() => {
    return () => {
      instanceRef.current?.dispose();
      instanceRef.current = null;
    };
  }, []);

  const selectedRow =
    mappedRows.find((r) => r.code === selectedCode) ??
    overseasRows.find((r) => r.code === selectedCode) ??
    mappedRows[0] ??
    null;
  const selectedRegionDetail =
    isNuts2 && selectedRow && regionalDs
      ? (regionalDs as RegionalDataset).regions.find((r) => r.nutsId === selectedRow.code)
      : null;

  const rankingHeader = isNuts2
    ? mappedRows.length <= 25 || countryFilter !== 'ALL'
      ? lang === 'de'
        ? `Rangliste Kontinentaleuropa (${mappedRows.length} Regionen)`
        : `Ranking Continental Europe (${mappedRows.length} Regions)`
      : lang === 'de'
        ? `Rangliste Kontinentaleuropa (Top 25 von ${mappedRows.length})`
        : `Ranking Continental Europe (Top 25 of ${mappedRows.length})`
    : lang === 'de'
      ? `Rangliste (${mappedRows.length} EU-Staaten)`
      : `Ranking (${mappedRows.length} EU States)`;

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <div
              className="segmented"
              role="group"
              aria-label={lang === 'de' ? 'Kartenebene' : 'Map Level'}
            >
              <button
                id="map-mode-eu27"
                type="button"
                className={!isNuts2 ? 'active' : ''}
                aria-pressed={!isNuts2}
                onClick={() => {
                  setSelectedCode(null);
                  onChange({
                    mapMode: 'eu27',
                    mapIndicator: 'hicp_inflation',
                    mapCountry: 'ALL',
                  });
                }}
              >
                {lang === 'de' ? 'EU-27 Staaten (NUTS-0)' : 'EU-27 Countries (NUTS-0)'}
              </button>
              <button
                id="map-mode-nuts2"
                type="button"
                className={isNuts2 ? 'active' : ''}
                aria-pressed={isNuts2}
                onClick={() => {
                  setSelectedCode(null);
                  onChange({
                    mapMode: 'nuts2',
                    mapIndicator: 'nuts2_gdp_per_capita',
                  });
                }}
              >
                {lang === 'de' ? 'Regionen (NUTS-2)' : 'Regions (NUTS-2)'}
              </button>
            </div>

            <select
              id="map-indicator-select"
              aria-label={lang === 'de' ? 'Karten-Indikator' : 'Map indicator'}
              className="terminal-select accent-cyan"
              value={activeIndicatorId}
              onChange={(e) => {
                setSelectedCode(null);
                onChange({ mapIndicator: e.target.value });
              }}
            >
              {(isNuts2 ? NUTS2_MAP_INDICATORS : EU27_MAP_INDICATORS).map((id) => {
                const def = getIndicator(id)!;
                return (
                  <option key={id} value={id}>
                    {t(def.title, lang)}
                  </option>
                );
              })}
            </select>

            {isNuts2 && (
              <select
                id="map-country-filter"
                aria-label={lang === 'de' ? 'Länderfilter für Regionen' : 'Country filter for regions'}
                className="terminal-select"
                value={countryFilter}
                onChange={(e) => {
                  setSelectedCode(null);
                  onChange({ mapCountry: e.target.value });
                }}
              >
                {COUNTRY_FILTER_META.map((cf) => {
                  const count =
                    cf.code === 'ALL'
                      ? null
                      : allUnfilteredRegionalMappedCounts.get(cf.code) ?? null;
                  return (
                    <option key={cf.code} value={cf.code}>
                      {t(cf.label, lang)}
                      {count !== null ? ` (${count})` : ''}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          <span className="badge badge-muted mono">
            GISCO {isNuts2 ? 'NUTS-2 (2024)' : 'NUTS-0 (2024)'} · {mappedRows.length}{' '}
            {isNuts2
              ? lang === 'de'
                ? 'auf Karte'
                : 'mapped'
              : lang === 'de'
                ? 'Staaten'
                : 'Countries'}
          </span>
        </div>
      </section>

      <div className="workbench-grid">
        <div className="stack-16">
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h2 className="panel-title">{t(indicator.title, lang)}</h2>
                <span className="panel-subtitle">
                  {distinctPeriods.length > 1
                    ? lang === 'de'
                      ? `Gemischte Stände (${formatPeriodLabel(distinctPeriods[0], lang)} – ${formatPeriodLabel(distinctPeriods[distinctPeriods.length - 1], lang)}) · Ziehen zum Verschieben`
                      : `Mixed periods (${formatPeriodLabel(distinctPeriods[0], lang)} – ${formatPeriodLabel(distinctPeriods[distinctPeriods.length - 1], lang)}) · Drag to pan`
                    : lang === 'de'
                      ? 'Ziehen zum Verschieben · Klick auf Region für Details'
                      : 'Drag to pan · Click region for details'}
                </span>
              </div>
              {selectedRow && !isNuts2 && (
                <button
                  id="map-drilldown-btn"
                  type="button"
                  className="btn btn-xs"
                  onClick={() => {
                    const isForecast = indicator.isForecastCapable;
                    onChange({
                      tab: isForecast ? 'forecasts' : 'compare',
                      ...(isForecast
                        ? { fcIndicator: activeIndicatorId }
                        : {
                            indicator: activeIndicatorId,
                            overlay: activeIndicatorId === 'hicp_inflation' ? 'ecb_dfr' : null,
                          }),
                      geo: [selectedRow.code, 'DE', EURO_AREA_CODE].filter(
                        (v, i, a) => a.indexOf(v) === i
                      ),
                    });
                  }}
                >
                  {lang === 'de'
                    ? `${selectedRow.code} im Zeitverlauf vergleichen →`
                    : `Compare ${selectedRow.code} over time →`}
                </button>
              )}
            </div>
            <div className="panel-body">
              <div className="chart-stage">
                <div
                  ref={chartRef}
                  className="chart-host-tall"
                  role="img"
                  aria-label={`${t(indicator.title, lang)} (${isNuts2 ? 'NUTS-2' : 'EU-27'})`}
                />
                {isMapReady && !activeError && (
                  <div
                    className="map-zoom-controls"
                    role="group"
                    aria-label={lang === 'de' ? 'Karten-Zoom' : 'Map zoom controls'}
                  >
                    <button
                      type="button"
                      className="btn btn-xs"
                      aria-label={lang === 'de' ? 'Hineinzoomen' : 'Zoom in'}
                      onClick={() => setZoomLevel((z) => Math.min(6, Number((z * 1.35).toFixed(2))))}
                    >
                      <Plus size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      aria-label={lang === 'de' ? 'Herauszoomen' : 'Zoom out'}
                      onClick={() => setZoomLevel((z) => Math.max(1, Number((z / 1.35).toFixed(2))))}
                    >
                      <Minus size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      aria-label={lang === 'de' ? 'Zoom zurücksetzen' : 'Reset zoom'}
                      onClick={() => setZoomLevel(1)}
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                    </button>
                  </div>
                )}
                {(!isMapReady || geoLoading || regionalLoading || activeError) && (
                  <div className="chart-overlay-loading">
                    <DataState
                      lang={lang}
                      loadingMessage={{
                        de: 'Lade GISCO-Kartengeometrien & Daten…',
                        en: 'Loading GISCO map geometries & data…',
                      }}
                      error={activeError}
                      onRetry={() => {
                        if (geoError) retryGeo();
                        if (regionalError) retryRegional();
                        if (!isNuts2 && onRetry) onRetry(activeIndicatorId);
                      }}
                    />
                  </div>
                )}
              </div>
              <div className="map-footnote-bar">
                <span className="nodata-swatch-wrap">
                  <span className="nodata-swatch" aria-hidden="true" />
                  {lang === 'de' ? 'Keine Daten verfügbar' : 'No data available'}
                </span>
                {activeIndicatorId === 'nuts2_gdp_per_capita' && (
                  <span>
                    {lang === 'de'
                      ? 'Farbskala auf 5.–95. Perzentil geklemmt (verhindert Verzerrung durch Extremwerte wie Dublin/Luxemburg).'
                      : 'Color scale clamped to 5th–95th percentile (prevents outliers like Dublin/Luxembourg from compressing Europe).'}
                  </span>
                )}
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h3 className="panel-title">{rankingHeader}</h3>
                {selectedRow && (
                  <span className="badge badge-active">
                    {selectedRow.code} · {selectedRow.label}:{' '}
                    {formatUnitValue(selectedRow.value, indicator.unit, lang)}
                  </span>
                )}
              </div>
            </div>
            <div className="table-scroll">
              <table className="terminal-table">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>Code</th>
                    <th>
                      {isNuts2
                        ? 'Region'
                        : lang === 'de'
                          ? 'Land'
                          : 'Country'}
                    </th>
                    <th className="num">{t(indicator.shortTitle, lang)}</th>
                    <th>{lang === 'de' ? 'Stand' : 'Period'}</th>
                  </tr>
                </thead>
                <tbody>
                  {(isNuts2 && countryFilter === 'ALL' ? mappedRows.slice(0, 25) : mappedRows).map(
                    (r, idx) => (
                      <tr
                        key={r.code}
                        className="clickable"
                        tabIndex={0}
                        aria-selected={selectedRow?.code === r.code}
                        onClick={() => setSelectedCode(r.code)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedCode(r.code);
                          }
                        }}
                        style={
                          selectedRow?.code === r.code
                            ? { background: 'var(--accent-cyan-soft)' }
                            : undefined
                        }
                      >
                        <td className="num muted-cell">{idx + 1}</td>
                        <td className="mono">{r.code}</td>
                        <td>{r.label}</td>
                        <td className="num">
                          <strong>{formatUnitValue(r.value, indicator.unit, lang)}</strong>
                        </td>
                        <td className="mono muted-cell">
                          {formatPeriodLabel(r.period, lang)}
                          {r.status === 'e' && (
                            <span className="badge badge-muted status-mini">Flash</span>
                          )}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {isNuts2 && overseasRows.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title-group">
                  <h3 className="panel-title">
                    {lang === 'de'
                      ? `Übersee- & Randregionen außerhalb der Europakarte (${overseasRows.length})`
                      : `Outermost & Overseas EU Regions Outside Map Viewport (${overseasRows.length})`}
                  </h3>
                  <span className="panel-subtitle">
                    {lang === 'de'
                      ? 'Kanaren, Azoren, Madeira & französische Überseegebiete (DOM)'
                      : 'Canary Islands, Azores, Madeira & French Overseas Departments'}
                  </span>
                </div>
              </div>
              <div className="table-scroll">
                <table className="terminal-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Region</th>
                      <th className="num">{t(indicator.shortTitle, lang)}</th>
                      <th>{lang === 'de' ? 'Stand' : 'Period'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overseasRows.map((r) => (
                      <tr
                        key={r.code}
                        className="clickable"
                        tabIndex={0}
                        onClick={() => setSelectedCode(r.code)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedCode(r.code);
                          }
                        }}
                      >
                        <td className="mono">{r.code}</td>
                        <td>{r.label}</td>
                        <td className="num">
                          <strong>{formatUnitValue(r.value, indicator.unit, lang)}</strong>
                        </td>
                        <td className="mono muted-cell">{formatPeriodLabel(r.period, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <div className="stack-16">
          {selectedRegionDetail && selectedRegionDetail.history.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <h3 className="panel-title">
                  {selectedRegionDetail.nutsId} · {selectedRegionDetail.name}
                </h3>
                <span className="badge badge-muted">{selectedRegionDetail.countryCode}</span>
              </div>
              <div className="table-scroll">
                <table className="terminal-table">
                  <thead>
                    <tr>
                      <th>{lang === 'de' ? 'Jahr' : 'Year'}</th>
                      <th className="num">{t(indicator.shortTitle, lang)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...selectedRegionDetail.history].reverse().map((pt) => (
                      <tr key={pt.period}>
                        <td className="mono">{pt.period}</td>
                        <td className="num">
                          {formatUnitValue(pt.value, indicator.unit, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <ExplainerPanel
            indicator={indicator}
            dataset={countryDs}
            geos={mappedRows.map((r) => r.code)}
            fromPeriod="2021"
            lang={lang}
            onOpenGlossaryTerm={onOpenGlossaryTerm}
          />
        </div>
      </div>
    </>
  );
}
