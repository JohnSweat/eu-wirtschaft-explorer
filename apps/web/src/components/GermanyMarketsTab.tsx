import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  EURO_AREA_CODE,
  computePearsonCorrelation,
  computeSeriesStats,
  formatNumber,
  formatPeriodLabel,
  formatSignedDelta,
  formatUnitValue,
  getGeoLabel,
  getIndicator,
  selectEuroAreaSeries,
  type DataManifest,
  type IndicatorDataset,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { useRegionalDataset } from '../hooks/useDataStore';
import { MacroChart } from './MacroChart';
import { ExplainerPanel } from './ExplainerPanel';
import { DataState } from './DataState';

interface GermanyMarketsTabProps {
  state: WorkbenchState;
  datasets: Record<string, IndicatorDataset>;
  errors: Record<string, string>;
  manifest: DataManifest | null;
  lang: Locale;
  onNavigate: (patch: Partial<WorkbenchState>) => void;
  onOpenGlossaryTerm: (termId: string) => void;
  onRetry: (id?: string) => void;
}

const DE_TIMEFRAMES = ['2015', '2019', '2021', '2023'];
const DRIVER_GEOS = ['DE', 'AT', 'ES', 'FR', 'IT', EURO_AREA_CODE] as const;

export function GermanyMarketsTab({
  state,
  datasets,
  errors,
  manifest,
  lang,
  onNavigate,
  onOpenGlossaryTerm,
  onRetry,
}: GermanyMarketsTabProps) {
  const [secondaryMode, setSecondaryMode] = useState<'bonds' | 'fx'>('bonds');
  const [driversGeo, setDriversGeo] = useState<string>('DE');

  const fromYear = /^\d{4}/.test(state.from) ? state.from.slice(0, 4) : '2019';
  const timeframeOptions = DE_TIMEFRAMES.includes(fromYear)
    ? DE_TIMEFRAMES
    : [...DE_TIMEFRAMES, fromYear].sort();

  const mortgageDef = getIndicator('de_mortgage_10y')!;
  const bondDef = getIndicator('gov_bond_10y')!;
  const fxDef = getIndicator('eur_usd')!;
  const hicpDef = getIndicator('hicp_inflation')!;
  const coreDef = getIndicator('hicp_core')!;

  const mortgageDs = datasets.de_mortgage_10y;
  const bundDs = datasets.de_bund_10y;
  const ecbDs = datasets.ecb_dfr;
  const sovBondDs = datasets.gov_bond_10y;
  const fxDs = datasets.eur_usd;
  const hicpDs = datasets.hicp_inflation;
  const coreDs = datasets.hicp_core;
  const energyDs = datasets.hicp_energy;
  const foodDs = datasets.hicp_food;
  const neigDs = datasets.hicp_neig;
  const servicesDs = datasets.hicp_services;
  const destatisDs = datasets.destatis_cpi;

  const { dataset: deRegionsGdp } = useRegionalDataset('nuts2_gdp_per_capita');

  const mortPts = mortgageDs?.series.DE ?? [];
  const bundPts = bundDs?.series.DE ?? [];
  const ecbPts = selectEuroAreaSeries(ecbDs) ?? [];

  const corrMortBund = computePearsonCorrelation(mortPts, bundPts, fromYear);
  const corrMortEcb = computePearsonCorrelation(mortPts, ecbPts, fromYear);

  const mortStats = computeSeriesStats(mortPts, fromYear);
  const ecbStats = computeSeriesStats(ecbPts, fromYear);

  const alignedSpread = (() => {
    const bundByPeriod = new Map(bundPts.map((p) => [p.period, p.value]));
    for (let i = mortPts.length - 1; i >= 0; i--) {
      const m = mortPts[i];
      const bVal = bundByPeriod.get(m.period);
      if (bVal !== undefined) {
        return { period: m.period, spread: m.value - bVal };
      }
    }
    return null;
  })();

  // Explicitly sort descending by value before slicing top/bottom 6 (WEB-16)
  const germanRegions = [...(deRegionsGdp?.regions ?? [])]
    .filter((r) => r.countryCode === 'DE')
    .sort((a, b) => b.value - a.value);
  const topDeRegions = germanRegions.slice(0, 6);
  const bottomDeRegions = germanRegions.slice(-6).reverse();

  const driversReady = Boolean(hicpDs && coreDs && energyDs && foodDs && neigDs && servicesDs);
  const coreStats = computeSeriesStats(coreDs?.series[driversGeo] ?? [], fromYear);
  const energyStats = computeSeriesStats(energyDs?.series[driversGeo] ?? [], fromYear);
  const foodStats = computeSeriesStats(foodDs?.series[driversGeo] ?? [], fromYear);
  const neigStats = computeSeriesStats(neigDs?.series[driversGeo] ?? [], fromYear);
  const servicesStats = computeSeriesStats(servicesDs?.series[driversGeo] ?? [], fromYear);
  const destatisStats = computeSeriesStats(destatisDs?.series.DE ?? [], fromYear);
  const destatisActive = Boolean(manifest?.datasets.destatis_cpi && destatisStats);

  const driverCompareGeos = Array.from(
    new Set([driversGeo, 'DE', 'AT', 'ES', EURO_AREA_CODE])
  ).slice(0, 5);

  const focusDriversFirst = state.deFocus === 'drivers';
  const ratesError = errors.de_mortgage_10y ?? errors.de_bund_10y ?? errors.ecb_dfr ?? null;
  const driversError =
    errors.hicp_core ??
    errors.hicp_energy ??
    errors.hicp_food ??
    errors.hicp_neig ??
    errors.hicp_services ??
    null;

  const describeCorr = (
    corr: ReturnType<typeof computePearsonCorrelation>,
    fallbackDe: string,
    fallbackEn: string
  ) => {
    if (!corr) return lang === 'de' ? fallbackDe : fallbackEn;
    const chgPart =
      corr.changesPearsonR !== null
        ? lang === 'de'
          ? `Monatsänderungen (Δ m/m): r = ${formatNumber(corr.changesPearsonR, lang, 2)}`
          : `Monthly changes (Δ m/m): r = ${formatNumber(corr.changesPearsonR, lang, 2)}`
        : '';
    return lang === 'de'
      ? `${chgPart ? `${chgPart} · ` : ''}n = ${corr.overlapCount} Monate (Korrelation ≠ Kausalität).`
      : `${chgPart ? `${chgPart} · ` : ''}n = ${corr.overlapCount} months (correlation ≠ causation).`;
  };

  const rateTransmissionPanel = (
    <section key="rates" className="panel">
      <div className="panel-header">
        <div className="panel-title-group">
          <h2 className="panel-title">
            {lang === 'de'
              ? 'Zins-Transmission DE: Bauzinsen (>10J) vs. 10J-Bundesanleihe vs. EZB-Leitzins'
              : 'Germany Rate Transmission: Mortgages (>10Y) vs. 10Y Bund vs. ECB Rate'}
          </h2>
          <span className="panel-subtitle mono">
            Bundesbank (BBIM1 + BBSIS/D Monatsmittel) · {lang === 'de' ? 'EZB' : 'ECB'} (FM/DFR)
          </span>
        </div>
        <select
          id="germany-timeframe-select"
          aria-label={lang === 'de' ? 'Zeitraum Deutschland-Zinsen' : 'Germany rates timeframe'}
          className="terminal-select mono"
          value={fromYear}
          onChange={(e) => onNavigate({ from: e.target.value })}
        >
          {timeframeOptions.map((yr) => (
            <option key={yr} value={yr}>
              {lang === 'de' ? `Seit ${yr}` : `Since ${yr}`}
            </option>
          ))}
        </select>
      </div>

      <div className="panel-body">
        {mortgageDs && bundDs && ecbDs ? (
          <>
            <MacroChart
              indicator={mortgageDef}
              dataset={mortgageDs}
              geos={['DE']}
              fromPeriod={fromYear}
              lang={lang}
              primarySeriesLabel={
                lang === 'de'
                  ? 'Bauzinsen DE >10J (Bundesbank)'
                  : 'DE Mortgages >10Y (Bundesbank)'
              }
              extraSeries={[
                {
                  name:
                    lang === 'de'
                      ? '10J-Bundesanleihe Ø (Bundesbank)'
                      : '10Y German Bund Avg. (Bundesbank)',
                  points: bundPts,
                  color: '#22C58B',
                },
                {
                  name:
                    lang === 'de'
                      ? 'EZB-Leitzins / DFR (EZB)'
                      : 'ECB Deposit Rate (ECB)',
                  points: ecbPts,
                  color: '#F0B429',
                  step: true,
                  dashed: true,
                },
              ]}
            />

            <div className="de-metrics-grid">
              <div className="glossary-card">
                <span className="explainer-heading">
                  {lang === 'de'
                    ? 'Bankmarge über 10J-Bund'
                    : 'Mortgage Spread over 10Y Bund'}
                </span>
                <div className="mono" style={{ fontSize: '18px', fontWeight: 600 }}>
                  {alignedSpread ? formatSignedDelta(alignedSpread.spread, 'pct', lang) : '—'}
                </div>
                <p>
                  {alignedSpread
                    ? lang === 'de'
                      ? `Monatsgleich (${formatPeriodLabel(alignedSpread.period, lang)}) für Bankmarge & Risikokosten.`
                      : `Month-aligned (${formatPeriodLabel(alignedSpread.period, lang)}) bank funding & credit margin.`
                    : lang === 'de'
                      ? 'Typischer Aufschlag für Bankmarge & Risikokosten.'
                      : 'Typical spread covering bank funding & credit margin.'}
                </p>
              </div>

              <div className="glossary-card">
                <span className="explainer-heading">
                  {lang === 'de'
                    ? 'Korrelation Bauzins ↔ 10J-Bund'
                    : 'Correlation Mortgage ↔ 10Y Bund'}
                </span>
                <div
                  className="mono"
                  style={{
                    fontSize: '18px',
                    fontWeight: 600,
                    color: 'var(--accent-emerald)',
                  }}
                >
                  {corrMortBund
                    ? `r = ${formatNumber(corrMortBund.pearsonR, lang, 2)}`
                    : '—'}
                </div>
                <p>
                  {describeCorr(
                    corrMortBund,
                    'Zu wenige überlappende Monate im gewählten Zeitraum.',
                    'Too few overlapping months in selected window.'
                  )}
                </p>
              </div>

              <div className="glossary-card">
                <span className="explainer-heading">
                  {lang === 'de'
                    ? 'Korrelation Bauzins ↔ EZB-Zins'
                    : 'Correlation Mortgage ↔ ECB Rate'}
                </span>
                <div
                  className="mono"
                  style={{
                    fontSize: '18px',
                    fontWeight: 600,
                    color: 'var(--accent-amber)',
                  }}
                >
                  {corrMortEcb
                    ? `r = ${formatNumber(corrMortEcb.pearsonR, lang, 2)}`
                    : '—'}
                </div>
                <p>
                  {describeCorr(
                    corrMortEcb,
                    ecbStats
                      ? `EZB-Zins (${formatUnitValue(ecbStats.latest.value, 'pct', lang)}) wirkt über Zinserwartungen.`
                      : 'Zu wenige Monate.',
                    ecbStats
                      ? `ECB rate (${formatUnitValue(ecbStats.latest.value, 'pct', lang)}) acts mainly via expectations.`
                      : 'Too few months.'
                  )}
                </p>
              </div>
            </div>
          </>
        ) : (
          <DataState
            lang={lang}
            loadingMessage={{
              de: 'Lade Bundesbank- & EZB-Zinsreihen…',
              en: 'Loading Bundesbank & ECB rate series…',
            }}
            error={ratesError}
            onRetry={() => onRetry()}
          />
        )}
      </div>
    </section>
  );

  const inflationDriversPanel = (
    <section
      key="drivers"
      className="panel"
      aria-label={
        lang === 'de'
          ? 'Teuerungsraten nach HVPI-Hauptgruppen'
          : 'Inflation Rates by HICP Main Component'
      }
    >
      <div className="panel-header">
        <div className="panel-title-group">
          <h2 className="panel-title">
            {lang === 'de'
              ? `Teuerungsraten nach HVPI-Hauptgruppen (${driversGeo} · ${getGeoLabel(driversGeo, lang)})`
              : `Inflation Rates by HICP Main Component (${driversGeo} · ${getGeoLabel(driversGeo, lang)})`}
          </h2>
          <span className="panel-subtitle mono">
            Eurostat ECOICOP v2 (prc_hicp_minr · YoY %) ·{' '}
            {lang === 'de'
              ? '4 disjunkte Hauptgruppen + Gesamt & Kernrate'
              : '4 disjoint main groups + Headline & Core'}
          </span>
        </div>
        <div className="action-row-inline">
          <select
            id="drivers-geo-select"
            aria-label={
              lang === 'de' ? 'Land für HVPI-Hauptgruppen' : 'Country for HICP main components'
            }
            className="terminal-select mono"
            value={driversGeo}
            onChange={(e) => setDriversGeo(e.target.value)}
          >
            {DRIVER_GEOS.map((code) => (
              <option key={code} value={code}>
                {code} — {getGeoLabel(code, lang)}
              </option>
            ))}
          </select>
          <button
            id="drivers-open-builder-btn"
            type="button"
            className="btn btn-xs"
            onClick={() =>
              onNavigate({
                tab: 'compare',
                indicator: 'hicp_core',
                overlay: 'ecb_dfr',
                geo: driverCompareGeos,
                from: fromYear,
              })
            }
          >
            <span>{lang === 'de' ? 'Kernrate vergleichen' : 'Compare core rate'}</span>
            <ArrowUpRight size={12} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="panel-body">
        {driversReady && hicpDs && coreDs && energyDs && foodDs && neigDs && servicesDs ? (
          <>
            <MacroChart
              indicator={hicpDef}
              dataset={hicpDs}
              geos={[driversGeo]}
              fromPeriod={fromYear}
              lang={lang}
              heightClass="chart-host-compact"
              primarySeriesLabel={lang === 'de' ? 'Gesamt (HVPI)' : 'Headline (HICP)'}
              extraSeries={[
                {
                  name: lang === 'de' ? 'Kernrate' : 'Core',
                  points: coreDs.series[driversGeo] ?? [],
                  color: '#F0B429',
                },
                {
                  name: lang === 'de' ? 'Energie' : 'Energy',
                  points: energyDs.series[driversGeo] ?? [],
                  color: '#F26D6D',
                  dashed: true,
                },
                {
                  name: lang === 'de' ? 'Lebensmittel' : 'Food',
                  points: foodDs.series[driversGeo] ?? [],
                  color: '#22C58B',
                },
                {
                  name: lang === 'de' ? 'Industriegüter o. E.' : 'Ind. Goods ex. Energy',
                  points: neigDs.series[driversGeo] ?? [],
                  color: '#FB923C',
                },
                {
                  name: lang === 'de' ? 'Dienstleistungen' : 'Services',
                  points: servicesDs.series[driversGeo] ?? [],
                  color: '#60A5FA',
                },
              ]}
            />

            <div className="metric-strip">
              {[
                {
                  id: 'hicp_core',
                  label: lang === 'de' ? 'Kerninflation' : 'Core HICP',
                  stats: coreStats,
                  color: '#F0B429',
                },
                {
                  id: 'hicp_energy',
                  label: lang === 'de' ? 'Energie' : 'Energy',
                  stats: energyStats,
                  color: '#F26D6D',
                },
                {
                  id: 'hicp_food',
                  label: lang === 'de' ? 'Lebensmittel' : 'Food',
                  stats: foodStats,
                  color: '#22C58B',
                },
                {
                  id: 'hicp_neig',
                  label: lang === 'de' ? 'Industriegüter o. E.' : 'Ind. Goods ex. E.',
                  stats: neigStats,
                  color: '#FB923C',
                },
                {
                  id: 'hicp_services',
                  label: lang === 'de' ? 'Dienstleistungen' : 'Services',
                  stats: servicesStats,
                  color: '#60A5FA',
                },
              ].map((item) => (
                <button
                  key={item.id}
                  id={`driver-card-${item.id}`}
                  type="button"
                  className="metric-cell metric-cell-btn"
                  onClick={() =>
                    onNavigate({
                      tab: 'compare',
                      indicator: item.id,
                      overlay: null,
                      geo: driverCompareGeos,
                      from: fromYear,
                    })
                  }
                >
                  <div className="metric-cell-top">
                    <span className="driver-label-wrap">
                      <span
                        className="series-dot-sm"
                        style={{ background: item.color }}
                        aria-hidden="true"
                      />
                      {item.label}
                    </span>
                    <span className="mono muted-sub">
                      {item.stats ? formatPeriodLabel(item.stats.latest.period, lang) : '—'}
                    </span>
                  </div>
                  <div className="mono driver-value">
                    {item.stats ? formatUnitValue(item.stats.latest.value, 'pct', lang) : '—'}
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--accent-cyan)' }}>
                    {lang === 'de' ? 'Im EU-Vergleich öffnen →' : 'Compare across EU →'}
                  </span>
                </button>
              ))}
            </div>

            <div className="destatis-status-bar">
              {destatisActive && destatisStats ? (
                <>
                  <span className="badge badge-active">DESTATIS LIVE</span>
                  <span>
                    {lang === 'de'
                      ? `Amtlicher deutscher VPI (GENESIS 61111-0002): ${formatUnitValue(destatisStats.latest.value, 'pct', lang)} (${formatPeriodLabel(destatisStats.latest.period, lang)}).`
                      : `Official German CPI (GENESIS 61111-0002): ${formatUnitValue(destatisStats.latest.value, 'pct', lang)} (${formatPeriodLabel(destatisStats.latest.period, lang)}).`}
                  </span>
                </>
              ) : (
                <>
                  <span className="badge badge-amber">
                    {lang === 'de' ? 'DESTATIS TOKEN OPT.' : 'DESTATIS OPT. TOKEN'}
                  </span>
                  <span>
                    {lang === 'de'
                      ? 'Hinweis: Gezeigt werden jährliche Veränderungsraten (% YoY) der vier disjunkten HVPI-Hauptgruppen (nicht gewichtete Prozentpunkt-Beiträge). Destatis VPI (61111-0002) aktiviert sich optional per DESTATIS_API_TOKEN.'
                      : 'Note: Values show YoY % rates of the four disjoint HICP main groups (not weighted percentage-point contributions). National German CPI (Destatis 61111-0002) activates optionally via DESTATIS_API_TOKEN.'}
                  </span>
                </>
              )}
            </div>
          </>
        ) : (
          <DataState
            lang={lang}
            loadingMessage={{
              de: 'Lade HVPI-Hauptgruppen (Eurostat ECOICOP v2)…',
              en: 'Loading HICP main components (Eurostat ECOICOP v2)…',
            }}
            error={driversError}
            onRetry={() => onRetry()}
          />
        )}
      </div>
    </section>
  );

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <span className="preset-label">{lang === 'de' ? 'Fokus:' : 'Focus:'}</span>
            <div
              className="segmented"
              role="group"
              aria-label={lang === 'de' ? 'Fokus Deutschland & Märkte' : 'Germany & Markets focus'}
            >
              <button
                id="germany-focus-rates"
                type="button"
                className={!focusDriversFirst ? 'active' : ''}
                aria-pressed={!focusDriversFirst}
                onClick={() => onNavigate({ deFocus: 'rates' })}
              >
                {lang === 'de' ? 'Bauzinsen & Zins-Transmission' : 'Mortgages & Rate Transmission'}
              </button>
              <button
                id="germany-focus-drivers"
                type="button"
                className={focusDriversFirst ? 'active' : ''}
                aria-pressed={focusDriversFirst}
                onClick={() => onNavigate({ deFocus: 'drivers' })}
              >
                {lang === 'de' ? 'HVPI-Hauptgruppen (4 Gruppen)' : 'HICP Main Components (4 Groups)'}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="workbench-grid">
        <div className="stack-16">
          {focusDriversFirst ? (
            <>
              {inflationDriversPanel}
              {rateTransmissionPanel}
            </>
          ) : (
            <>
              {rateTransmissionPanel}
              {inflationDriversPanel}
            </>
          )}

          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h3 className="panel-title">
                  {secondaryMode === 'bonds'
                    ? lang === 'de'
                      ? 'EU 10-Jahres-Staatsanleihen (Renditen)'
                      : 'EU 10-Year Sovereign Bond Yields'
                    : lang === 'de'
                      ? 'Wechselkurs EUR / USD (EZB-Referenzkurs)'
                      : 'EUR / USD Exchange Rate (ECB Reference)'}
                </h3>
              </div>
              <div
                className="segmented"
                role="group"
                aria-label={lang === 'de' ? 'Markt-Indikator' : 'Market indicator'}
              >
                <button
                  id="germany-mode-bonds"
                  type="button"
                  className={secondaryMode === 'bonds' ? 'active' : ''}
                  aria-pressed={secondaryMode === 'bonds'}
                  onClick={() => setSecondaryMode('bonds')}
                >
                  {lang === 'de' ? '10J-Anleihen EU' : 'EU 10Y Bonds'}
                </button>
                <button
                  id="germany-mode-fx"
                  type="button"
                  className={secondaryMode === 'fx' ? 'active' : ''}
                  aria-pressed={secondaryMode === 'fx'}
                  onClick={() => setSecondaryMode('fx')}
                >
                  EUR / USD
                </button>
              </div>
            </div>
            <div className="panel-body">
              {secondaryMode === 'bonds' && sovBondDs ? (
                <MacroChart
                  indicator={bondDef}
                  dataset={sovBondDs}
                  geos={['DE', 'AT', 'FR', 'ES', 'IT', 'PL']}
                  fromPeriod={fromYear}
                  lang={lang}
                  heightClass="chart-host-compact"
                />
              ) : secondaryMode === 'fx' && fxDs ? (
                <MacroChart
                  indicator={fxDef}
                  dataset={fxDs}
                  geos={[EURO_AREA_CODE]}
                  fromPeriod={fromYear}
                  lang={lang}
                  heightClass="chart-host-compact"
                />
              ) : (
                <DataState
                  lang={lang}
                  loadingMessage={{ de: 'Lade Marktdaten…', en: 'Loading market data…' }}
                  error={secondaryMode === 'bonds' ? errors.gov_bond_10y : errors.eur_usd}
                  onRetry={() => onRetry(secondaryMode === 'bonds' ? 'gov_bond_10y' : 'eur_usd')}
                />
              )}
            </div>
          </section>
        </div>

        <div className="stack-16">
          {focusDriversFirst ? (
            <ExplainerPanel
              indicator={coreDef}
              dataset={coreDs}
              geos={[driversGeo]}
              fromPeriod={fromYear}
              overlayIndicator={hicpDef}
              overlayDataset={hicpDs}
              lang={lang}
              onOpenGlossaryTerm={onOpenGlossaryTerm}
            />
          ) : (
            <ExplainerPanel
              indicator={mortgageDef}
              dataset={mortgageDs}
              geos={['DE']}
              fromPeriod={fromYear}
              overlayIndicator={getIndicator('de_bund_10y')}
              overlayDataset={bundDs}
              lang={lang}
              onOpenGlossaryTerm={onOpenGlossaryTerm}
            />
          )}

          {topDeRegions.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title-group">
                  <h3 className="panel-title">
                    {lang === 'de'
                      ? 'Deutschland NUTS-2: BIP pro Kopf'
                      : 'Germany NUTS-2: GDP per Capita'}
                  </h3>
                  <span className="panel-subtitle mono">{deRegionsGdp?.latestPeriod}</span>
                </div>
                <button
                  id="germany-open-nuts2-map-btn"
                  type="button"
                  className="btn btn-xs"
                  onClick={() =>
                    onNavigate({
                      tab: 'map',
                      mapMode: 'nuts2',
                      mapIndicator: 'nuts2_gdp_per_capita',
                      mapCountry: 'DE',
                    })
                  }
                >
                  <span>{lang === 'de' ? 'DE-Karte öffnen' : 'Open DE map'}</span>
                  <ArrowUpRight size={12} aria-hidden="true" />
                </button>
              </div>

              <div className="table-scroll">
                <table className="terminal-table">
                  <thead>
                    <tr>
                      <th>{lang === 'de' ? 'Spitzenregionen DE' : 'Top DE Regions'}</th>
                      <th className="num">{lang === 'de' ? 'EUR / Einw.' : 'EUR / Cap.'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topDeRegions.map((r) => (
                      <tr key={r.nutsId}>
                        <td>
                          <span className="mono muted-prefix">{r.nutsId}</span>
                          {r.name}
                        </td>
                        <td className="num" style={{ color: 'var(--accent-emerald)' }}>
                          {formatUnitValue(r.value, 'eur_hab', lang)}
                        </td>
                      </tr>
                    ))}
                    <tr className="subhead-row">
                      <td className="subhead-cell">
                        {lang === 'de'
                          ? 'Strukturschwächere Regionen DE'
                          : 'Lower-GDP DE Regions'}
                      </td>
                      <td className="num subhead-cell">
                        {lang === 'de' ? 'EUR / Einw.' : 'EUR / Cap.'}
                      </td>
                    </tr>
                    {bottomDeRegions.map((r) => (
                      <tr key={r.nutsId}>
                        <td>
                          <span className="mono muted-prefix">{r.nutsId}</span>
                          {r.name}
                        </td>
                        <td className="num" style={{ color: 'var(--accent-amber)' }}>
                          {formatUnitValue(r.value, 'eur_hab', lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {mortStats && (
                <div className="panel-body muted-footnote">
                  {lang === 'de'
                    ? `Stand Bundesbank-Bauzinsen: ${formatPeriodLabel(mortStats.latest.period, lang)} · Eurostat NUTS-2: ${deRegionsGdp?.latestPeriod}`
                    : `Latest Bundesbank mortgage data: ${formatPeriodLabel(mortStats.latest.period, lang)} · Eurostat NUTS-2: ${deRegionsGdp?.latestPeriod}`}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
