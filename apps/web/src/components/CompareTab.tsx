import {
  computeRealInterestRateSeries,
  computeSeriesStats,
  formatPeriodLabel,
  formatSignedDelta,
  formatUnitValue,
  getGeoLabel,
  getIndicator,
  t,
  type IndicatorDataset,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { QueryBuilderBar } from './QueryBuilderBar';
import { MacroChart } from './MacroChart';
import { ExplainerPanel } from './ExplainerPanel';
import { SERIES_COLORS } from '../constants/colors';

interface CompareTabProps {
  state: WorkbenchState;
  datasets: Record<string, IndicatorDataset>;
  lang: Locale;
  onChange: (patch: Partial<WorkbenchState>) => void;
  onOpenGlossaryTerm: (termId: string) => void;
}

export function CompareTab({
  state,
  datasets,
  lang,
  onChange,
  onOpenGlossaryTerm,
}: CompareTabProps) {
  const indicator = getIndicator(state.indicator) ?? getIndicator('hicp_inflation')!;
  const dataset = datasets[indicator.id];
  const overlayIndicator = state.overlay ? getIndicator(state.overlay) ?? null : null;
  const overlayDataset = overlayIndicator ? datasets[overlayIndicator.id] ?? null : null;

  const availableGeos = dataset ? Object.keys(dataset.series) : [];
  const activeGeos =
    dataset && state.geo.some((g) => dataset.series[g])
      ? state.geo.filter((g) => dataset.series[g])
      : availableGeos.slice(0, 4);

  const showRealRateCol =
    indicator.id === 'hicp_inflation' &&
    overlayIndicator &&
    (overlayIndicator.id === 'ecb_dfr' || overlayIndicator.id === 'ecb_mrr') &&
    Boolean(overlayDataset?.series.EA20);

  return (
    <>
      <QueryBuilderBar
        state={{ ...state, indicator: indicator.id }}
        availableGeos={availableGeos}
        onChange={onChange}
        lang={lang}
      />

      <div className="workbench-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h2 className="panel-title">{t(indicator.title, lang)}</h2>
                <span className="panel-subtitle mono">
                  {indicator.source.toUpperCase()} · {indicator.datasetCode}
                  {overlayIndicator ? ` + ${t(overlayIndicator.shortTitle, lang)}` : ''}
                </span>
              </div>
              <span className="badge badge-muted">
                {lang === 'de' ? `Ab ${state.from}` : `Since ${state.from}`}
              </span>
            </div>

            <div className="panel-body">
              {dataset ? (
                <MacroChart
                  indicator={indicator}
                  dataset={dataset}
                  geos={activeGeos}
                  fromPeriod={state.from}
                  lang={lang}
                  overlayIndicator={overlayIndicator}
                  overlayDataset={overlayDataset}
                />
              ) : (
                <div className="loading-bar">
                  {lang === 'de' ? 'Lade Zeitreihen…' : 'Loading time series…'}
                </div>
              )}
            </div>
          </section>

          {dataset && activeGeos.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title-group">
                  <h3 className="panel-title">
                    {lang === 'de'
                      ? `Kennzahlen-Vergleich seit ${state.from}`
                      : `Metrics Summary Since ${state.from}`}
                  </h3>
                </div>
              </div>
              <div className="table-scroll">
                <table className="terminal-table">
                  <thead>
                    <tr>
                      <th>{lang === 'de' ? 'Land / Region' : 'Country / Area'}</th>
                      <th className="num">{lang === 'de' ? 'Aktuell' : 'Latest'}</th>
                      <th>{lang === 'de' ? 'Stand' : 'Period'}</th>
                      <th className="num">{lang === 'de' ? 'Hoch' : 'Peak'}</th>
                      <th className="num">{lang === 'de' ? 'Tief' : 'Low'}</th>
                      <th className="num">
                        {lang === 'de' ? `Δ seit ${state.from}` : `Δ since ${state.from}`}
                      </th>
                      {showRealRateCol && (
                        <th className="num">
                          {lang === 'de' ? 'Realzins' : 'Real Rate'}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {activeGeos.map((geo, idx) => {
                      const pts = dataset.series[geo] ?? [];
                      const stats = computeSeriesStats(pts, state.from);
                      if (!stats) return null;

                      let realVal: number | null = null;
                      if (showRealRateCol && overlayDataset?.series.EA20) {
                        const rr = computeRealInterestRateSeries(
                          overlayDataset.series.EA20,
                          pts,
                          state.from
                        );
                        realVal = rr.length > 0 ? rr[rr.length - 1].realRate : null;
                      }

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
                          <td className="num">
                            <strong>{formatUnitValue(stats.latest.value, indicator.unit, lang)}</strong>
                          </td>
                          <td className="mono" style={{ color: 'var(--text-muted)' }}>
                            {formatPeriodLabel(stats.latest.period, lang)}
                          </td>
                          <td className="num">
                            {formatUnitValue(stats.max.value, indicator.unit, lang)}{' '}
                            <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                              ({stats.max.period})
                            </span>
                          </td>
                          <td className="num">
                            {formatUnitValue(stats.min.value, indicator.unit, lang)}
                          </td>
                          <td
                            className="num"
                            style={{
                              color:
                                stats.deltaFromStart > 0
                                  ? 'var(--accent-amber)'
                                  : 'var(--accent-emerald)',
                            }}
                          >
                            {formatSignedDelta(stats.deltaFromStart, indicator.unit, lang)}
                          </td>
                          {showRealRateCol && (
                            <td
                              className="num"
                              style={{
                                color:
                                  realVal !== null && realVal >= 0
                                    ? 'var(--accent-emerald)'
                                    : 'var(--accent-coral)',
                              }}
                            >
                              {realVal !== null
                                ? formatSignedDelta(realVal, 'pct', lang)
                                : '—'}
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
        </div>

        <ExplainerPanel
          indicator={indicator}
          dataset={dataset}
          geos={activeGeos}
          fromPeriod={state.from}
          overlayIndicator={overlayIndicator}
          overlayDataset={overlayDataset}
          lang={lang}
          onOpenGlossaryTerm={onOpenGlossaryTerm}
        />
      </div>
    </>
  );
}
