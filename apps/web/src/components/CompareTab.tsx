import {
  computeRealInterestRateSeries,
  computeSeriesStats,
  evaluateIndicatorDeltaTone,
  formatPeriodLabel,
  formatSignedDelta,
  formatUnitValue,
  getAllTimeSeriesIndicators,
  getGeoLabel,
  getIndicator,
  isEcbRateApplicable,
  isIndicatorAvailable,
  isRealRatePair,
  selectEuroAreaSeries,
  t,
  type DataManifest,
  type IndicatorDataset,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { QueryBuilderBar } from './QueryBuilderBar';
import { MacroChart } from './MacroChart';
import { ExplainerPanel } from './ExplainerPanel';
import { DataState } from './DataState';
import { SERIES_COLORS } from '../constants/colors';

interface CompareTabProps {
  state: WorkbenchState;
  datasets: Record<string, IndicatorDataset>;
  errors: Record<string, string>;
  manifest: DataManifest | null;
  lang: Locale;
  onChange: (patch: Partial<WorkbenchState>) => void;
  onOpenGlossaryTerm: (termId: string) => void;
  onRetry: (id?: string) => void;
}

export function CompareTab({
  state,
  datasets,
  errors,
  manifest,
  lang,
  onChange,
  onOpenGlossaryTerm,
  onRetry,
}: CompareTabProps) {
  const availableIndicators = getAllTimeSeriesIndicators().filter((i) => {
    if (i.isForecastCapable) return false;
    if (!isIndicatorAvailable(i, manifest)) return false;
    if (manifest && !manifest.datasets[i.id]) return false;
    return true;
  });
  const validCompareIds = new Set(availableIndicators.map((i) => i.id));

  const requestedDef = getIndicator(state.indicator);
  const isSecretDatasetUnavailable = Boolean(
    requestedDef && requestedDef.requiresSecret && !isIndicatorAvailable(requestedDef, manifest)
  );
  const isUnavailableSnapshot = Boolean(
    requestedDef &&
      !requestedDef.isForecastCapable &&
      !requestedDef.isRegional &&
      !validCompareIds.has(requestedDef.id) &&
      (isSecretDatasetUnavailable || Boolean(manifest && !manifest.datasets[requestedDef.id]))
  );

  const effectiveIndicatorId = validCompareIds.has(state.indicator)
    ? state.indicator
    : 'hicp_inflation';

  const indicator = getIndicator(effectiveIndicatorId)!;
  const dataset = datasets[indicator.id];
  const overlayIndicator =
    state.overlay && validCompareIds.has(state.overlay) && state.overlay !== indicator.id
      ? getIndicator(state.overlay) ?? null
      : null;
  const overlayDataset = overlayIndicator ? datasets[overlayIndicator.id] ?? null : null;

  const availableGeos = dataset ? Object.keys(dataset.series) : [];
  const activeGeos = dataset
    ? state.geo.filter((g) => dataset.series[g]).length > 0
      ? state.geo.filter((g) => dataset.series[g])
      : indicator.defaultGeo.filter((g) => dataset.series[g]).length > 0
        ? indicator.defaultGeo.filter((g) => dataset.series[g])
        : availableGeos.slice(0, 4)
    : state.geo;

  const rateSeries = selectEuroAreaSeries(overlayDataset);
  const showRealRateCol =
    isRealRatePair(indicator.id, overlayIndicator?.id) && Boolean(rateSeries);

  const getDeltaColor = (latestVal: number, earliestVal: number): string => {
    const tone = evaluateIndicatorDeltaTone(indicator, latestVal, earliestVal);
    if (tone === 'good') return 'var(--accent-emerald)';
    if (tone === 'bad') return 'var(--accent-amber)';
    return 'var(--text-secondary)';
  };

  return (
    <>
      {isUnavailableSnapshot && requestedDef && (
        <div className="panel">
          <div className="panel-body" style={{ color: 'var(--accent-amber)', fontSize: '13px' }}>
            {requestedDef.requiresSecret
              ? lang === 'de'
                ? `Hinweis: „${requestedDef.title.de}“ benötigt das optionale kostenlose GitHub Secret ${requestedDef.requiresSecret} und ist im aktuellen Snapshot nicht aktiviert – es wird stattdessen „${indicator.title.de}“ angezeigt.`
                : `Note: “${requestedDef.title.en}” requires the optional free GitHub Secret ${requestedDef.requiresSecret} and is not active in this snapshot — showing “${indicator.title.en}” instead.`
              : lang === 'de'
                ? `Hinweis: „${requestedDef.title.de}“ ist im aktuellen Snapshot nicht enthalten – es wird stattdessen „${indicator.title.de}“ angezeigt.`
                : `Note: “${requestedDef.title.en}” is not present in this snapshot — showing “${indicator.title.en}” instead.`}
          </div>
        </div>
      )}

      <QueryBuilderBar
        state={{
          ...state,
          indicator: indicator.id,
          overlay: overlayIndicator?.id ?? null,
        }}
        indicators={availableIndicators}
        activeGeos={activeGeos}
        availableGeos={availableGeos}
        onChange={onChange}
        lang={lang}
      />

      <div className="workbench-grid">
        <div className="stack-16">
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
                <DataState
                  lang={lang}
                  loadingMessage={{ de: 'Lade Zeitreihen…', en: 'Loading time series…' }}
                  error={errors[indicator.id]}
                  onRetry={() => onRetry(indicator.id)}
                />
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
                          {lang === 'de' ? 'Ex-post-Realzins' : 'Ex-Post Real Rate'}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {activeGeos.map((geo, idx) => {
                      const pts = dataset.series[geo] ?? [];
                      const stats = computeSeriesStats(pts, state.from);
                      if (!stats) return null;

                      const ecbApplies = isEcbRateApplicable(geo, stats.latest.period);
                      let realVal: number | null = null;
                      if (showRealRateCol && rateSeries && ecbApplies) {
                        const rr = computeRealInterestRateSeries(
                          rateSeries,
                          pts,
                          state.from,
                          geo
                        );
                        realVal = rr.length > 0 ? rr[rr.length - 1].realRate : null;
                      }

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
                          <td className="num">
                            <strong>
                              {formatUnitValue(stats.latest.value, indicator.unit, lang)}
                            </strong>
                          </td>
                          <td className="mono muted-cell">
                            {formatPeriodLabel(stats.latest.period, lang)}
                            {stats.latest.status === 'e' && (
                              <span className="badge badge-muted status-mini">Flash</span>
                            )}
                            {stats.latest.status === 'p' && (
                              <span className="badge badge-muted status-mini">
                                {lang === 'de' ? 'vorl.' : 'prov.'}
                              </span>
                            )}
                          </td>
                          <td className="num">
                            {formatUnitValue(stats.max.value, indicator.unit, lang)}{' '}
                            <span className="muted-sub">
                              ({formatPeriodLabel(stats.max.period, lang)})
                            </span>
                          </td>
                          <td className="num">
                            {formatUnitValue(stats.min.value, indicator.unit, lang)}
                          </td>
                          <td
                            className="num"
                            style={{ color: getDeltaColor(stats.latest.value, stats.earliest.value) }}
                          >
                            {formatSignedDelta(stats.deltaFromStart, indicator.unit, lang)}
                          </td>
                          {showRealRateCol && (
                            <td
                              className="num"
                              title={
                                !ecbApplies
                                  ? lang === 'de'
                                    ? 'Nicht-Euroraum: EZB-Leitzins gilt hier nicht'
                                    : 'Non-Euro Area: ECB policy rate does not apply'
                                  : undefined
                              }
                              style={{
                                color:
                                  realVal === null
                                    ? 'var(--text-muted)'
                                    : realVal >= 0
                                      ? 'var(--accent-emerald)'
                                      : 'var(--accent-coral)',
                              }}
                            >
                              {realVal !== null
                                ? formatSignedDelta(realVal, 'pct', lang, 2)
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
