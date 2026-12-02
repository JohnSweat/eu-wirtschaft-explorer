import type { IndicatorDataset, RegionalDataset } from '@eu-wirtschaft/core';
import {
  fetchEurostatGdpQuarterly,
  fetchEurostatHicp,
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

/**
 * Targeted live-fetch dispatcher shared with `@eu-wirtschaft/mcp-server` for on-demand live refresh.
 */
export async function fetchIndicatorLive(
  indicatorId: string,
  options?: { geos?: readonly string[]; fromPeriod?: string }
): Promise<IndicatorDataset | null> {
  const geos = options?.geos && options.geos.length > 0 ? options.geos : undefined;
  const from = options?.fromPeriod;

  switch (indicatorId) {
    case 'hicp_inflation':
      return fetchEurostatHicp(geos, from ? (from.length === 4 ? `${from}-01` : from) : '2015-01');
    case 'gdp_growth_q':
      return fetchEurostatGdpQuarterly(geos, from ? (from.length === 4 ? `${from}-Q1` : from) : '2015-Q1');
    case 'unemployment_m':
      return fetchEurostatUnemployment(geos, from ? (from.length === 4 ? `${from}-01` : from) : '2015-01');
    case 'ecb_dfr':
      return fetchEcbDepositRate(from ? (from.length === 4 ? `${from}-01` : from) : '2015-01');
    case 'ecb_mrr':
      return fetchEcbMroRate(from ? (from.length === 4 ? `${from}-01` : from) : '2015-01');
    case 'eur_usd':
      return fetchEcbEurUsd(from ? (from.length === 4 ? `${from}-01` : from) : '2015-01');
    case 'gov_bond_10y':
      return fetchEcbSovereignYields10y(geos, from ? (from.length === 4 ? `${from}-01` : from) : '2015-01');
    case 'de_mortgage_10y':
      return fetchBundesbankMortgage10y(from ? (from.length === 4 ? `${from}-01` : from) : '2015-01');
    case 'de_bund_10y':
      return fetchBundesbankBund10y(from ? (from.length === 4 ? `${from}-01` : from) : '2015-01');
    case 'ameco_gdp_growth':
      return fetchAmecoGdpGrowth(geos, from ? Number(from.slice(0, 4)) : 2015);
    case 'ameco_unemployment':
      return fetchAmecoUnemployment(geos, from ? Number(from.slice(0, 4)) : 2015);
    case 'ameco_debt_gdp':
      return fetchAmecoDebtGdp(geos, from ? Number(from.slice(0, 4)) : 2015);
    case 'ameco_fiscal_balance':
      return fetchAmecoFiscalBalance(geos, from ? Number(from.slice(0, 4)) : 2015);
    default:
      return null;
  }
}

export async function fetchRegionalLive(
  indicatorId: string
): Promise<RegionalDataset | null> {
  switch (indicatorId) {
    case 'nuts2_gdp_per_capita':
      return fetchEurostatNuts2GdpPerCapita();
    case 'nuts2_unemployment':
      return fetchEurostatNuts2Unemployment();
    default:
      return null;
  }
}
