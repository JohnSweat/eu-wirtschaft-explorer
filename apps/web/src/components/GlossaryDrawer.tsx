import { useEffect, useRef, useState } from 'react';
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
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  // Reset search text strictly on open transitions (never tied to onClose identity, WEB-15)
  useEffect(() => {
    if (open) {
      setQuery('');
    }
  }, [open]);

  // Native <dialog> modal lifecycle with focus trap & opener focus restoration (WEB-06)
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    if (open) {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!dlg.open) {
        if (typeof dlg.showModal === 'function') {
          dlg.showModal();
        } else {
          dlg.setAttribute('open', '');
        }
      }
      if (!highlightId) {
        searchInputRef.current?.focus();
      }
    } else if (dlg.open || dlg.hasAttribute('open')) {
      if (typeof dlg.close === 'function') {
        dlg.close();
      } else {
        dlg.removeAttribute('open');
      }
      openerRef.current?.focus();
    }
  }, [open, highlightId]);

  useEffect(() => {
    if (open && highlightId) {
      setQuery('');
      const el = document.getElementById(`glossary-entry-${highlightId}`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'auto', block: 'center' });
      }
    }
  }, [open, highlightId]);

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
    <dialog
      ref={dialogRef}
      className="drawer-dialog"
      aria-labelledby="glossary-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      {open && (
        <div className="drawer-panel">
          <div className="drawer-header">
            <div>
              <h2 id="glossary-dialog-title" className="panel-title">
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
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="drawer-search">
            <input
              ref={searchInputRef}
              id="glossary-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={lang === 'de' ? 'Glossar durchsuchen' : 'Search glossary'}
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
      )}
    </dialog>
  );
}
