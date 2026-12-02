import { useMemo, useState } from 'react';
import { TerminalHeader } from './components/TerminalHeader';
import { OverviewTab } from './components/OverviewTab';
import { CompareTab } from './components/CompareTab';
import { EuropeMapView } from './components/EuropeMapView';
import { ForecastsTab } from './components/ForecastsTab';
import { GermanyMarketsTab } from './components/GermanyMarketsTab';
import { GlossaryDrawer } from './components/GlossaryDrawer';
import { useManifest, useTimeSeriesDatasets } from './hooks/useDataStore';
import { useWorkbenchUrl } from './hooks/useWorkbenchUrl';

export function App() {
  const { state, updateState, getShareableUrl } = useWorkbenchUrl();
  const { manifest, error: manifestError } = useManifest();

  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [glossaryHighlight, setGlossaryHighlight] = useState<string | null>(null);

  // Determine which JSON indicator files are needed for the active view
  const neededIndicators = useMemo(() => {
    const base = new Set<string>([
      'hicp_inflation',
      'ecb_dfr',
      'unemployment_m',
      'de_mortgage_10y',
      'de_bund_10y',
    ]);
    if (state.indicator) base.add(state.indicator);
    if (state.overlay) base.add(state.overlay);

    if (state.tab === 'map' && state.mapMode === 'eu27') {
      base.add(state.mapIndicator);
    }
    if (state.tab === 'forecasts') {
      base.add('ameco_gdp_growth');
      base.add('ameco_unemployment');
      base.add('ameco_debt_gdp');
      base.add('ameco_fiscal_balance');
    }
    if (state.tab === 'germany') {
      base.add('gov_bond_10y');
      base.add('eur_usd');
    }
    return Array.from(base);
  }, [state.tab, state.indicator, state.overlay, state.mapMode, state.mapIndicator]);

  const { datasets } = useTimeSeriesDatasets(neededIndicators);

  const handleOpenGlossaryTerm = (termId: string) => {
    setGlossaryHighlight(termId);
    setGlossaryOpen(true);
  };

  const handleCopyLink = async () => {
    const url = getShareableUrl();
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt(state.lang === 'de' ? 'Link kopieren:' : 'Copy link:', url);
    }
  };

  return (
    <div className="app-shell">
      <TerminalHeader
        activeTab={state.tab}
        lang={state.lang}
        manifest={manifest}
        onSelectTab={(tab) => updateState({ tab })}
        onToggleLang={(lang) => updateState({ lang })}
        onOpenGlossary={() => {
          setGlossaryHighlight(null);
          setGlossaryOpen(true);
        }}
        onCopyLink={handleCopyLink}
      />

      <main className="main-content">
        {manifestError && (
          <div className="panel">
            <div className="panel-body" style={{ color: 'var(--accent-coral)' }}>
              {state.lang === 'de'
                ? `Daten-Manifest konnte nicht geladen werden (${manifestError}). Bitte führe zuerst "pnpm pipeline:fetch" aus.`
                : `Could not load data manifest (${manifestError}). Please run "pnpm pipeline:fetch" first.`}
            </div>
          </div>
        )}

        {state.tab === 'overview' && (
          <OverviewTab
            datasets={datasets}
            manifest={manifest}
            lang={state.lang}
            onNavigate={updateState}
          />
        )}

        {state.tab === 'compare' && (
          <CompareTab
            state={state}
            datasets={datasets}
            lang={state.lang}
            onChange={updateState}
            onOpenGlossaryTerm={handleOpenGlossaryTerm}
          />
        )}

        {state.tab === 'map' && (
          <EuropeMapView
            state={state}
            datasets={datasets}
            lang={state.lang}
            onChange={updateState}
            onOpenGlossaryTerm={handleOpenGlossaryTerm}
          />
        )}

        {state.tab === 'forecasts' && (
          <ForecastsTab
            state={state}
            datasets={datasets}
            lang={state.lang}
            onChange={updateState}
            onOpenGlossaryTerm={handleOpenGlossaryTerm}
          />
        )}

        {state.tab === 'germany' && (
          <GermanyMarketsTab
            datasets={datasets}
            lang={state.lang}
            onNavigate={updateState}
            onOpenGlossaryTerm={handleOpenGlossaryTerm}
          />
        )}
      </main>

      <footer className="terminal-footer">
        <div className="footer-inner">
          <span>
            {state.lang === 'de'
              ? 'Datenquellen: Eurostat, Europäische Zentralbank (EZB), AMECO (EU-Kommission), Deutsche Bundesbank, EU Vocabularies / GISCO.'
              : 'Data sources: Eurostat, European Central Bank (ECB), AMECO (European Commission), Deutsche Bundesbank, EU Vocabularies / GISCO.'}
          </span>
          <span className="mono">
            <a
              href="https://github.com/JohnSweat/eu-wirtschaft-explorer"
              target="_blank"
              rel="noreferrer"
            >
              GitHub · Open Data &amp; Local MCP Server
            </a>
          </span>
        </div>
      </footer>

      <GlossaryDrawer
        open={glossaryOpen}
        highlightId={glossaryHighlight}
        lang={state.lang}
        onClose={() => setGlossaryOpen(false)}
      />
    </div>
  );
}
