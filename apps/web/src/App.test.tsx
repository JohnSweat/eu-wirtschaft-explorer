import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DEFAULT_GITHUB_PAGES_URL,
  type DataManifest,
  type IndicatorDataset,
} from '@eu-wirtschaft/core';
import { App } from './App';
import { clearDataStoreCaches } from './hooks/useDataStore';

// Stub ECharts canvas rendering cleanly inside jsdom
vi.mock('./lib/echarts', () => ({
  echarts: {
    init: () => ({
      setOption: vi.fn(),
      resize: vi.fn(),
      dispose: vi.fn(),
      getDom: () => null,
      off: vi.fn(),
      on: vi.fn(),
    }),
    registerMap: vi.fn(),
  },
}));

const MOCK_MANIFEST: DataManifest = {
  schemaVersion: '1.0.0',
  generatedAt: '2026-12-03T12:00:00Z',
  basePagesUrl: DEFAULT_GITHUB_PAGES_URL,
  datasets: {
    hicp_inflation: { file: 'indicators/hicp_inflation.json', kind: 'timeseries', source: 'eurostat', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2026-11', geoCount: 4, pointCount: 8 },
    ecb_dfr: { file: 'indicators/ecb_dfr.json', kind: 'timeseries', source: 'ecb', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2026-12', geoCount: 1, pointCount: 2 },
    unemployment_m: { file: 'indicators/unemployment_m.json', kind: 'timeseries', source: 'eurostat', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2026-10', geoCount: 2, pointCount: 4 },
    de_mortgage_10y: { file: 'indicators/de_mortgage_10y.json', kind: 'timeseries', source: 'bundesbank', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2026-10', geoCount: 1, pointCount: 2 },
    de_bund_10y: { file: 'indicators/de_bund_10y.json', kind: 'timeseries', source: 'bundesbank', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2026-12', geoCount: 1, pointCount: 2 },
    ameco_gdp_growth: { file: 'indicators/ameco_gdp_growth.json', kind: 'timeseries', source: 'ameco', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2028', geoCount: 2, pointCount: 4 },
    ameco_debt_gdp: { file: 'indicators/ameco_debt_gdp.json', kind: 'timeseries', source: 'ameco', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2028', geoCount: 2, pointCount: 4 },
    ameco_fiscal_balance: { file: 'indicators/ameco_fiscal_balance.json', kind: 'timeseries', source: 'ameco', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2028', geoCount: 2, pointCount: 4 },
    ameco_unemployment: { file: 'indicators/ameco_unemployment.json', kind: 'timeseries', source: 'ameco', fetchedAt: '2026-12-03T12:00:00Z', latestPeriod: '2028', geoCount: 2, pointCount: 4 },
  },
  sources: [
    { source: 'eurostat', wave: 1, status: 'active', indicatorCount: 2, lastFetchedAt: '2026-12-03T12:00:00Z' },
    { source: 'ecb', wave: 1, status: 'active', indicatorCount: 1, lastFetchedAt: '2026-12-03T12:00:00Z' },
    { source: 'ameco', wave: 1, status: 'active', indicatorCount: 4, lastFetchedAt: '2026-12-03T12:00:00Z' },
    { source: 'bundesbank', wave: 1, status: 'active', indicatorCount: 2, lastFetchedAt: '2026-12-03T12:00:00Z' },
    { source: 'eu_vocabularies', wave: 1, status: 'active', indicatorCount: 1, lastFetchedAt: '2026-12-03T12:00:00Z' },
    { source: 'oecd', wave: 2, status: 'active', indicatorCount: 0 },
    { source: 'destatis', wave: 2, status: 'optional_secret', indicatorCount: 0 },
  ],
};

const MOCK_DATASETS: Record<string, IndicatorDataset> = {
  hicp_inflation: {
    indicatorId: 'hicp_inflation',
    source: 'eurostat',
    datasetCode: 'prc_hicp_minr',
    frequency: 'M',
    unit: 'pct',
    fetchedAt: '2026-12-03T12:00:00Z',
    series: {
      DE: [{ period: '2026-10', value: 2.1 }, { period: '2026-11', value: 2.3, status: 'e' }],
      PL: [{ period: '2026-10', value: 3.8 }, { period: '2026-11', value: 4.0 }],
      AT: [{ period: '2026-10', value: 2.6 }, { period: '2026-11', value: 2.7 }],
      EA21: [{ period: '2026-10', value: 2.0 }, { period: '2026-11', value: 2.1, status: 'e' }],
    },
  },
  ecb_dfr: {
    indicatorId: 'ecb_dfr',
    source: 'ecb',
    datasetCode: 'FM/B.U2.EUR.4F.KR.DFR.LEV',
    frequency: 'M',
    unit: 'pct',
    fetchedAt: '2026-12-03T12:00:00Z',
    series: {
      EA21: [{ period: '2026-10', value: 2.0 }, { period: '2026-11', value: 2.0 }],
    },
  },
  unemployment_m: {
    indicatorId: 'unemployment_m',
    source: 'eurostat',
    datasetCode: 'une_rt_m',
    frequency: 'M',
    unit: 'pct',
    fetchedAt: '2026-12-03T12:00:00Z',
    series: {
      DE: [{ period: '2026-09', value: 3.4 }, { period: '2026-10', value: 3.5 }],
      EU27: [{ period: '2026-09', value: 6.0 }, { period: '2026-10', value: 5.9 }],
    },
  },
  de_mortgage_10y: {
    indicatorId: 'de_mortgage_10y',
    source: 'bundesbank',
    datasetCode: 'BBIM1',
    frequency: 'M',
    unit: 'pct',
    fetchedAt: '2026-12-03T12:00:00Z',
    series: { DE: [{ period: '2026-09', value: 3.5 }, { period: '2026-10', value: 3.6 }] },
  },
  de_bund_10y: {
    indicatorId: 'de_bund_10y',
    source: 'bundesbank',
    datasetCode: 'BBSIS',
    frequency: 'M',
    unit: 'pct',
    fetchedAt: '2026-12-03T12:00:00Z',
    series: { DE: [{ period: '2026-09', value: 2.4 }, { period: '2026-10', value: 2.5 }] },
  },
  ameco_gdp_growth: {
    indicatorId: 'ameco_gdp_growth',
    source: 'ameco',
    datasetCode: 'AME/OVGD',
    frequency: 'A',
    unit: 'pct',
    fetchedAt: '2026-12-03T12:00:00Z',
    forecastStartPeriod: '2026',
    series: {
      DE: [{ period: '2025', value: 0.2 }, { period: '2028', value: 1.4, isForecast: true }],
      EA21: [{ period: '2025', value: 1.1 }, { period: '2028', value: 1.5, isForecast: true }],
    },
  },
  ameco_debt_gdp: {
    indicatorId: 'ameco_debt_gdp',
    source: 'ameco',
    datasetCode: 'AME/UDGGL',
    frequency: 'A',
    unit: 'pct_gdp',
    fetchedAt: '2026-12-03T12:00:00Z',
    forecastStartPeriod: '2026',
    series: {
      DE: [{ period: '2025', value: 62.5 }, { period: '2028', value: 66.0, isForecast: true }],
      EA21: [{ period: '2025', value: 88.0 }, { period: '2028', value: 90.0, isForecast: true }],
    },
  },
  ameco_fiscal_balance: {
    indicatorId: 'ameco_fiscal_balance',
    source: 'ameco',
    datasetCode: 'AME/UBLGE',
    frequency: 'A',
    unit: 'pct_gdp',
    fetchedAt: '2026-12-03T12:00:00Z',
    forecastStartPeriod: '2026',
    series: {
      DE: [{ period: '2025', value: -2.6 }, { period: '2028', value: -3.1, isForecast: true }],
      EA21: [{ period: '2025', value: -3.2 }, { period: '2028', value: -3.0, isForecast: true }],
    },
  },
  ameco_unemployment: {
    indicatorId: 'ameco_unemployment',
    source: 'ameco',
    datasetCode: 'AME/ZUTN',
    frequency: 'A',
    unit: 'pct',
    fetchedAt: '2026-12-03T12:00:00Z',
    forecastStartPeriod: '2026',
    series: {
      DE: [{ period: '2025', value: 3.4 }, { period: '2028', value: 3.2, isForecast: true }],
      EA21: [{ period: '2025', value: 6.4 }, { period: '2028', value: 6.1, isForecast: true }],
    },
  },
};

function installMockFetch(failIds = new Set<string>()) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('manifest.json')) {
      return new Response(JSON.stringify(MOCK_MANIFEST), { status: 200 });
    }
    const match = /indicators\/([a-z0-9_]+)\.json$/.exec(url);
    if (match) {
      const id = match[1];
      if (failIds.has(id)) {
        return new Response('Upstream error', { status: 500 });
      }
      const ds = MOCK_DATASETS[id];
      if (ds) {
        return new Response(JSON.stringify(ds), { status: 200 });
      }
    }
    return new Response('Not Found', { status: 404 });
  });
}

describe('EU Wirtschaft Explorer Web Workbench (WEB-01, WEB-02, WEB-06, WEB-15, CALC-01)', () => {
  beforeEach(() => {
    clearDataStoreCaches();
    window.history.replaceState(null, '', '/');
    window.scrollTo = vi.fn();
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('preserves CompareTab indicator across ForecastsTab switches (WEB-01)', async () => {
    installMockFetch();
    window.history.replaceState(null, '', '/?tab=compare&indicator=unemployment_m&geo=DE,EU27');
    render(<App />);

    const select = (await screen.findByLabelText('Hauptindikator')) as HTMLSelectElement;
    expect(select.value).toBe('unemployment_m');

    // Switch to Forecasts tab and pick Public Debt
    fireEvent.click(document.getElementById('nav-tab-forecasts')!);
    const debtBtn = await screen.findByText('Staatsschulden (% BIP)');
    fireEvent.click(debtBtn);

    // Switch back to Compare tab -> indicator MUST still be unemployment_m!
    fireEvent.click(document.getElementById('nav-tab-compare')!);
    const selectAfter = (await screen.findByLabelText('Hauptindikator')) as HTMLSelectElement;
    expect(selectAfter.value).toBe('unemployment_m');
  });

  it('keeps GlossaryDrawer search text intact across parent language toggle and opens as native <dialog> (WEB-06, WEB-15)', async () => {
    installMockFetch();
    render(<App />);

    fireEvent.click(document.getElementById('open-glossary-btn')!);
    const dialog = document.querySelector('dialog.drawer-dialog');
    expect(dialog).not.toBeNull();

    const search = (await screen.findByLabelText('Glossar durchsuchen')) as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'HVPI' } });
    expect(search.value).toBe('HVPI');

    // Trigger parent re-render (language toggle) -> search query must NOT be wiped!
    fireEvent.click(document.getElementById('lang-en-btn')!);
    const searchEn = (await screen.findByLabelText('Search glossary')) as HTMLInputElement;
    expect(searchEn.value).toBe('HVPI');
  });

  it('shows "—" instead of a bogus ECB real rate for non-Euro Poland in CompareTab (CALC-01)', async () => {
    installMockFetch();
    window.history.replaceState(
      null,
      '',
      '/?tab=compare&indicator=hicp_inflation&overlay=ecb_dfr&geo=DE,PL'
    );
    render(<App />);

    let rows: HTMLElement[] = [];
    await waitFor(() => {
      rows = Array.from(document.querySelectorAll('table.terminal-table tbody tr'));
      expect(rows.length).toBeGreaterThanOrEqual(2);
    });
    const plRow = rows.find((r) => r.textContent?.includes('Polen'))!;
    expect(plRow).toBeTruthy();
    expect(plRow.textContent).toContain('—');
    const deRow = rows.find((r) => r.textContent?.includes('Deutschland'))!;
    expect(deRow).toBeTruthy();
    expect(deRow.textContent).toContain('-0,30');
  });

  it('displays an explicit error alert with Retry button when a dataset fails to load (WEB-02)', async () => {
    const failing = new Set(['unemployment_m']);
    installMockFetch(failing);
    window.history.replaceState(null, '', '/?tab=compare&indicator=unemployment_m&geo=DE');
    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('HTTP 500');

    // Clear failure and click Retry -> recovers cleanly!
    failing.clear();
    const retryBtn = screen.getByRole('button', { name: 'Erneut laden' });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
