import { BookOpen, ExternalLink } from 'lucide-react';
import {
  GLOSSARY_MAP,
  generatePlainLanguageInsights,
  t,
  type IndicatorDataset,
  type IndicatorDefinition,
  type Locale,
} from '@eu-wirtschaft/core';

interface ExplainerPanelProps {
  indicator: IndicatorDefinition;
  dataset?: IndicatorDataset | null;
  geos?: string[];
  fromPeriod?: string;
  overlayIndicator?: IndicatorDefinition | null;
  overlayDataset?: IndicatorDataset | null;
  lang: Locale;
  onOpenGlossaryTerm: (termId: string) => void;
}

export function ExplainerPanel({
  indicator,
  dataset,
  geos = [],
  fromPeriod = '2021',
  overlayIndicator,
  overlayDataset,
  lang,
  onOpenGlossaryTerm,
}: ExplainerPanelProps) {
  const insights =
    dataset && geos.length > 0
      ? generatePlainLanguageInsights({
          indicator,
          dataset,
          geos,
          fromPeriod,
          locale: lang,
          overlayIndicator,
          overlayDataset,
        })
      : [];

  return (
    <aside className="panel" aria-label={lang === 'de' ? 'Kurz erklärt' : 'Plain-Language Guide'}>
      <div className="panel-header">
        <div className="panel-title-group">
          <h2 className="panel-title">
            {lang === 'de' ? 'Kurz erklärt & Einordnung' : 'Plain-Language Guide'}
          </h2>
          <span className="badge badge-muted">
            {lang === 'de' ? 'Ohne KI · Regelbasiert' : 'No AI · Deterministic'}
          </span>
        </div>
      </div>

      <div className="panel-body explainer-stack">
        {insights.length > 0 && (
          <div className="explainer-section">
            <h3 className="explainer-heading">
              {lang === 'de'
                ? 'Was die aktuellen Zahlen zeigen'
                : 'What the Current Numbers Show'}
            </h3>
            <ul className="insight-list">
              {insights.map((ins, i) => (
                <li key={i} className={`insight-item kind-${ins.kind}`}>
                  {ins.text}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="explainer-section">
          <h3 className="explainer-heading">
            {lang === 'de' ? 'Was misst dieser Indikator?' : 'What Does This Measure?'}
          </h3>
          <p className="explainer-text">{t(indicator.shortExplanation, lang)}</p>
        </div>

        <div className="explainer-section">
          <h3 className="explainer-heading">
            {lang === 'de' ? 'Warum ist das wichtig?' : 'Why Does It Matter?'}
          </h3>
          <p className="explainer-text">{t(indicator.whyItMatters, lang)}</p>
        </div>

        <div className="explainer-section">
          <h3 className="explainer-heading">
            {lang === 'de' ? 'So liest du den Chart' : 'How to Read the Chart'}
          </h3>
          <p className="explainer-text">{t(indicator.howToRead, lang)}</p>
        </div>

        {indicator.glossaryIds.length > 0 && (
          <div className="explainer-section">
            <h3 className="explainer-heading">
              {lang === 'de' ? 'Begriffe nachschlagen' : 'Related Glossary Terms'}
            </h3>
            <div className="glossary-chips">
              {indicator.glossaryIds.map((gid) => {
                const entry = GLOSSARY_MAP.get(gid);
                if (!entry) return null;
                return (
                  <button
                    key={gid}
                    type="button"
                    className="glossary-chip"
                    onClick={() => onOpenGlossaryTerm(gid)}
                  >
                    <BookOpen size={12} />
                    <span>{t(entry.shortLabel, lang)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="source-footnote">
          <span>
            {lang === 'de' ? 'Quelle:' : 'Source:'} {indicator.source.toUpperCase()} ·{' '}
            {indicator.datasetCode}
          </span>
          <a href={indicator.sourceUrl} target="_blank" rel="noreferrer">
            {lang === 'de' ? 'Amtlichen Datensatz öffnen' : 'Open official dataset'}{' '}
            <ExternalLink size={11} style={{ verticalAlign: '-1px' }} />
          </a>
        </div>
      </div>
    </aside>
  );
}
