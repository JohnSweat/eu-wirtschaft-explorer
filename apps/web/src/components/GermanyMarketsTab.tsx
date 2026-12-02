import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  computePearsonCorrelation,
  computeSeriesStats,
  formatNumber,
  formatPeriodLabel,
  formatSignedDelta,
  formatUnitValue,
  getIndicator,
  type IndicatorDataset,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { useRegionalDataset } from '../hooks/useDataStore';
import { MacroChart } from './MacroChart';
import { ExplainerPanel } from './ExplainerPanel';

interface GermanyMarketsTabProps {
  datasets: Record<string, IndicatorDataset>;
  lang: Locale;
  onNavigate: (patch: Partial<WorkbenchState>) => void;
  onOpenGlossaryTerm: (termId: string) => void;
}

export function GermanyMarketsTab({
  datasets,
  lang,
  onNavigate,
  onOpenGlossaryTerm,
}: GermanyMarketsTabProps) {
  const [secondaryMode, setSecondaryMode] = useState<'bonds' | 'fx'>('bonds');
  const [fromYear, setFromYear] = useState('2019');

  const mortgageDef = getIndicator('de_mortgage_10y')!;
  const bondDef = getIndicator('gov_bond_10y')!;
  const fxDef = getIndicator('eur_usd')!;

  const mortgageDs = datasets.de_mortgage_10y;
  const bundDs = datasets.de_bund_10y;
  const ecbDs = datasets.ecb_dfr;
  const sovBondDs = datasets.gov_bond_10y;
  const fxDs = datasets.eur_usd;

  const { dataset: deRegionsGdp } = useRegionalDataset('nuts2_gdp_per_capita');

  const mortPts = mortgageDs?.series.DE ?? [];
  const bundPts = bundDs?.series.DE ?? [];
  const ecbPts = ecbDs?.series.EA20 ?? [];

  const corrMortBund = computePearsonCorrelation(mortPts, bundPts, fromYear);
  const corrMortEcb = computePearsonCorrelation(mortPts, ecbPts, fromYear);

  const mortStats = computeSeriesStats(mortPts, fromYear);
  const bundStats = computeSeriesStats(bundPts, fromYear);
  const ecbStats = computeSeriesStats(ecbPts, fromYear);
  const mortgageSpreadOverBund =
    mortStats && bundStats ? mortStats.latest.value - bundStats.latest.value : null;

  const germanRegions = (deRegionsGdp?.regions ?? []).filter(
    (r) => r.countryCode === 'DE'
  );
  const topDeRegions = germanRegions.slice(0, 6);
  const bottomDeRegions = germanRegions.slice(-6).reverse();

  return (
    <>
      <div className="workbench-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h2 className="panel-title">
                  {lang === 'de'
                    ? 'Zins-Transmission DE: Bauzinsen (>10J) vs. 10J-Bundesanleihe vs. EZB-Leitzins'
                    : 'Germany Rate Transmission: Mortgages (>10Y) vs. 10Y Bund vs. ECB Rate'}
                </h2>
                <span className="panel-subtitle mono">
                  Bundesbank (BBIM1 + BBSIS) · ECB (FM/DFR)
                </span>
              </div>
              <select
                className="terminal-select mono"
                value={fromYear}
                onChange={(e) => setFromYear(e.target.value)}
              >
                <option value="2015">{lang === 'de' ? 'Seit 2015' : 'Since 2015'}</option>
                <option value="2019">{lang === 'de' ? 'Seit 2019' : 'Since 2019'}</option>
                <option value="2021">{lang === 'de' ? 'Seit 2021' : 'Since 2021'}</option>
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
                    extraSeries={[
                      {
                        name:
                          lang === 'de'
                            ? '10J-Bundesanleihe (Bundesbank)'
                            : '10Y German Bund (Bundesbank)',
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

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                      gap: '10px',
                      marginTop: '14px',
                      paddingTop: '14px',
                      borderTop: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="glossary-card">
                      <span className="explainer-heading">
                        {lang === 'de' ? 'Bankmarge über 10J-Bund' : 'Mortgage Spread over 10Y Bund'}
                      </span>
                      <div className="mono" style={{ fontSize: '18px', fontWeight: 600 }}>
                        {mortgageSpreadOverBund !== null
                          ? formatSignedDelta(mortgageSpreadOverBund, 'pct', lang)
                          : '—'}
                      </div>
                      <p>
                        {lang === 'de'
                          ? 'Typischer Aufschlag für Bankmarge & Risikokosten.'
                          : 'Typical spread covering bank funding & credit margin.'}
                      </p>
                    </div>

                    <div className="glossary-card">
                      <span className="explainer-heading">
                        {lang === 'de'
                          ? 'Gleichlauf Bauzins ↔ 10J-Bund'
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
                        {corrMortBund ? `r = ${formatNumber(corrMortBund.pearsonR, lang, 2)}` : '—'}
                      </div>
                      <p>
                        {lang === 'de'
                          ? 'Langfristige Bauzinsen folgen dem Kapitalmarkt fast 1:1.'
                          : 'Long-term mortgages closely track capital-market Bund yields.'}
                      </p>
                    </div>

                    <div className="glossary-card">
                      <span className="explainer-heading">
                        {lang === 'de'
                          ? 'Gleichlauf Bauzins ↔ EZB-Zins'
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
                        {corrMortEcb ? `r = ${formatNumber(corrMortEcb.pearsonR, lang, 2)}` : '—'}
                      </div>
                      <p>
                        {ecbStats
                          ? lang === 'de'
                            ? `EZB-Zins (${formatUnitValue(ecbStats.latest.value, 'pct', lang)}) wirkt vor allem über Zinserwartungen.`
                            : `ECB rate (${formatUnitValue(ecbStats.latest.value, 'pct', lang)}) mainly acts via future rate expectations.`
                          : ''}
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="loading-bar">
                  {lang === 'de'
                    ? 'Lade Bundesbank- & EZB-Zinsreihen…'
                    : 'Loading Bundesbank & ECB rate series…'}
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <h3 className="panel-title">
                  {secondaryMode === 'bonds'
                    ? lang === 'de'
                      ? 'Eurozone 10-Jahres-Staatsanleihen (Renditen & Spreads)'
                      : 'Euro Area 10-Year Sovereign Yields & Spreads'
                    : lang === 'de'
                      ? 'Wechselkurs EUR / USD (EZB-Referenzkurs)'
                      : 'EUR / USD Exchange Rate (ECB Reference)'}
                </h3>
              </div>
              <div className="segmented">
                <button
                  type="button"
                  className={secondaryMode === 'bonds' ? 'active' : ''}
                  onClick={() => setSecondaryMode('bonds')}
                >
                  {lang === 'de' ? '10J-Anleihen EU' : 'EU 10Y Bonds'}
                </button>
                <button
                  type="button"
                  className={secondaryMode === 'fx' ? 'active' : ''}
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
                  geos={['DE', 'AT', 'FR', 'ES', 'IT']}
                  fromPeriod={fromYear}
                  lang={lang}
                  heightClass="chart-host-compact"
                />
              ) : secondaryMode === 'fx' && fxDs ? (
                <MacroChart
                  indicator={fxDef}
                  dataset={fxDs}
                  geos={['EA20']}
                  fromPeriod={fromYear}
                  lang={lang}
                  heightClass="chart-host-compact"
                />
              ) : (
                <div className="loading-bar">
                  {lang === 'de' ? 'Lade Marktdaten…' : 'Loading market data…'}
                </div>
              )}
            </div>
          </section>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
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

          {topDeRegions.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title-group">
                  <h3 className="panel-title">
                    {lang === 'de'
                      ? 'Deutschland NUTS-2: BIP pro Kopf'
                      : 'Germany NUTS-2: GDP per Capita'}
                  </h3>
                  <span className="panel-subtitle mono">
                    {deRegionsGdp?.latestPeriod}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() =>
                    onNavigate({
                      tab: 'map',
                      mapMode: 'nuts2',
                      mapIndicator: 'nuts2_gdp_per_capita',
                    })
                  }
                >
                  <span>{lang === 'de' ? 'Karte öffnen' : 'Open map'}</span>
                  <ArrowUpRight size={12} />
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
                          <span className="mono" style={{ color: 'var(--text-muted)', marginRight: '6px' }}>
                            {r.nutsId}
                          </span>
                          {r.name}
                        </td>
                        <td className="num" style={{ color: 'var(--accent-emerald)' }}>
                          {formatUnitValue(r.value, 'eur_hab', lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <thead>
                    <tr>
                      <th>{lang === 'de' ? 'Strukturschwächere Regionen DE' : 'Lower-GDP DE Regions'}</th>
                      <th className="num">{lang === 'de' ? 'EUR / Einw.' : 'EUR / Cap.'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bottomDeRegions.map((r) => (
                      <tr key={r.nutsId}>
                        <td>
                          <span className="mono" style={{ color: 'var(--text-muted)', marginRight: '6px' }}>
                            {r.nutsId}
                          </span>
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
                <div
                  className="panel-body"
                  style={{ paddingTop: '10px', paddingBottom: '10px', fontSize: '11.5px', color: 'var(--text-muted)' }}
                >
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
