import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildWorkbenchUrl,
  parseWorkbenchSearch,
  type WorkbenchState,
} from '@eu-wirtschaft/core';

function syncDocumentMeta(lang: 'de' | 'en') {
  document.documentElement.lang = lang;
  document.title =
    lang === 'de'
      ? 'EU Wirtschaft Explorer — Makro-Workbench & Offene EU-Daten'
      : 'EU Economy Explorer — Open EU Macro Workbench';
  const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (metaDesc) {
    metaDesc.content =
      lang === 'de'
        ? 'Interaktive Makro-Workbench für europäische Wirtschaftsdaten (Eurostat, EZB, AMECO, Bundesbank, OECD) mit verständlichen Erklärungen, EU- & NUTS-2-Karten, HVPI-Hauptgruppen und Konjunkturprognosen bis 2028.'
        : 'Interactive macro workbench for European open economic data (Eurostat, ECB, AMECO, Bundesbank, OECD) with plain-language guides, EU & NUTS-2 maps, HICP components, and forecasts through 2028.';
  }
}

export function useWorkbenchUrl() {
  const [state, setState] = useState<WorkbenchState>(() =>
    parseWorkbenchSearch(window.location.search)
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    syncDocumentMeta(state.lang);
  }, [state.lang]);

  // Sync browser Back / Forward navigation cleanly
  useEffect(() => {
    const onPopState = () => {
      const next = parseWorkbenchSearch(window.location.search);
      stateRef.current = next;
      setState(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keep setState pure; run browser history & scroll side-effects outside the updater (WEB-13)
  const updateState = useCallback((patch: Partial<WorkbenchState>) => {
    const prev = stateRef.current;
    const next: WorkbenchState = { ...prev, ...patch };
    stateRef.current = next;
    setState(next);

    const currentBase = `${window.location.origin}${window.location.pathname}`;
    const nextUrl = buildWorkbenchUrl(next, currentBase);
    const isTabChange = patch.tab !== undefined && patch.tab !== prev.tab;
    const isNavTransition =
      isTabChange ||
      (patch.mapMode !== undefined && patch.mapMode !== prev.mapMode);

    if (isNavTransition) {
      window.history.pushState(null, '', nextUrl);
    } else {
      window.history.replaceState(null, '', nextUrl);
    }
    if (isTabChange && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const getShareableUrl = useCallback(() => {
    const currentBase = `${window.location.origin}${window.location.pathname}`;
    return buildWorkbenchUrl(stateRef.current, currentBase);
  }, []);

  return { state, updateState, getShareableUrl };
}
