import { ArrowUpRight, Terminal } from 'lucide-react';
import {
  DATA_SOURCES,
  EURO_AREA_CODE,
  STORY_PRESETS,
  getIndicator,
  t,
  type DataManifest,
  type IndicatorDataset,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { KpiStrip } from './KpiStrip';
import { MacroChart } from './MacroChart';
import { DataState } from './DataState';

interface OverviewTabProps {
  datasets: Record<string, IndicatorDataset>;
  errors: Record<string, string>;
  manifest: DataManifest | null;
  lang: Locale;
  onNavigate: (patch: Partial<WorkbenchState>) => void;
  onRetry: (id?: string) => void;
}

export function OverviewTab({
  datasets,
  errors,
  manifest,
  lang,
  onNavigate,
  onRetry,
}: OverviewTabProps) {
  const hicpDef = getIndicator('hicp_inflation')!;
  const ecbDef = getIndicator('ecb_dfr')!;
  const hicpDs = datasets.hicp_inflation;
  const ecbDs = datasets.ecb_dfr;
  const leadError = errors.hicp_inflation ?? errors.ecb_dfr ?? null;

  const sourceStatusMap = new Map(manifest?.sources.map((s) => [s.source, s]) ?? []);

  return (
    <>
      <KpiStrip datasets={datasets} lang={lang} onNavigate={onNavigate} />

      <section
        className="panel"
        aria-label={lang === 'de' ? 'Kuratierte Analysen' : 'Curated Stories'}
      >
        <div className="panel-header">
          <div className="panel-title-group">
            <h2 className="panel-title">
              {lang === 'de'
                ? 'Direkteinstieg: Typische Fragen an die EU-Wirtschaft'
                : 'Quick Start: Key Questions on the EU Economy'}
            </h2>
            <span className="panel-subtitle">
              {lang === 'de'
                ? 'Ein Klick öffnet den passenden Chart inkl. verständlicher Einordnung'
                : 'One click opens the preconfigured chart with plain-language context'}
            </span>
          </div>
          <button
            id="overview-open-builder-btn"
            type="button"
            className="btn btn-primary btn-xs"
            onClick={() => onNavigate({ tab: 'compare' })}
          >
            <span>
              {lang === 'de' ? 'Eigenen Vergleich bauen' : 'Open custom builder'}
            </span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </button>
        </div>

        <div className="panel-body">
          <div className="stories-grid">
            {STORY_PRESETS.map((story) => (
              <button
                key={story.id}
                id={`story-card-${story.id}`}
                type="button"
                className="story-card"
                onClick={() => onNavigate(story.targetState)}
              >
                <div className="story-card-copy">
                  <span className="story-tag">{t(story.tag, lang)}</span>
                  <h3 className="story-title">{t(story.title, lang)}</h3>
                  <p className="story-summary">{t(story.summary, lang)}</p>
                </div>
                <div className="story-footer">
                  <span>{t(story.takeawayHint, lang)}</span>
                  <span className="story-cta">
                    {lang === 'de' ? 'Öffnen →' : 'Open →'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-group">
            <h2 className="panel-title">
              {lang === 'de'
                ? `Leit-Chart: Inflation (AT, DE, ES, ${EURO_AREA_CODE}) vs. EZB-Leitzins seit 2021`
                : `Benchmark View: Inflation (AT, DE, ES, ${EURO_AREA_CODE}) vs. ECB Deposit Rate since 2021`}
            </h2>
            <span className="panel-subtitle">
              Eurostat (prc_hicp_minr) + {lang === 'de' ? 'EZB' : 'ECB'} (FM/DFR)
            </span>
          </div>
          <button
            id="overview-customize-chart-btn"
            type="button"
            className="btn btn-xs"
            onClick={() =>
              onNavigate({
                tab: 'compare',
                indicator: 'hicp_inflation',
                overlay: 'ecb_dfr',
                geo: ['AT', 'DE', 'ES', EURO_AREA_CODE],
                from: '2021',
              })
            }
          >
            <span>{lang === 'de' ? 'Im Baukasten anpassen' : 'Customize in Builder'}</span>
            <ArrowUpRight size={12} aria-hidden="true" />
          </button>
        </div>
        <div className="panel-body">
          {hicpDs && ecbDs ? (
            <MacroChart
              indicator={hicpDef}
              dataset={hicpDs}
              geos={['AT', 'DE', 'ES', EURO_AREA_CODE]}
              fromPeriod="2021"
              lang={lang}
              overlayIndicator={ecbDef}
              overlayDataset={ecbDs}
              heightClass="chart-host-compact"
            />
          ) : (
            <DataState
              lang={lang}
              loadingMessage={{
                de: 'Lade Leit-Chart (Eurostat & EZB)…',
                en: 'Loading benchmark chart (Eurostat & ECB)…',
              }}
              error={leadError}
              onRetry={() => onRetry()}
            />
          )}
        </div>
      </section>

      <div className="two-col">
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title-group">
              <h2 className="panel-title">
                {lang === 'de'
                  ? 'Datenquellen-Matrix (7 offene EU- & OECD-APIs)'
                  : 'Data Source Matrix (7 Open EU & OECD APIs)'}
              </h2>
              <span className="panel-subtitle">
                {lang === 'de'
                  ? 'Automatische Snapshots via GitHub Actions'
                  : 'Automated snapshots via GitHub Actions'}
              </span>
            </div>
          </div>
          <div className="table-scroll">
            <table className="terminal-table">
              <thead>
                <tr>
                  <th>{lang === 'de' ? 'Quelle' : 'Source'}</th>
                  <th>Status</th>
                  <th>{lang === 'de' ? 'Protokoll / Auth' : 'Protocol / Auth'}</th>
                </tr>
              </thead>
              <tbody>
                {DATA_SOURCES.map((src) => {
                  const st = sourceStatusMap.get(src.id);
                  const status = st?.status ?? 'unknown';
                  return (
                    <tr key={src.id}>
                      <td>
                        <a href={src.docsUrl} target="_blank" rel="noreferrer">
                          <strong>
                            {src.id === 'ecb'
                              ? lang === 'de'
                                ? 'EZB'
                                : 'ECB'
                              : src.shortName}
                          </strong>
                        </a>
                      </td>
                      <td>
                        {status === 'active' && (
                          <span className="badge badge-active">
                            {lang === 'de' ? 'AKTIV' : 'LIVE'}
                          </span>
                        )}
                        {status === 'stale' && (
                          <span className="badge badge-amber">
                            {lang === 'de' ? 'VERALTET' : 'STALE'}
                          </span>
                        )}
                        {status === 'optional_secret' && (
                          <span className="badge badge-amber">
                            {lang === 'de' ? 'TOKEN OPT.' : 'OPT. TOKEN'}
                          </span>
                        )}
                        {(status === 'planned' || status === 'unknown') && (
                          <span className="badge badge-muted">
                            {lang === 'de' ? 'AUSSTEHEND' : 'PENDING'}
                          </span>
                        )}
                        {status === 'error' && (
                          <span className="badge badge-coral">ERR</span>
                        )}
                      </td>
                      <td className="source-protocol-cell">
                        {src.protocol} · {t(src.auth, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div className="panel-title-group">
              <h2 className="panel-title">
                <Terminal size={13} className="inline-icon" aria-hidden="true" />
                {lang === 'de'
                  ? 'KI-Lernspielwiese: Lokaler MCP-Server im Repo'
                  : 'AI Playground: Local MCP Server Included'}
              </h2>
            </div>
            <span className="badge badge-active">STDIO · TS/ZOD</span>
          </div>
          <div className="panel-body explainer-stack">
            <p className="explainer-text">
              {lang === 'de'
                ? 'Diese Web-App bleibt bewusst schlüssel- und KI-frei: Alle Erklärungen sind nachvollziehbar und direkt aus den amtlichen Zahlen abgeleitet. Für KI-Dialoge, Tool-Calling und automatische Deep-Links bringt das Repository einen eigenen lokalen MCP-Server mit, der exakt dieselben Zod-Schemas und Analysefunktionen nutzt.'
                : 'This web workbench stays deliberately key-free and deterministic: every explanation is grounded directly in official data. For LLM tool-calling and conversational macro analysis, the repository ships a local MCP server sharing the exact same Zod schemas, data snapshots, live API fallbacks, and deep-link builder.'}
            </p>
            <div className="explainer-section">
              <h3 className="explainer-heading">
                {lang === 'de' ? 'Enthaltene MCP-Tools & 4 Prompts' : 'Included MCP Tools & 4 Prompts'}
              </h3>
              <p className="explainer-text mono" style={{ fontSize: '11.5px' }}>
                {lang === 'de'
                  ? 'Tools: list_indicators · query_series (Snapshot + Live inkl. OECD CLI & 4 HVPI-Hauptgruppen) · compare_countries · compute_macro_stats · build_workbench_link — Prompts: inflation_rate_check · country_macro_briefing · de_mortgage_vs_ecb · global_leading_indicators'
                  : 'Tools: list_indicators · query_series (snapshot + live incl. OECD CLI & 4 HICP components) · compare_countries · compute_macro_stats · build_workbench_link — Prompts: inflation_rate_check · country_macro_briefing · de_mortgage_vs_ecb · global_leading_indicators'}
              </p>
            </div>
            <pre className="mcp-snippet">
{`{
  "mcpServers": {
    "eu-wirtschaft-explorer": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/eu-wirtschaft-explorer/packages/mcp-server/dist/index.js"]
    }
  }
}`}
            </pre>
          </div>
        </section>
      </div>
    </>
  );
}
