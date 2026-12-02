import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import {
  EU27_COUNTRY_CODES,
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
import { useGeoJson, useRegionalDataset } from '../hooks/useDataStore';
import { ExplainerPanel } from './ExplainerPanel';

interface EuropeMapViewProps {
  state: WorkbenchState;
  datasets: Record<string, IndicatorDataset>;
  lang: Locale;
  onChange: (patch: Partial<WorkbenchState>) => void;
  onOpenGlossaryTerm: (termId: string) => void;
}

const EU27_MAP_INDICATORS = [
  'hicp_inflation',
  'gdp_growth_q',
  'unemployment_m',
  'gov_bond_10y',
  'ameco_debt_gdp',
];

const NUTS2_MAP_INDICATORS = ['nuts2_gdp_per_capita', 'nuts2_unemployment'];

const COUNTRY_FILTERS = [
  { code: 'ALL', label: { de: 'Alle EU-27 Regionen', en: 'All EU-27 Regions' } },
  { code: 'DE', label: { de: 'DE · Deutschland (38)', en: 'DE · Germany (38)' } },
  { code: 'AT', label: { de: 'AT · Österreich (9)', en: 'AT · Austria (9)' } },
  { code: 'FR', label: { de: 'FR · Frankreich', en: 'FR · France' } },
  { code: 'IT', label: { de: 'IT · Italien', en: 'IT · Italy' } },
  { code: 'ES', label: { de: 'ES · Spanien', en: 'ES · Spain' } },
  { code: 'PL', label: { de: 'PL · Polen', en: 'PL · Poland' } },
];

const registeredMaps = new Set<string>();

export function EuropeMapView({
  state,
  datasets,
  lang,
  onChange,
  onOpenGlossaryTerm,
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
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);

  const mapKey = isNuts2 ? 'eu-nuts2' : 'eu-nuts0';
  const { geoJson, loading: geoLoading } = useGeoJson(mapKey);
  const { dataset: regionalDs } = useRegionalDataset(isNuts2 ? activeIndicatorId : null);
  const countryDs = !isNuts2 ? datasets[activeIndicatorId] ?? null : null;

  const chartRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  const rows = useMemo(() => {
    if (isNuts2) {
      if (!regionalDs) return [];
      return regionalDs.regions
        .filter((r) => countryFilter === 'ALL' || r.countryCode === countryFilter)
        .map((r) => ({
          code: r.nutsId,
          countryCode: r.countryCode,
          label: r.name,
          period: r.period,
          value: r.value,
        }))
        .sort((a, b) => b.value - a.value);
    }

    if (!countryDs) return [];
    const list: Array<{
      code: string;
      countryCode: string;
      label: string;
      period: string;
      value: number;
    }> = [];
    for (const code of EU27_COUNTRY_CODES) {
      const pts = countryDs.series[code];
      if (!pts || pts.length === 0) continue;
      // Pick last realized (non-forecast) value for map snapshot
      const actuals = pts.filter((p) => !p.isForecast);
      const latest = actuals.length > 0 ? actuals[actuals.length - 1] : pts[pts.length - 1];
      list.push({
        code,
        countryCode: code,
        label: getGeoLabel(code, lang),
        period: latest.period,
        value: latest.value,
      });
    }
    return list.sort((a, b) => b.value - a.value);
  }, [isNuts2, regionalDs, countryDs, countryFilter, lang]);

  // Filter GeoJSON dynamically when zooming into a single country in NUTS-2 mode
  const effectiveMapName = useMemo(() => {
    if (!isNuts2 || countryFilter === 'ALL') return mapKey;
    return `${mapKey}-${countryFilter}`;
  }, [isNuts2, mapKey, countryFilter]);

  useEffect(() => {
    const el = chartRef.current;
    if (!el || !geoJson || rows.length === 0) return;

    if (!registeredMaps.has(effectiveMapName)) {
      if (isNuts2 && countryFilter !== 'ALL') {
        const fc = geoJson as {
          type: 'FeatureCollection';
          features: Array<{ properties: { countryCode?: string } }>;
        };
        const subset = {
          type: 'FeatureCollection',
          features: fc.features.filter(
            (f) => f.properties?.countryCode === countryFilter
          ),
        };
        echarts.registerMap(effectiveMapName, subset as Parameters<typeof echarts.registerMap>[1]);
      } else {
        echarts.registerMap(effectiveMapName, geoJson as Parameters<typeof echarts.registerMap>[1]);
      }
      registeredMaps.add(effectiveMapName);
    }

    const chart = instanceRef.current ?? echarts.init(el, undefined, { renderer: 'canvas' });
    instanceRef.current = chart;

    const values = rows.map((r) => r.value);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);

    const highIsGood = indicator.higherIsBetter === true;
    const colorScale = highIsGood
      ? ['#1C2736', '#1D4E6E', '#1E8296', '#22C58B']
      : ['#1E3A5F', '#2B7A9B', '#F0B429', '#E05252'];

    const labelByCode = new Map(rows.map((r) => [r.code, r]));

    const option: echarts.EChartsOption = {
      backgroundColor: 'transparent',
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
        formatter: (params) => {
          const item = params as { name?: string; value?: number };
          const code = item.name ?? '';
          const meta = labelByCode.get(code);
          if (!meta) {
            return `<div style="color:#8C9BB0">${code}: ${lang === 'de' ? 'Keine Daten' : 'No data'}</div>`;
          }
          return `
            <div style="font-weight:600;color:#38BDF8;margin-bottom:3px">${meta.code} · ${meta.label}</div>
            <div>${t(indicator.shortTitle, lang)}: <strong>${formatUnitValue(meta.value, indicator.unit, lang)}</strong></div>
            <div style="color:#8C9BB0;font-size:11px;margin-top:2px">${lang === 'de' ? 'Stand' : 'Period'}: ${formatPeriodLabel(meta.period, lang)}</div>
          `;
        },
      },
      visualMap: {
        min: minVal,
        max: maxVal === minVal ? minVal + 1 : maxVal,
        left: 16,
        bottom: 16,
        orient: 'horizontal',
        itemWidth: 12,
        itemHeight: 140,
        calculable: false,
        text: [
          formatUnitValue(maxVal, indicator.unit, lang),
          formatUnitValue(minVal, indicator.unit, lang),
        ],
        textStyle: { color: '#9AA8BC', fontFamily: 'IBM Plex Mono', fontSize: 11 },
        inRange: { color: colorScale },
      },
      series: [
        {
          name: t(indicator.shortTitle, lang),
          type: 'map',
          map: effectiveMapName,
          roam: true,
          scaleLimit: { min: 1, max: 6 },
          selectedMode: false,
          itemStyle: {
            areaColor: '#151E2B',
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
          data: rows.map((r) => ({ name: r.code, value: r.value })),
        },
      ],
    };

    chart.setOption(option, true);
    chart.off('click');
    chart.on('click', (params: { name?: string }) => {
      if (params.name) setSelectedCode(params.name);
    });

    const obs = new ResizeObserver(() => chart.resize());
    obs.observe(el);
    return () => obs.disconnect();
  }, [geoJson, effectiveMapName, rows, indicator, isNuts2, countryFilter, lang]);

  useEffect(() => {
    return () => {
      instanceRef.current?.dispose();
      instanceRef.current = null;
    };
  }, []);

  const selectedRow = rows.find((r) => r.code === selectedCode) ?? rows[0] ?? null;
  const selectedRegionDetail =
    isNuts2 && selectedRow && regionalDs
      ? (regionalDs as RegionalDataset).regions.find((r) => r.nutsId === selectedRow.code)
      : null;

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <div className="segmented" role="group" aria-label="Map Level">
              <button
                id="map-mode-eu27"
                type="button"
                className={!isNuts2 ? 'active' : ''}
                onClick={() =>
                  onChange({ mapMode: 'eu27', mapIndicator: 'hicp_inflation' })
                }
              >
                {lang === 'de' ? 'EU-27 Staaten (NUTS-0)' : 'EU-27 Countries (NUTS-0)'}
              </button>
              <button
                id="map-mode-nuts2"
                type="button"
                className={isNuts2 ? 'active' : ''}
                onClick={() =>
                  onChange({ mapMode: 'nuts2', mapIndicator: 'nuts2_gdp_per_capita' })
                }
              >
                {lang === 'de' ? 'Regionen (NUTS-2)' : 'Regions (NUTS-2)'}
              </button>
            </div>

            <select
              id="map-indicator-select"
              className="terminal-select accent-cyan"
              value={activeIndicatorId}
              onChange={(e) => onChange({ mapIndicator: e.target.value })}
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
                className="terminal-select"
                value={countryFilter}
                onChange={(e) => {
                  setCountryFilter(e.target.value);
                  setSelectedCode(null);
                }}
              >
                {COUNTRY_FILTERS.map((cf) => (
                  <option key={cf.code} value={cf.code}>
                    {t(cf.label, lang)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <span className="badge badge-muted mono">
            GISCO {isNuts2 ? 'NUTS-2' : 'NUTS-0'} · {rows.length}{' '}
            {isNuts2
              ? lang === 'de'
                ? 'Regionen'
                : 'Regions'
              : lang === 'de'
                ? 'Staaten'
                : 'Countries'}
          </span>
        </div>
      </section>

      <div className="workbench-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h2 className="panel-title">{t(indicator.title, lang)}</h2>
                <span className="panel-subtitle">
                  {lang === 'de'
                    ? 'Scrollen zum Zoomen · Klick auf Region für Details'
                    : 'Scroll to zoom · Click region for details'}
                </span>
              </div>
              {selectedRow && !isNuts2 && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() =>
                    onChange({
                      tab: 'compare',
                      indicator: activeIndicatorId.startsWith('ameco_')
                        ? 'hicp_inflation'
                        : activeIndicatorId,
                      geo: [selectedRow.code, 'DE', 'EA20'].filter(
                        (v, i, a) => a.indexOf(v) === i
                      ),
                    })
                  }
                >
                  {lang === 'de'
                    ? `${selectedRow.code} im Zeitverlauf vergleichen →`
                    : `Compare ${selectedRow.code} over time →`}
                </button>
              )}
            </div>
            <div className="panel-body">
              {geoLoading || rows.length === 0 ? (
                <div className="loading-bar">
                  {lang === 'de'
                    ? 'Lade GISCO-Kartengeometrien & Daten…'
                    : 'Loading GISCO map geometries & data…'}
                </div>
              ) : (
                <div ref={chartRef} className="chart-host-tall" />
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h3 className="panel-title">
                  {lang === 'de'
                    ? `Rangliste (${isNuts2 ? 'Top 25 Regionen' : 'Alle EU-27 Staaten'})`
                    : `Ranking (${isNuts2 ? 'Top 25 Regions' : 'All EU-27 Countries'})`}
                </h3>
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
                    <th>{isNuts2 ? (lang === 'de' ? 'Region' : 'Region') : lang === 'de' ? 'Land' : 'Country'}</th>
                    <th className="num">{t(indicator.shortTitle, lang)}</th>
                    <th>{lang === 'de' ? 'Stand' : 'Period'}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, isNuts2 ? 25 : 27).map((r, idx) => (
                    <tr
                      key={r.code}
                      className="clickable"
                      onClick={() => setSelectedCode(r.code)}
                      style={
                        selectedRow?.code === r.code
                          ? { background: 'var(--accent-cyan-soft)' }
                          : undefined
                      }
                    >
                      <td className="num" style={{ color: 'var(--text-muted)' }}>
                        {idx + 1}
                      </td>
                      <td className="mono">{r.code}</td>
                      <td>{r.label}</td>
                      <td className="num">
                        <strong>{formatUnitValue(r.value, indicator.unit, lang)}</strong>
                      </td>
                      <td className="mono" style={{ color: 'var(--text-muted)' }}>
                        {formatPeriodLabel(r.period, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
            geos={rows.slice(0, 6).map((r) => r.code)}
            fromPeriod="2021"
            lang={lang}
            onOpenGlossaryTerm={onOpenGlossaryTerm}
          />
        </div>
      </div>
    </>
  );
}
