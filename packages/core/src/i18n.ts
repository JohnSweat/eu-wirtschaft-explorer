import { z } from 'zod';

export const LocaleSchema = z.enum(['de', 'en']);
export type Locale = z.infer<typeof LocaleSchema>;

export const BilingualTextSchema = z.object({
  de: z.string(),
  en: z.string(),
});
export type BilingualText = z.infer<typeof BilingualTextSchema>;

export function t(text: BilingualText, locale: Locale): string {
  return locale === 'de' ? text.de : text.en;
}

export function formatNumber(
  value: number,
  locale: Locale,
  decimals = 1
): string {
  return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatUnitValue(
  value: number,
  unit: 'pct' | 'pct_gdp' | 'eur_hab' | 'usd_per_eur' | 'index',
  locale: Locale
): string {
  switch (unit) {
    case 'pct':
      return locale === 'de'
        ? `${formatNumber(value, locale, 1)}\u00A0%`
        : `${formatNumber(value, locale, 1)}%`;
    case 'pct_gdp':
      return locale === 'de'
        ? `${formatNumber(value, locale, 1)}\u00A0% BIP`
        : `${formatNumber(value, locale, 1)}% GDP`;
    case 'eur_hab':
      return `${formatNumber(Math.round(value), locale, 0)}\u00A0€`;
    case 'usd_per_eur':
      return `${formatNumber(value, locale, 3)}\u00A0$`;
    case 'index':
      return formatNumber(value, locale, 1);
  }
}

export function formatSignedDelta(
  delta: number,
  unit: 'pct' | 'pct_gdp' | 'eur_hab' | 'usd_per_eur' | 'index',
  locale: Locale,
  decimals?: number
): string {
  const effectiveDecimals =
    decimals ?? (unit === 'eur_hab' ? 0 : unit === 'usd_per_eur' ? 3 : 1);
  const factor = Math.pow(10, effectiveDecimals);
  const rounded = Math.round(delta * factor) / factor;
  // Normalize -0 to +0 and only show sign when rounded value is non-zero
  const safeVal = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  const sign = safeVal > 0 ? '+' : '';

  if (unit === 'pct' || unit === 'pct_gdp') {
    const suffix = locale === 'de' ? 'Pkt.' : 'pp';
    return `${sign}${formatNumber(safeVal, locale, effectiveDecimals)}\u00A0${suffix}`;
  }
  if (unit === 'eur_hab') {
    return `${sign}${formatNumber(Math.round(safeVal), locale, 0)}\u00A0€`;
  }
  if (unit === 'usd_per_eur') {
    return `${sign}${formatNumber(safeVal, locale, effectiveDecimals)}\u00A0$`;
  }
  const indexSuffix = locale === 'de' ? 'Pkt.' : 'pts';
  return `${sign}${formatNumber(safeVal, locale, effectiveDecimals)}\u00A0${indexSuffix}`;
}

export function formatPeriodLabel(period: string, locale: Locale): string {
  // Monthly YYYY-MM
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(period);
  if (monthMatch) {
    const year = Number(monthMatch[1]);
    const month = Number(monthMatch[2]);
    const date = new Date(Date.UTC(year, month - 1, 1));
    return new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-US', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }
  // Quarterly YYYY-Q1
  const qMatch = /^(\d{4})-Q([1-4])$/.exec(period);
  if (qMatch) {
    return locale === 'de' ? `Q${qMatch[2]} ${qMatch[1]}` : `${qMatch[1]} Q${qMatch[2]}`;
  }
  return period;
}

/**
 * Escapes HTML special characters for safe interpolation into ECharts HTML tooltips.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
