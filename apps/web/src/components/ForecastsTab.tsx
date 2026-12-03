import { ArrowUpRight } from 'lucide-react';
import {
  EURO_AREA_CODE,
  GEO_PRESETS,
  checkMaastricht,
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
import { GeoChipPicker } from './GeoChipPicker';
import { DataState } from './DataState';
import { SERIES_COLORS } from '../constants/colors';

interface ForecastsTabProps {
  state: WorkbenchState;
  datasets: Record<string, IndicatorDataset>;
  errors: Record<string, string>;
  manifest: DataManifest | null;
  lang: Locale;
  onChange: (patch: Partial<WorkbenchState>) => void;
  onOpenGlossaryTerm: (termId: string) => void;
  onRetry: (id?: string) => void;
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
  errors,
  manifest,
  lang,
  onChange,
  onOpenGlossaryTerm,
  onRetry,
}: ForecastsTabProps) {
  // Isolated forecast indicator (`state.fcIndicator`, WEB-01) so switching tabs never clobbers CompareTab
  const activeId = (FORECAST_IDS as readonly string[]).includes(state.fcIndicator)
    ? state.fcIndicator
    : 'ameco_gdp_growth';
  const indicator = getIndicator(activeId)!;
  const dataset = datasets[activeId] ?? null;
  const debtDs = datasets.ameco_debt_gdp ?? null;
  const fiscalDs = datasets.ameco_fiscal_balance ?? null;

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
  const showMaastrichtCol = activeId === 'ameco_debt_gdp' || activeId === 'ameco_fiscal_balance';

  return (
    <>
      <section className="query-builder">
        <div className="sentence-row">
          <div
            className="segmented"
            role="group"
            aria-label={lang === 'de' ? 'Prognose-Indikator' : 'Forecast Indicator'}
          >
            {FORECAST_IDS.map((id) => {
              const def = getIndicator(id)!;
              return (
                <button
                  key={id}
                  id={`forecast-select-${id}`}
                  type="button"
                  className={activeId === id ? 'active' : ''}
                  aria-pressed={activeId === id}
                  onClick={() => onChange({ fcIndicator: id })}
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
          <GeoChipPicker
            activeGeos={activeGeos}
            availableGeos={availableGeos}
            lang={lang}
            selectId="forecast-add-geo"
            selectAriaLabel={{
              de: 'Land zur Prognose hinzufügen',
              en: 'Add country to forecast',
            }}
            addPlaceholder={{ de: '+ Land', en: '+ Country' }}
            onAdd={(code) => onChange({ geo: [...activeGeos, code].slice(0, 7) })}
            onRemove={(code) => onChange({ geo: activeGeos.filter((g) => g !== code) })}
          />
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
        <div className="stack-16">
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
                <DataState
                  lang={lang}
                  loadingMessage={{
                    de: 'Lade AMECO-Prognosen…',
                    en: 'Loading AMECO forecasts…',
                  }}
                  error={errors[activeId]}
                  onRetry={() => onRetry(activeId)}
                />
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
                          {yr >= forecastStart ? (lang === 'de' ? '(Prog.)' : '(Fcst)') : ''}
                        </th>
                      ))}
                      {showMaastrichtCol && (
                        <th>
                          {lang === 'de'
                            ? 'Maastricht (Ist / Prog.)'
                            : 'Maastricht (Actual / Fcst)'}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {activeGeos.map((geo, idx) => {
                      const pts = dataset.series[geo] ?? [];
                      const byYear = new Map(pts.map((p) => [p.period, p.value]));
                      const maastricht = showMaastrichtCol
                        ? checkMaastricht(debtDs?.series[geo], fiscalDs?.series[geo], geo)
                        : null;

                      return (
                        <tr key={geo}>
                          <td>
                            <span
                              className="series-dot"
                              style={{ background: SERIES_COLORS[idx % SERIES_COLORS.length] }}
                              aria-hidden="true"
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
                          {showMaastrichtCol && maastricht && (
                            <td>
                              {maastricht.isAggregate ? (
                                <span
                                  className="badge badge-muted"
                                  title={
                                    lang === 'de'
                                      ? 'Aggregat: Art.-126-AEUV-Defizitverfahren gelten nur für Einzelstaaten'
                                      : 'Aggregate: Art. 126 TFEU EDP rules legally apply to member states only'
                                  }
                                >
                                  {lang === 'de' ? 'Aggregat (Info)' : 'Aggregate (info)'}
                                </span>
                              ) : activeId === 'ameco_debt_gdp' ? (
                                <div className="maastricht-pair">
                                  <span
                                    className={`badge ${maastricht.actualDebtBreach ? 'badge-coral' : 'badge-active'}`}
                                  >
                                    {maastricht.latestActualDebt?.period ?? 'Ist'}:{' '}
                                    {maastricht.actualDebtBreach ? '> 60 %' : '≤ 60 %'}
                                  </span>
                                  {maastricht.projectedDebt && (
                                    <span
                                      className={`badge ${maastricht.projectedDebtBreach ? 'badge-coral' : 'badge-active'}`}
                                    >
                                      {maastricht.projectedDebt.period}:{' '}
                                      {maastricht.projectedDebtBreach ? '> 60 %' : '≤ 60 %'}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="maastricht-pair">
                                  <span
                                    className={`badge ${maastricht.actualFiscalBreach ? 'badge-coral' : 'badge-active'}`}
                                  >
                                    {maastricht.latestActualFiscal?.period ?? 'Ist'}:{' '}
                                    {maastricht.actualFiscalBreach ? '< −3 %' : '≥ −3 %'}
                                  </span>
                                  {maastricht.projectedFiscal && (
                                    <span
                                      className={`badge ${maastricht.projectedFiscalBreach ? 'badge-coral' : 'badge-active'}`}
                                    >
                                      {maastricht.projectedFiscal.period}:{' '}
                                      {maastricht.projectedFiscalBreach ? '< −3 %' : '≥ −3 %'}
                                    </span>
                                  )}
                                </div>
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
                <div className="action-row-inline">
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
                    <ArrowUpRight size={12} aria-hidden="true" />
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
                              <span className="mono muted-sub">
                                {formatPeriodLabel(stats.latest.period, lang)}
                              </span>
                            </div>
                            <div
                              className="mono"
                              style={{
                                fontSize: '16px',
                                fontWeight: 600,
                                color: aboveTrend
                                  ? 'var(--accent-emerald)'
                                  : 'var(--accent-amber)',
                              }}
                            >
                              {formatUnitValue(stats.latest.value, 'index', lang)}
                            </div>
                            <span className="muted-sub">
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
                  <DataState
                    lang={lang}
                    loadingMessage={{
                      de: 'Lade OECD-Frühindikatoren (CLI)…',
                      en: 'Loading OECD Leading Indicators (CLI)…',
                    }}
                    error={errors.oecd_cli}
                    onRetry={() => onRetry('oecd_cli')}
                  />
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
