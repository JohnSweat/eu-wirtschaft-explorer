import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  DATA_SOURCES,
  EURO_AREA_CODE,
  GLOSSARY_ENTRIES,
  LocaleSchema,
  PeriodSchema,
  normalizeGeoCode,
} from '@eu-wirtschaft/core';
import type { HybridDataStore } from '../data-store.js';
import { compactJson } from './helpers.js';

function sanitizePromptCountries(raw: string): string {
  const cleaned = raw
    .split(',')
    .map((c) => normalizeGeoCode(c))
    .filter((c) => /^[A-Z0-9_]{2,8}$/.test(c));
  return cleaned.length > 0 ? Array.from(new Set(cleaned)).join(',') : `AT,DE,ES,${EURO_AREA_CODE}`;
}

function sanitizePromptCountry(raw: string): string {
  const code = normalizeGeoCode(raw);
  return /^[A-Z0-9_]{2,8}$/.test(code) ? code : 'DE';
}

export function registerResourcesAndPrompts(
  server: McpServer,
  store: HybridDataStore
): void {
  // =========================================================================
  // RESOURCES (MCP-08, MCP-12)
  // =========================================================================

  server.registerResource(
    'eu-glossary',
    'eu://glossary',
    {
      title: 'EU Economics & Open Data Glossary',
      description: 'Bilingual (DE/EN) plain-language economics & EU Open Data glossary.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: compactJson(GLOSSARY_ENTRIES),
        },
      ],
    })
  );

  server.registerResource(
    'eu-sources',
    'eu://sources',
    {
      title: 'EU & OECD Open Data Sources Status',
      description:
        'Metadata and live snapshot status for all 7 EU & OECD Open Data sources (returns status "unknown" when no local manifest exists).',
      mimeType: 'application/json',
    },
    async (uri) => {
      const manifest = await store.loadManifest();
      const statusMap = new Map(manifest?.sources.map((s) => [s.source, s]) ?? []);
      const enriched = DATA_SOURCES.map((src) => {
        const live = statusMap.get(src.id);
        return {
          ...src,
          status: live?.status ?? (manifest ? 'unknown' : 'unknown'),
          indicatorCount: live?.indicatorCount ?? 0,
          ...(live?.lastFetchedAt ? { lastFetchedAt: live.lastFetchedAt } : {}),
          ...(live?.note ? { note: live.note } : {}),
        };
      });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: compactJson(enriched),
          },
        ],
      };
    }
  );

  server.registerResource(
    'eu-manifest',
    'eu://manifest',
    {
      title: 'Data Snapshot Freshness Manifest',
      description:
        'Snapshot freshness manifest showing dataset timestamps, coverage, and latest periods.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const manifest = await store.loadManifest();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: compactJson(manifest ?? { status: 'no_local_snapshot_found' }),
          },
        ],
      };
    }
  );

  // =========================================================================
  // PROMPTS (Bilingual DE/EN + strict argument validation, MCP-09, MCP-12)
  // =========================================================================

  server.registerPrompt(
    'inflation_rate_check',
    {
      title: 'Inflation & Real Interest Rate Check',
      description:
        'Compare HICP inflation, ECB Deposit Facility Rate, and resulting ex-post real interest rates for Eurozone countries since a start period.',
      argsSchema: {
        countries: z
          .string()
          .default(`AT,DE,ES,${EURO_AREA_CODE}`)
          .describe('Comma-separated ISO-2 codes'),
        fromYear: PeriodSchema.default('2021').describe('Start year/period (YYYY, YYYY-MM, or YYYY-Q#)'),
        lang: LocaleSchema.default('de').describe('Prompt language (de or en)'),
      },
    },
    ({ countries, fromYear, lang }) => {
      const safeCountries = sanitizePromptCountries(countries);
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                lang === 'en'
                  ? `Compare HICP inflation (hicp_inflation) for ${safeCountries} since ${fromYear} against the ECB Deposit Facility Rate (ecb_dfr). Use compare_countries and compute_macro_stats (mode: "real_rate" for Euro Area members only), explain the findings in plain English, and include the clickable Workbench URL from build_workbench_link.`
                  : `Vergleiche die HVPI-Inflation (hicp_inflation) für ${safeCountries} seit ${fromYear} mit dem EZB-Leitzins (ecb_dfr). Nutze compare_countries und compute_macro_stats (mode: "real_rate" für Euroraum-Mitglieder), erkläre die Ergebnisse leicht verständlich ohne Fachjargon und liefere am Ende den klickbaren Workbench-Deep-Link aus build_workbench_link.`,
            },
          },
        ],
      };
    }
  );

  server.registerPrompt(
    'country_macro_briefing',
    {
      title: 'EU Country Macro Briefing',
      description:
        'Generate a concise, plain-language macroeconomic briefing for an EU country across inflation, GDP, unemployment, and EU Commission AMECO forecasts through 2028.',
      argsSchema: {
        country: z.string().default('DE').describe('ISO-2 country code, e.g. DE, AT, ES, FR'),
        lang: LocaleSchema.default('de').describe('Prompt language (de or en)'),
      },
    },
    ({ country, lang }) => {
      const safeCountry = sanitizePromptCountry(country);
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                lang === 'en'
                  ? `Create a concise, plain-language macro briefing for ${safeCountry} compared with the Euro Area (${EURO_AREA_CODE}). Query inflation (hicp_inflation), real GDP growth (gdp_growth_q), unemployment (unemployment_m), EU Commission forecasts through 2028 (ameco_gdp_growth), and run compute_macro_stats (mode: "maastricht_check"), finishing with a clickable Workbench link.`
                  : `Erstelle ein kompaktes, leicht verständliches Makro-Briefing für ${safeCountry} im Vergleich zur Eurozone (${EURO_AREA_CODE}). Frage dazu Inflation (hicp_inflation), BIP-Wachstum (gdp_growth_q), Arbeitslosigkeit (unemployment_m), EU-Prognosen bis 2028 (ameco_gdp_growth) sowie den Maastricht-Check (compute_macro_stats mode: "maastricht_check") ab und füge einen klickbaren Workbench-Link hinzu.`,
            },
          },
        ],
      };
    }
  );

  server.registerPrompt(
    'de_mortgage_vs_ecb',
    {
      title: 'German Mortgage Rates vs. Bund & ECB',
      description:
        'Analyze how ECB policy rates and 10-year German Bund yields transmit to German >10-year residential mortgage rates.',
      argsSchema: {
        fromYear: PeriodSchema.default('2019').describe('Start year/period'),
        lang: LocaleSchema.default('de').describe('Prompt language (de or en)'),
      },
    },
    ({ fromYear, lang }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              lang === 'en'
                ? `Analyze for Germany since ${fromYear} how strongly German >10Y mortgage rates (de_mortgage_10y) co-move with 10-year Bund yields (de_bund_10y) versus the ECB Deposit Rate (ecb_dfr). Compute both correlations (including changesPearsonR) via compute_macro_stats (mode: "correlation"), explain the transmission mechanism clearly, and provide a Workbench link (tab: "germany", fromYear: "${fromYear}").`
                : `Untersuche für Deutschland seit ${fromYear}, wie stark deutsche Bauzinsen (de_mortgage_10y) mit der 10-Jahres-Bundesanleihe (de_bund_10y) im Vergleich zum EZB-Leitzins (ecb_dfr) zusammenhängen. Berechne beide Korrelationen inkl. Monatsänderungen (changesPearsonR) via compute_macro_stats (mode: "correlation"), erkläre den Unterschied laienverständlich und erzeuge den passenden Workbench-Link (tab: "germany", fromYear: "${fromYear}").`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'global_leading_indicators',
    {
      title: 'Global OECD Leading Indicators (CLI)',
      description:
        'Compare OECD Composite Leading Indicators (CLI) for Major 4 European economies against US, UK, Japan, China, and G7.',
      argsSchema: {
        fromYear: PeriodSchema.default('2019').describe('Start year/period'),
        lang: LocaleSchema.default('de').describe('Prompt language (de or en)'),
      },
    },
    ({ fromYear, lang }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              lang === 'en'
                ? `Compare the OECD Composite Leading Indicator (oecd_cli) since ${fromYear} for DE, FR, IT, ES, US, GB, JP, CN, and G7 via compare_countries. Explain clearly which economies sit above the 100 long-term trend and where momentum is turning, and provide a clickable Workbench link (indicator: "oecd_cli").`
                : `Vergleiche den OECD-Konjunkturfrühindikator (oecd_cli) seit ${fromYear} für DE, FR, IT, ES, US, GB, JP, CN und G7 via compare_countries. Erkläre verständlich, welche Regionen über der Trendlinie von 100 liegen und wohin die Konjunktur dreht, und liefere einen klickbaren Workbench-Link (indicator: "oecd_cli").`,
          },
        },
      ],
    })
  );
}
