import { useCallback, useEffect, useState } from 'react';
import {
  buildWorkbenchUrl,
  parseWorkbenchSearch,
  type WorkbenchState,
} from '@eu-wirtschaft/core';

export function useWorkbenchUrl() {
  const [state, setState] = useState<WorkbenchState>(() =>
    parseWorkbenchSearch(window.location.search)
  );

  // Sync browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      setState(parseWorkbenchSearch(window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const updateState = useCallback((patch: Partial<WorkbenchState>) => {
    setState((prev) => {
      const next: WorkbenchState = { ...prev, ...patch };
      const currentBase = `${window.location.origin}${window.location.pathname}`;
      const nextUrl = buildWorkbenchUrl(next, currentBase);
      window.history.replaceState(null, '', nextUrl);
      document.documentElement.lang = next.lang;
      return next;
    });
  }, []);

  const getShareableUrl = useCallback(() => {
    const currentBase = `${window.location.origin}${window.location.pathname}`;
    return buildWorkbenchUrl(state, currentBase);
  }, [state]);

  return { state, updateState, getShareableUrl };
}
