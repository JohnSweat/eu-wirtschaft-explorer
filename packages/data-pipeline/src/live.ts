import type { IndicatorDataset, RegionalDataset } from '@eu-wirtschaft/core';
import {
  fetchEurostatGdpQuarterly,
  fetchEurostatHicp,
  fetchEurostatHicpCore,
  fetchEurostatHicpEnergy,
  fetchEurostatHicpFood,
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
import { normalizeToMonthlyPeriod } from './fetch-utils.js';

function normalizeToQuarterlyPeriod(raw?: string): string {
  if (!raw) return '2015-Q1';
  const trimmed = raw.trim();
  if (/^\d{4}-Q[1-4]$/i.test(trimmed)) return trimmed.toUpperCase();
  const mMatch = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (mMatch) {
    const q = Math.ceil(Number(mMatch[2]) / 3);
    return `${mMatch[1]}-Q${q}`;
  }
  const yMatch = /^(\d{4})/.exec(trimmed);
  return yMatch ? `${yMatch[1]}-Q1` : '2015-Q1';
}

function normalizeToStartYear(raw?: string): number {
  if (!raw) return 2015;
  const yMatch = /^(\d{4})/.exec(raw.trim());
  const yr = yMatch ? Number(yMatch[1]) : 2015;
  return Number.isFinite(yr) && yr >= 1995 ? yr : 2015;
}

/**
 * Targeted live-fetch dispatcher shared with `@eu-wirtschaft/mcp-server` for on-demand live refresh.
 */
export async function fetchIndicatorLive(
  indicatorId: string,
  options?: { geos?: readonly string[]; fromPeriod?: string }
): Promise<IndicatorDataset | null> {
  const geos = options?.geos && options.geos.length > 0 ? options.geos : undefined;
  const fromMonth = options?.fromPeriod ? normalizeToMonthlyPeriod(options.fromPeriod) : '2015-01';
  const fromQuarter = normalizeToQuarterlyPeriod(options?.fromPeriod);
  const fromYear = normalizeToStartYear(options?.fromPeriod);

  switch (indicatorId) {
    case 'hicp_inflation':
      return fetchEurostatHicp(geos, fromMonth);
    case 'hicp_core':
      return fetchEurostatHicpCore(geos, fromMonth);
    case 'hicp_energy':
      return fetchEurostatHicpEnergy(geos, fromMonth);
    case 'hicp_food':
      return fetchEurostatHicpFood(geos, fromMonth);
    case 'hicp_services':
      return fetchEurostatHicpServices(geos, fromMonth);
    case 'gdp_growth_q':
      return fetchEurostatGdpQuarterly(geos, fromQuarter);
    case 'unemployment_m':
      return fetchEurostatUnemployment(geos, fromMonth);
    case 'ecb_dfr':
      return fetchEcbDepositRate(fromMonth);
    case 'ecb_mrr':
      return fetchEcbMroRate(fromMonth);
    case 'eur_usd':
      return fetchEcbEurUsd(fromMonth);
    case 'gov_bond_10y':
      return fetchEcbSovereignYields10y(geos, fromMonth);
    case 'de_mortgage_10y':
      return fetchBundesbankMortgage10y(fromMonth);
    case 'de_bund_10y':
      return fetchBundesbankBund10y(fromMonth);
    case 'ameco_gdp_growth':
      return fetchAmecoGdpGrowth(geos, fromYear);
    case 'ameco_unemployment':
      return fetchAmecoUnemployment(geos, fromYear);
    case 'ameco_debt_gdp':
      return fetchAmecoDebtGdp(geos, fromYear);
    case 'ameco_fiscal_balance':
      return fetchAmecoFiscalBalance(geos, fromYear);
    case 'oecd_cli':
      return fetchOecdCli(geos, fromMonth);
    case 'destatis_cpi_energy':
      return fetchDestatisCpiDetail();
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
