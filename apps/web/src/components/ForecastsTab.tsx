import { ArrowUpRight } from 'lucide-react';
import {
  EURO_AREA_CODE,
  GEO_ENTITIES,
  GEO_PRESETS,
  computeSeriesStats,
  formatPeriodLabel,
  formatUnitValue,
  getGeoEntity,
  getGeoLabel,
  getIndicator,
  t,
  type DataManifest,
  type IndicatorDataset,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { MacroChart } from './MacroChart';
import { ExplainerPanel } from './ExplainerPanel';
import { SERIES_COLORS } from '../constants/colors';

interface ForecastsTabProps {
  state: WorkbenchState;
  datasets: Record<string, IndicatorDataset>;
  manifest: DataManifest | null;
  lang: Locale;
  onChange: (patch: Partial<WorkbenchState>) => void;
  onOpenGlossaryTerm: (termId: string) => void;
}

const FORECAST_IDS = [
  'ameco_gdp_growth',
  'ameco_unemployment',
  'ameco_debt_gdp',
  'ameco_fiscal_balance',
] as const;

const FORECAST_START_YEARS = ['2015', '2018', '2020', '2021', '2022', '2023'];
const OECD_PREVIEW_GEOS = ['DE', 'FR', 'US', 'GB', 'JP', 'G7'] as const;

export function ForecastsTab({
  state,
  datasets,
  manifest,
  lang,
  onChange,
  onOpenGlossaryTerm,
}: ForecastsTabProps) {
  const activeId = (FORECAST_IDS as readonly string[]).includes(state.indicator)
    ? state.indicator
    : 'ameco_gdp_growth';
  const indicator = getIndicator(activeId)!;
  const dataset = datasets[activeId] ?? null;

  const oecdIndicator = getIndicator('oecd_cli')!;
  const oecdDataset = datasets.oecd_cli ?? null;
  const oecdActiveGeos = oecdDataset
    ? OECD_PREVIEW_GEOS.filter((g) => (oecdDataset.series[g]?.length ?? 0) > 0)
    : [];
  const oecdAvailableInManifest = !manifest || Boolean(manifest.datasets.oecd_cli);

  const fromYear = /^\d{4}$/.test(state.from.slice(0, 4))
    ? Number(state.from.slice(0, 4)) > 2024
      ? '2015'
      : state.from.slice(0, 4)
    : '2015';

  const startYearOptions = FORECAST_START_YEARS.includes(fromYear)
    ? FORECAST_START_YEARS
    : [...FORECAST_START_YEARS, fromYear].sort();

  const availableGeos = dataset ? Object.keys(dataset.series) : [];
  const activeGeos =
    dataset && state.geo.some((g) => dataset.series[g])
      ? state.geo.filter((g) => dataset.series[g])
      : ['DE', 'AT', 'ES', 'FR', 'PL', EURO_AREA_CODE].filter(
          (g) => !dataset || dataset.series[g]
        );

  const addableGeos = GEO_ENTITIES.filter(
    (g) => availableGeos.includes(g.code) && !activeGeos.includes(g.code)
  );

  const euForecastPresets = GEO_PRESETS.filter(
    (p) => !p.geos.some((g) => getGeoEntity(g)?.isInternationalBenchmark)
  );

  const yearsToDisplay = (() => {
    if (!dataset) return [] as string[];
    const set = new Set<string>();
    for (const g of activeGeos) {
      for (const pt of dataset.series[g] ?? []) {
        set.add(pt.period);
      }
    }
    return Array.from(set).sort().slice(-4);
  })();

  const forecastStart = dataset?.forecastStartPeriod ?? '2026';

  return (
    <>
      <section className="query-builder">
        <div className="sentence-row">
          <div className="segmented" role="group" aria-label="Forecast Indicator">
            {FORECAST_IDS.map((id) => {
              const def = getIndicator(id)!;
              return (
                <button
                  key={id}
                  id={`forecast-select-${id}`}
                  type="button"
                  className={activeId === id ? 'active' : ''}
                  onClick={() => onChange({ indicator: id })}
                >
                  {t(def.shortTitle, lang)}
                </button>
              );
            })}
          </div>

          <select
            id="forecast-from-select"
            aria-label={lang === 'de' ? 'Startjahr Prognose-Chart' : 'Forecast chart start year'}
            className="terminal-select mono"
            value={fromYear}
            onChange={(e) => onChange({ from: e.target.value })}
          >
            {startYearOptions.map((yr) => (
              <option key={yr} value={yr}>
                {lang === 'de' ? `Seit ${yr}` : `Since ${yr}`}
              </option>
            ))}
          </select>
        </div>

        <div className="sentence-row">
          <span className="sentence-word">{lang === 'de' ? 'Länder:' : 'Countries:'}</span>
          <div className="geo-chips-wrap">
            {activeGeos.map((code, idx) => (
              <span key={code} className="geo-chip">
                <span
                  className="geo-chip-dot"
                  style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }}
                />
                <span>
                  {code} · {getGeoLabel(code, lang)}
                </span>
                {activeGeos.length > 1 && (
                  <button
                    type="button"
                    aria-label={lang === 'de' ? `${code} entfernen` : `Remove ${code}`}
                    onClick={() =>
                      onChange({ geo: activeGeos.filter((g) => g !== code) })
                    }
                  >
                    ×
                  </button>
                )}
              </span>
            ))}

            {addableGeos.length > 0 && activeGeos.length < 7 && (
              <select
                id="forecast-add-geo"
                aria-label={lang === 'de' ? 'Land zur Prognose hinzufügen' : 'Add country to forecast'}
                className="terminal-select"
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    onChange({ geo: [...activeGeos, e.target.value] });
                  }
                }}
              >
                <option value="">{lang === 'de' ? '+ Land' : '+ Country'}</option>
                {addableGeos.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.code} — {t(g.name, lang)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="presets-bar">
          <div className="preset-group">
            <span className="preset-label">{lang === 'de' ? 'Länder-Sets:' : 'Presets:'}</span>
            {euForecastPresets.map((p) => (
              <button
                key={p.id}
                id={`forecast-preset-${p.id}`}
                type="button"
                className="preset-btn"
                onClick={() => onChange({ geo: p.geos })}
              >
                {t(p.label, lang)}
              </button>
            ))}
          </div>
          <span className="badge badge-active mono">
            {lang === 'de'
              ? `Gestrichelte Linie = EU-Prognose ab ${forecastStart}`
              : `Dashed line = EU forecast from ${forecastStart}`}
          </span>
        </div>
      </section>

      <div className="workbench-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h2 className="panel-title">{t(indicator.title, lang)}</h2>
                <span className="panel-subtitle mono">
                  DG ECFIN / AMECO · {indicator.datasetCode}
                </span>
              </div>
              <span className="badge badge-muted">
                {lang === 'de' ? `Ab ${fromYear}` : `Since ${fromYear}`}
              </span>
            </div>
            <div className="panel-body">
              {dataset ? (
                <MacroChart
                  indicator={indicator}
                  dataset={dataset}
                  geos={activeGeos}
                  fromPeriod={fromYear}
                  lang={lang}
                />
              ) : (
                <div className="loading-bar">
                  {lang === 'de' ? 'Lade AMECO-Prognosen…' : 'Loading AMECO forecasts…'}
                </div>
              )}
            </div>
          </section>

          {dataset && yearsToDisplay.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title-group">
                  <h3 className="panel-title">
                    {lang === 'de'
                      ? 'Jahresübersicht: Ist-Werte & EU-Kommissionsprognose'
                      : 'Annual Matrix: Actuals & EU Commission Projections'}
                  </h3>
                </div>
              </div>
              <div className="table-scroll">
                <table className="terminal-table">
                  <thead>
                    <tr>
                      <th>{lang === 'de' ? 'Land / Region' : 'Country / Area'}</th>
                      {yearsToDisplay.map((yr) => (
                        <th key={yr} className="num">
                          {yr}{' '}
                          {yr >= forecastStart
                            ? lang === 'de'
                              ? '(Prog.)'
                              : '(Fcst)'
                            : ''}
                        </th>
                      ))}
                      {(activeId === 'ameco_debt_gdp' ||
                        activeId === 'ameco_fiscal_balance') && (
                        <th>{lang === 'de' ? 'Maastricht-Check' : 'Maastricht Check'}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {activeGeos.map((geo, idx) => {
                      const pts = dataset.series[geo] ?? [];
                      const byYear = new Map(pts.map((p) => [p.period, p.value]));
                      const endVal = byYear.get(yearsToDisplay[yearsToDisplay.length - 1]);
                      return (
                        <tr key={geo}>
                          <td>
                            <span
                              style={{
                                display: 'inline-block',
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                background: SERIES_COLORS[idx % SERIES_COLORS.length],
                                marginRight: '8px',
                              }}
                            />
                            <strong className="mono">{geo}</strong> · {getGeoLabel(geo, lang)}
                          </td>
                          {yearsToDisplay.map((yr) => {
                            const val = byYear.get(yr);
                            return (
                              <td
                                key={yr}
                                className="num"
                                style={
                                  yr >= forecastStart
                                    ? { color: 'var(--accent-cyan)' }
                                    : undefined
                                }
                              >
                                {val !== undefined
                                  ? formatUnitValue(val, indicator.unit, lang)
                                  : '—'}
                              </td>
                            );
                          })}
                          {activeId === 'ameco_debt_gdp' && (
                            <td>
                              {endVal !== undefined ? (
                                endVal <= 60 ? (
                                  <span className="badge badge-active">≤ 60 %</span>
                                ) : (
                                  <span className="badge badge-coral">
                                    {lang === 'de' ? '> 60 % Grenze' : '> 60% limit'}
                                  </span>
                                )
                              ) : (
                                '—'
                              )}
                            </td>
                          )}
                          {activeId === 'ameco_fiscal_balance' && (
                            <td>
                              {endVal !== undefined ? (
                                endVal >= -3 ? (
                                  <span className="badge badge-active">≥ −3 %</span>
                                ) : (
                                  <span className="badge badge-coral">
                                    {lang === 'de' ? '< −3 % Defizit' : '< −3% deficit'}
                                  </span>
                                )
                              ) : (
                                '—'
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {oecdAvailableInManifest && (
            <section className="panel" aria-label="OECD Composite Leading Indicator">
              <div className="panel-header">
                <div className="panel-title-group">
                  <h3 className="panel-title">
                    {lang === 'de'
                      ? 'OECD-Konjunkturfrühindikator (CLI): EU vs. USA, UK, Japan & G7'
                      : 'OECD Composite Leading Indicator (CLI): EU vs. US, UK, Japan & G7'}
                  </h3>
                  <span className="panel-subtitle mono">
                    OECD SDMX · {oecdIndicator.datasetCode}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    id="forecasts-oecd-glossary-btn"
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => onOpenGlossaryTerm('oecd_cli')}
                  >
                    {lang === 'de' ? 'Was ist CLI?' : 'What is CLI?'}
                  </button>
                  <button
                    id="forecasts-open-oecd-builder-btn"
                    type="button"
                    className="btn btn-xs"
                    onClick={() =>
                      onChange({
                        tab: 'compare',
                        indicator: 'oecd_cli',
                        overlay: null,
                        geo: [...OECD_PREVIEW_GEOS],
                        from: fromYear,
                      })
                    }
                  >
                    <span>
                      {lang === 'de' ? 'Im Baukasten vergleichen' : 'Compare in Builder'}
                    </span>
                    <ArrowUpRight size={12} />
                  </button>
                </div>
              </div>

              <div className="panel-body">
                {oecdDataset && oecdActiveGeos.length > 0 ? (
                  <>
                    <MacroChart
                      indicator={oecdIndicator}
                      dataset={oecdDataset}
                      geos={[...oecdActiveGeos]}
                      fromPeriod={fromYear}
                      lang={lang}
                      heightClass="chart-host-compact"
                    />
                    <div className="metric-strip">
                      {oecdActiveGeos.map((geo) => {
                        const stats = computeSeriesStats(oecdDataset.series[geo] ?? [], fromYear);
                        if (!stats) return null;
                        const aboveTrend = stats.latest.value >= 100;
                        return (
                          <div key={geo} className="metric-cell">
                            <div className="metric-cell-top">
                              <span className="mono" style={{ fontWeight: 600 }}>
                                {geo}
                              </span>
                              <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '10.5px' }}>
                                {formatPeriodLabel(stats.latest.period, lang)}
                              </span>
                            </div>
                            <div
                              className="mono"
                              style={{
                                fontSize: '16px',
                                fontWeight: 600,
                                color: aboveTrend ? 'var(--accent-emerald)' : 'var(--accent-amber)',
                              }}
                            >
                              {formatUnitValue(stats.latest.value, 'index', lang)}
                            </div>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {aboveTrend
                                ? lang === 'de'
                                  ? 'Über Trend (100)'
                                  : 'Above trend (100)'
                                : lang === 'de'
                                  ? 'Unter Trend (100)'
                                  : 'Below trend (100)'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="loading-bar">
                    {lang === 'de'
                      ? 'Lade OECD-Frühindikatoren (CLI)…'
                      : 'Loading OECD Leading Indicators (CLI)…'}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        <ExplainerPanel
          indicator={indicator}
          dataset={dataset}
          geos={activeGeos}
          fromPeriod={fromYear}
          lang={lang}
          onOpenGlossaryTerm={onOpenGlossaryTerm}
        />
      </div>
    </>
  );
}
