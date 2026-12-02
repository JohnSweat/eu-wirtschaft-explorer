import { useCallback, useEffect, useState } from 'react';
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
}

export function useWorkbenchUrl() {
  const [state, setState] = useState<WorkbenchState>(() =>
    parseWorkbenchSearch(window.location.search)
  );

  useEffect(() => {
    syncDocumentMeta(state.lang);
  }, [state.lang]);

  // Sync browser Back / Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const next = parseWorkbenchSearch(window.location.search);
      syncDocumentMeta(next.lang);
      setState(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const updateState = useCallback((patch: Partial<WorkbenchState>) => {
    setState((prev) => {
      const next: WorkbenchState = { ...prev, ...patch };
      const currentBase = `${window.location.origin}${window.location.pathname}`;
      const nextUrl = buildWorkbenchUrl(next, currentBase);
      // Push history entry when switching tabs or map modes so browser Back/Forward works naturally
      const isNavTransition =
        (patch.tab !== undefined && patch.tab !== prev.tab) ||
        (patch.mapMode !== undefined && patch.mapMode !== prev.mapMode);
      if (isNavTransition) {
        window.history.pushState(null, '', nextUrl);
      } else {
        window.history.replaceState(null, '', nextUrl);
      }
      syncDocumentMeta(next.lang);
      return next;
    });
  }, []);

  const getShareableUrl = useCallback(() => {
    const currentBase = `${window.location.origin}${window.location.pathname}`;
    return buildWorkbenchUrl(state, currentBase);
  }, [state]);

  return { state, updateState, getShareableUrl };
}
