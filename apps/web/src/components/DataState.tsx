import { RotateCcw } from 'lucide-react';
import type { Locale } from '@eu-wirtschaft/core';

interface DataStateProps {
  lang: Locale;
  loadingMessage: { de: string; en: string };
  error?: string | null;
  onRetry?: () => void;
}

/**
 * Unified loading / error-with-retry feedback block replacing dead-end loaders (WEB-02).
 */
export function DataState({ lang, loadingMessage, error, onRetry }: DataStateProps) {
  if (error) {
    return (
      <div className="data-error-bar" role="alert">
        <span>
          {lang === 'de'
            ? `Daten konnten nicht geladen werden (${error}).`
            : `Could not load dataset (${error}).`}
        </span>
        {onRetry && (
          <button type="button" className="btn btn-xs" onClick={onRetry}>
            <RotateCcw size={12} aria-hidden="true" />
            <span>{lang === 'de' ? 'Erneut laden' : 'Retry'}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="loading-bar" role="status" aria-live="polite">
      {lang === 'de' ? loadingMessage.de : loadingMessage.en}
    </div>
  );
}
