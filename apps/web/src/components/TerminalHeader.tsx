import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Compass,
  Globe,
  Landmark,
  LayoutDashboard,
  Link2,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import type { DataManifest, Locale, WorkbenchTab } from '@eu-wirtschaft/core';

interface TerminalHeaderProps {
  activeTab: WorkbenchTab;
  lang: Locale;
  manifest: DataManifest | null;
  onSelectTab: (tab: WorkbenchTab) => void;
  onToggleLang: (lang: Locale) => void;
  onOpenGlossary: () => void;
  onCopyLink: () => Promise<boolean>;
}

const TABS: Array<{
  id: WorkbenchTab;
  label: { de: string; en: string };
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: { de: 'Überblick & Stories', en: 'Overview & Stories' }, icon: LayoutDashboard },
  { id: 'compare', label: { de: 'Vergleich & Baukasten', en: 'Compare & Builder' }, icon: SlidersHorizontal },
  { id: 'map', label: { de: 'EU- & NUTS-2-Karte', en: 'EU & NUTS-2 Map' }, icon: Globe },
  { id: 'forecasts', label: { de: 'Prognosen bis 2028', en: 'Forecasts to 2028' }, icon: TrendingUp },
  { id: 'germany', label: { de: 'DE & Finanzmärkte', en: 'DE & Markets' }, icon: Landmark },
];

export function TerminalHeader({
  activeTab,
  lang,
  manifest,
  onSelectTab,
  onToggleLang,
  onOpenGlossary,
  onCopyLink,
}: TerminalHeaderProps) {
  const [copied, setCopied] = useState(false);
  const navInnerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const activeBtn = navInnerRef.current?.querySelector<HTMLButtonElement>('.nav-tab.active');
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      const reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      activeBtn.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [activeTab]);

  const handleCopy = async () => {
    const ok = await onCopyLink();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const formattedDate = manifest?.generatedAt
    ? new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date(manifest.generatedAt))
    : '—';

  const hasStaleSource = Boolean(manifest?.sources.some((s) => s.status === 'stale'));

  return (
    <header className="terminal-header">
      <div className="header-top">
        <h1 className="brand-heading">
          <button
            id="brand-home-btn"
            type="button"
            className="brand-block"
            onClick={() => onSelectTab('overview')}
          >
            <span className="brand-mark" aria-hidden="true">
              <Compass size={17} strokeWidth={2.2} />
            </span>
            <span className="brand-titles">
              <span className="brand-name">
                {lang === 'de' ? 'EU Wirtschaft Explorer' : 'EU Economy Explorer'}
              </span>
              <span className="brand-sub">
                {lang === 'de'
                  ? 'OFFENE EU-MAKRO-WORKBENCH · EUROSTAT · EZB · AMECO · BUNDESBANK · OECD'
                  : 'OPEN EU MACRO WORKBENCH · EUROSTAT · ECB · AMECO · BUNDESBANK · OECD'}
              </span>
            </span>
          </button>
        </h1>

        <div className="header-actions">
          <div
            className="status-chip"
            title={
              hasStaleSource
                ? lang === 'de'
                  ? 'Mindestens eine Quelle nutzt den vorherigen Snapshot wegen eines Upstream-Fehlers.'
                  : 'At least one source retained its previous snapshot due to an upstream error.'
                : lang === 'de'
                  ? 'Automatisch aktualisierte JSON-Snapshots via GitHub Actions'
                  : 'Automatically refreshed JSON snapshots via GitHub Actions'
            }
          >
            <span
              className={`status-dot${hasStaleSource ? ' stale' : ''}`}
              aria-hidden="true"
            />
            <span>
              {lang === 'de' ? `Stand ${formattedDate}` : `Updated ${formattedDate}`}
            </span>
          </div>

          <button
            id="copy-deeplink-btn"
            type="button"
            className="btn"
            onClick={handleCopy}
          >
            {copied ? <Check size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
            <span>
              {copied
                ? lang === 'de'
                  ? 'Link kopiert'
                  : 'Link copied'
                : lang === 'de'
                  ? 'Ansicht teilen'
                  : 'Copy link'}
            </span>
          </button>

          <button
            id="open-glossary-btn"
            type="button"
            className="btn"
            onClick={onOpenGlossary}
          >
            <BookOpen size={14} aria-hidden="true" />
            <span>{lang === 'de' ? 'Glossar & Hilfe' : 'Glossary & Guide'}</span>
          </button>

          <div
            className="lang-toggle"
            role="group"
            aria-label={lang === 'de' ? 'Sprache wählen' : 'Select language'}
          >
            <button
              id="lang-de-btn"
              type="button"
              className={lang === 'de' ? 'active' : ''}
              aria-pressed={lang === 'de'}
              onClick={() => onToggleLang('de')}
            >
              DE
            </button>
            <button
              id="lang-en-btn"
              type="button"
              className={lang === 'en' ? 'active' : ''}
              aria-pressed={lang === 'en'}
              onClick={() => onToggleLang('en')}
            >
              EN
            </button>
          </div>
        </div>
      </div>

      <nav
        className="nav-strip"
        aria-label={lang === 'de' ? 'Workbench-Ansichten' : 'Workbench Views'}
      >
        <div ref={navInnerRef} className="nav-inner">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`nav-tab-${tab.id}`}
                type="button"
                className={`nav-tab ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectTab(tab.id)}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{lang === 'de' ? tab.label.de : tab.label.en}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
