import { useMemo, useState } from 'react';
import { INDICATOR_MAP } from '@eu-wirtschaft/core';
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

  // Only request valid, non-regional indicators that exist in manifest (eliminates 404s on bad/Wave-2 deep links)
  const neededIndicators = useMemo(() => {
    const base = new Set<string>([
      'hicp_inflation',
      'ecb_dfr',
      'unemployment_m',
      'de_mortgage_10y',
      'de_bund_10y',
    ]);

    const addIfValidTimeseries = (id: string | null | undefined) => {
      if (!id) return;
      const def = INDICATOR_MAP.get(id);
      if (!def || def.isRegional) return;
      if (def.requiresSecret && !manifest?.datasets[id]) return;
      if (manifest && !manifest.datasets[id]) return;
      base.add(id);
    };

    addIfValidTimeseries(state.indicator);
    addIfValidTimeseries(state.overlay);

    if (state.tab === 'map' && state.mapMode === 'eu27') {
      addIfValidTimeseries(state.mapIndicator);
    }
    if (state.tab === 'forecasts') {
      addIfValidTimeseries('ameco_gdp_growth');
      addIfValidTimeseries('ameco_unemployment');
      addIfValidTimeseries('ameco_debt_gdp');
      addIfValidTimeseries('ameco_fiscal_balance');
      addIfValidTimeseries('oecd_cli');
    }
    if (state.tab === 'germany') {
      addIfValidTimeseries('gov_bond_10y');
      addIfValidTimeseries('eur_usd');
      addIfValidTimeseries('hicp_core');
      addIfValidTimeseries('hicp_energy');
      addIfValidTimeseries('hicp_food');
      addIfValidTimeseries('hicp_services');
      addIfValidTimeseries('destatis_cpi_energy');
    }
    return Array.from(base);
  }, [state.tab, state.indicator, state.overlay, state.mapMode, state.mapIndicator, manifest]);

  const { datasets } = useTimeSeriesDatasets(neededIndicators);

  const handleOpenGlossaryTerm = (termId: string) => {
    setGlossaryHighlight(termId);
    setGlossaryOpen(true);
  };

  const handleCopyLink = async (): Promise<boolean> => {
    const url = getShareableUrl();
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      const res = window.prompt(state.lang === 'de' ? 'Link kopieren:' : 'Copy link:', url);
      return res !== null;
    }
  };

  return (
    <div className="app-shell">
      <TerminalHeader
        activeTab={state.tab}
        lang={state.lang}
        manifest={manifest}
        onSelectTab={(tab) => {
          if (
            tab === 'germany' &&
            state.tab !== 'germany' &&
            ['hicp_core', 'hicp_energy', 'hicp_food', 'hicp_services'].includes(state.indicator)
          ) {
            updateState({ tab, indicator: 'de_mortgage_10y' });
          } else {
            updateState({ tab });
          }
        }}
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
            manifest={manifest}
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
            manifest={manifest}
            lang={state.lang}
            onChange={updateState}
            onOpenGlossaryTerm={handleOpenGlossaryTerm}
          />
        )}

        {state.tab === 'germany' && (
          <GermanyMarketsTab
            state={state}
            datasets={datasets}
            manifest={manifest}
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
              ? 'Datenquellen: Eurostat, Europäische Zentralbank (EZB), AMECO (EU-Kommission), Deutsche Bundesbank, OECD, EU Vocabularies / GISCO (optional: Destatis GENESIS).'
              : 'Data sources: Eurostat, European Central Bank (ECB), AMECO (European Commission), Deutsche Bundesbank, OECD, EU Vocabularies / GISCO (optional: Destatis GENESIS).'}
          </span>
          <span className="mono">
            <a
              href="https://github.com/JohnSweat/eu-wirtschaft-explorer"
              target="_blank"
              rel="noreferrer"
            >
              {state.lang === 'de'
                ? 'GitHub · Offene Daten & Lokaler MCP-Server'
                : 'GitHub · Open Data & Local MCP Server'}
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
