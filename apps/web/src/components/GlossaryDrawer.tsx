import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { GLOSSARY_ENTRIES, t, type Locale } from '@eu-wirtschaft/core';

interface GlossaryDrawerProps {
  open: boolean;
  highlightId: string | null;
  lang: Locale;
  onClose: () => void;
}

export function GlossaryDrawer({
  open,
  highlightId,
  lang,
  onClose,
}: GlossaryDrawerProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    // Always reset stale search text when reopening drawer (W1-M6)
    setQuery('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open && highlightId) {
      setQuery('');
      const el = document.getElementById(`glossary-entry-${highlightId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [open, highlightId]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = GLOSSARY_ENTRIES.filter((entry) => {
    if (!q) return true;
    return (
      entry.term.de.toLowerCase().includes(q) ||
      entry.term.en.toLowerCase().includes(q) ||
      entry.summary.de.toLowerCase().includes(q) ||
      entry.summary.en.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'de' ? 'Wirtschafts-Glossar' : 'Economics Glossary'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="drawer-header">
          <div>
            <h2 className="panel-title">
              {lang === 'de'
                ? 'Leicht verständliches Wirtschafts-Glossar'
                : 'Plain-Language Economics Glossary'}
            </h2>
            <div className="panel-subtitle">
              {lang === 'de'
                ? 'Alle Fachbegriffe & EU-API-Standards einfach erklärt'
                : 'Key economic concepts & EU open-data standards explained simply'}
            </div>
          </div>
          <button
            id="close-glossary-btn"
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onClose}
            aria-label={lang === 'de' ? 'Glossar schließen' : 'Close glossary'}
          >
            <X size={15} />
          </button>
        </div>

        <div className="drawer-search">
          <input
            id="glossary-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'de'
                ? 'Begriff suchen (z. B. Realzins, HVPI, NUTS-2, Maastricht)…'
                : 'Search term (e.g. Real rate, HICP, NUTS-2, Maastricht)…'
            }
          />
        </div>

        <div className="drawer-body">
          {filtered.length === 0 ? (
            <div className="loading-bar">
              {lang === 'de'
                ? `Kein Glossar-Eintrag für „${query}“ gefunden.`
                : `No glossary entries found matching “${query}”.`}
            </div>
          ) : (
            filtered.map((entry) => (
              <article
                key={entry.id}
                id={`glossary-entry-${entry.id}`}
                className={`glossary-card ${highlightId === entry.id ? 'highlighted' : ''}`}
              >
                <h3>{t(entry.term, lang)}</h3>
                <p>{t(entry.summary, lang)}</p>
                <div className="glossary-example">
                  <strong>{lang === 'de' ? 'Alltagsbeispiel: ' : 'Everyday example: '}</strong>
                  {t(entry.everydayExample, lang)}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
