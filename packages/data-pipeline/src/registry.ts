import {
  normalizeToMonthlyPeriod,
  normalizeToQuarterlyPeriod,
  normalizeToStartYear,
  resolveIndicatorId,
  type IndicatorDataset,
  type RegionalDataset,
} from '@eu-wirtschaft/core';
import type { FetchOptions } from './fetch-utils.js';
import {
  fetchEurostatGdpQuarterly,
  fetchEurostatHicp,
  fetchEurostatHicpCore,
  fetchEurostatHicpEnergy,
  fetchEurostatHicpFood,
  fetchEurostatHicpNeig,
  fetchEurostatHicpServices,
  fetchEurostatNuts2GdpPerCapita,
  fetchEurostatNuts2Unemployment,
  fetchEurostatUnemployment,
} from './connectors/eurostat.js';
import {
  fetchEcbDepositRate,
  fetchEcbEurUsd,
  fetchEcbMroRate,
  fetchEcbSovereignYields10y,
} from './connectors/ecb.js';
import {
  fetchAmecoDebtGdp,
  fetchAmecoFiscalBalance,
  fetchAmecoGdpGrowth,
  fetchAmecoUnemployment,
} from './connectors/ameco.js';
import {
  fetchBundesbankBund10y,
  fetchBundesbankMortgage10y,
} from './connectors/bundesbank.js';
import { fetchOecdCli } from './connectors/oecd.js';
import { fetchDestatisCpiDetail } from './connectors/destatis.js';

export interface LiveFetchRequestOptions {
  geos?: readonly string[];
  fromPeriod?: string;
  fetchOptions?: FetchOptions;
}

export interface TimeseriesConnectorEntry {
  id: string;
  tier: 'core' | 'oecd' | 'destatis';
  fetch: (options?: LiveFetchRequestOptions) => Promise<IndicatorDataset | null>;
}

export interface RegionalConnectorEntry {
  id: string;
  fetch: (options?: { fetchOptions?: FetchOptions }) => Promise<RegionalDataset>;
}

/**
 * Single source of truth mapping catalog indicator IDs to their upstream connectors (ARCH-04).
 * Consumed by both the batch snapshot pipeline (`index.ts`) and live on-demand fetching (`live.ts`).
 */
export const TIMESERIES_CONNECTORS: readonly TimeseriesConnectorEntry[] = [
  {
    id: 'hicp_inflation',
    tier: 'core',
    fetch: (o) =>
      fetchEurostatHicp(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'hicp_core',
    tier: 'core',
    fetch: (o) =>
      fetchEurostatHicpCore(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'hicp_energy',
    tier: 'core',
    fetch: (o) =>
      fetchEurostatHicpEnergy(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'hicp_food',
    tier: 'core',
    fetch: (o) =>
      fetchEurostatHicpFood(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'hicp_neig',
    tier: 'core',
    fetch: (o) =>
      fetchEurostatHicpNeig(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'hicp_services',
    tier: 'core',
    fetch: (o) =>
      fetchEurostatHicpServices(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'gdp_growth_q',
    tier: 'core',
    fetch: (o) =>
      fetchEurostatGdpQuarterly(
        o?.geos,
        normalizeToQuarterlyPeriod(o?.fromPeriod),
        o?.fetchOptions
      ),
  },
  {
    id: 'unemployment_m',
    tier: 'core',
    fetch: (o) =>
      fetchEurostatUnemployment(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'ecb_dfr',
    tier: 'core',
    fetch: (o) =>
      fetchEcbDepositRate(
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'ecb_mrr',
    tier: 'core',
    fetch: (o) =>
      fetchEcbMroRate(
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'eur_usd',
    tier: 'core',
    fetch: (o) =>
      fetchEcbEurUsd(
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'gov_bond_10y',
    tier: 'core',
    fetch: (o) =>
      fetchEcbSovereignYields10y(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'de_mortgage_10y',
    tier: 'core',
    fetch: (o) =>
      fetchBundesbankMortgage10y(
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'de_bund_10y',
    tier: 'core',
    fetch: (o) =>
      fetchBundesbankBund10y(
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'ameco_gdp_growth',
    tier: 'core',
    fetch: (o) =>
      fetchAmecoGdpGrowth(o?.geos, normalizeToStartYear(o?.fromPeriod), o?.fetchOptions),
  },
  {
    id: 'ameco_unemployment',
    tier: 'core',
    fetch: (o) =>
      fetchAmecoUnemployment(o?.geos, normalizeToStartYear(o?.fromPeriod), o?.fetchOptions),
  },
  {
    id: 'ameco_debt_gdp',
    tier: 'core',
    fetch: (o) =>
      fetchAmecoDebtGdp(o?.geos, normalizeToStartYear(o?.fromPeriod), o?.fetchOptions),
  },
  {
    id: 'ameco_fiscal_balance',
    tier: 'core',
    fetch: (o) =>
      fetchAmecoFiscalBalance(o?.geos, normalizeToStartYear(o?.fromPeriod), o?.fetchOptions),
  },
  {
    id: 'oecd_cli',
    tier: 'oecd',
    fetch: (o) =>
      fetchOecdCli(
        o?.geos,
        o?.fromPeriod ? normalizeToMonthlyPeriod(o.fromPeriod) : '2015-01',
        o?.fetchOptions
      ),
  },
  {
    id: 'destatis_cpi',
    tier: 'destatis',
    fetch: (o) => fetchDestatisCpiDetail(process.env.DESTATIS_API_TOKEN, o?.fetchOptions),
  },
];

export const REGIONAL_CONNECTORS: readonly RegionalConnectorEntry[] = [
  {
    id: 'nuts2_gdp_per_capita',
    fetch: (o) => fetchEurostatNuts2GdpPerCapita('2018', o?.fetchOptions),
  },
  {
    id: 'nuts2_unemployment',
    fetch: (o) => fetchEurostatNuts2Unemployment('2018', o?.fetchOptions),
  },
];

const TS_MAP = new Map(TIMESERIES_CONNECTORS.map((c) => [c.id, c]));
const REG_MAP = new Map(REGIONAL_CONNECTORS.map((c) => [c.id, c]));

export function getTimeseriesConnector(indicatorId: string): TimeseriesConnectorEntry | undefined {
  return TS_MAP.get(resolveIndicatorId(indicatorId));
}

export function getRegionalConnector(indicatorId: string): RegionalConnectorEntry | undefined {
  return REG_MAP.get(resolveIndicatorId(indicatorId));
}
