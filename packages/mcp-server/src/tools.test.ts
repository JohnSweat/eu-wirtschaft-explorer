import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { HybridDataStore, type LiveDataFetcher } from './data-store.js';
import { registerEuWirtschaftCapabilities } from './tools.js';
import { createHermeticFixtureDir } from './__fixtures__/fixtures.js';

const NOOP_LIVE_FETCHER: LiveDataFetcher = {
  fetchIndicatorLive: async () => null,
  fetchRegionalLive: async () => null,
};

async function createConnectedClient(dataDir: string, liveFetcher = NOOP_LIVE_FETCHER) {
  const server = new McpServer({ name: 'test-eu-wirtschaft', version: '0.2.0' });
  const store = new HybridDataStore(dataDir, liveFetcher);
  registerEuWirtschaftCapabilities(server, store);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '0.2.0' });

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

describe('@eu-wirtschaft/mcp-server (hermetic offline suite)', () => {
  let fixtureDir: string;

  beforeAll(async () => {
    fixtureDir = await createHermeticFixtureDir();
  });

  afterAll(async () => {
    await rm(fixtureDir, { recursive: true, force: true });
  });

  it('registers all tools with readOnly annotations, resources, and bilingual prompts (MCP-09, MCP-12)', async () => {
    const { client, close } = await createConnectedClient(fixtureDir);
    try {
      const tools = await client.listTools();
      expect(tools.tools.map((t) => t.name).sort()).toEqual([
        'build_workbench_link',
        'compare_countries',
        'compute_macro_stats',
        'list_indicators',
        'query_series',
      ]);
      for (const tool of tools.tools) {
        expect(tool.annotations?.readOnlyHint).toBe(true);
        expect(tool.annotations?.destructiveHint).toBe(false);
      }

      const resources = await client.listResources();
      expect(resources.resources.map((r) => r.uri).sort()).toEqual([
        'eu://glossary',
        'eu://manifest',
        'eu://sources',
      ]);

      const prompts = await client.listPrompts();
      expect(prompts.prompts.map((p) => p.name).sort()).toEqual([
        'country_macro_briefing',
        'de_mortgage_vs_ecb',
        'global_leading_indicators',
        'inflation_rate_check',
      ]);

      // Bilingual prompt support (EN + DE)
      const enPrompt = await client.getPrompt({
        name: 'global_leading_indicators',
        arguments: { fromYear: '2020', lang: 'en' },
      });
      expect(JSON.stringify(enPrompt.messages)).toContain('OECD Composite Leading Indicator');
      expect(JSON.stringify(enPrompt.messages)).toContain('2020');

      const linkRes = await client.callTool({
        name: 'build_workbench_link',
        arguments: {
          tab: 'map',
          mapMode: 'nuts2',
          mapIndicator: 'nuts2_gdp_per_capita',
          mapCountry: 'DE',
          lang: 'de',
        },
      });
      const linkJson = JSON.parse((linkRes.content as Array<{ text: string }>)[0].text) as {
        url: string;
      };
      expect(linkJson.url).toContain('mapMode=nuts2');
      expect(linkJson.url).toContain('mapCountry=DE');
    } finally {
      await close();
    }
  });

  it('returns compact JSON, truncates long series cleanly, supports toPeriod, full fromPeriod, and geos:["ALL"] (MCP-01, MCP-03, MCP-04, MCP-10)', async () => {
    const { client, close } = await createConnectedClient(fixtureDir);
    try {
      const res = await client.callTool({
        name: 'query_series',
        arguments: {
          indicatorId: 'hicp_inflation',
          geos: ['DE'],
          fromPeriod: '2022-06',
          toPeriod: '2025-12',
          maxPointsPerGeo: 12,
        },
      });
      expect(res.isError).not.toBe(true);
      const rawText = (res.content as Array<{ text: string }>)[0].text;
      // Compact JSON has no pretty-print indentation
      expect(rawText).not.toContain('\n  ');
      const json = JSON.parse(rawText) as {
        truncated: boolean;
        sources: Array<{ indicatorId: string; origin: string; fetchedAt: string }>;
        series: { DE: { totalPoints: number; truncated: boolean; points: Array<{ period: string }> } };
        workbenchUrl: string;
      };
      expect(json.truncated).toBe(true);
      expect(json.series.DE.truncated).toBe(true);
      expect(json.series.DE.points).toHaveLength(12);
      expect(json.series.DE.points[json.series.DE.points.length - 1].period).toBe('2025-12');
      expect(json.workbenchUrl).toContain('from=2022-06'); // Full period preserved (MCP-04)!
      expect(json.sources[0].indicatorId).toBe('hicp_inflation');

      // Regional geos: ['ALL'] returns all regions (MCP-10)
      const allRegRes = await client.callTool({
        name: 'query_series',
        arguments: { indicatorId: 'nuts2_gdp_per_capita', geos: ['ALL'] },
      });
      expect(allRegRes.isError).not.toBe(true);
      const allRegJson = JSON.parse((allRegRes.content as Array<{ text: string }>)[0].text) as {
        totalMatched: number;
      };
      expect(allRegJson.totalMatched).toBe(4);
    } finally {
      await close();
    }
  });

  it('rejects non-Eurozone real_rate (PL), excludes pre-accession HR months, and returns level + Δ correlation (CALC-01, CALC-03, MCP-02)', async () => {
    const { client, close } = await createConnectedClient(fixtureDir);
    try {
      const plReal = await client.callTool({
        name: 'compute_macro_stats',
        arguments: { mode: 'real_rate', geo: 'PL', fromPeriod: '2022' },
      });
      expect(plReal.isError).toBe(true);
      expect((plReal.content as Array<{ text: string }>)[0].text).toContain('Euro Area');

      const hrReal = await client.callTool({
        name: 'compute_macro_stats',
        arguments: { mode: 'real_rate', geo: 'HR', fromPeriod: '2022' },
      });
      expect(hrReal.isError).not.toBe(true);
      const hrJson = JSON.parse((hrReal.content as Array<{ text: string }>)[0].text) as {
        recentPoints: Array<{ period: string }>;
        stance: { band: string };
        sources: unknown[];
      };
      expect(hrJson.recentPoints.every((p) => p.period >= '2023-01')).toBe(true);
      expect(hrJson.stance.band).toBeTruthy();
      expect(hrJson.sources).toHaveLength(2);

      const corrRes = await client.callTool({
        name: 'compute_macro_stats',
        arguments: {
          mode: 'correlation',
          geo: 'DE',
          indicatorA: 'de_mortgage_10y',
          indicatorB: 'de_bund_10y',
          fromPeriod: '2024',
        },
      });
      expect(corrRes.isError).not.toBe(true);
      const corrJson = JSON.parse((corrRes.content as Array<{ text: string }>)[0].text) as {
        correlation: { pearsonR: number; changesPearsonR: number | null };
        disclaimer: string;
      };
      expect(corrJson.correlation.pearsonR).toBeGreaterThan(0.9);
      expect(corrJson.correlation.changesPearsonR).toBeGreaterThan(0.9);
      expect(corrJson.disclaimer).toContain('Kausalität');
    } finally {
      await close();
    }
  });

  it('guards path traversal, invalid geos/overlays, Maastricht aggregate flag, and live retry deduplication (SEC-05, MCP-07, MCP-08)', async () => {
    const liveSpy = vi.fn().mockRejectedValue(new Error('Simulated 503'));
    const { client, close } = await createConnectedClient(fixtureDir, {
      fetchIndicatorLive: liveSpy,
      fetchRegionalLive: async () => null,
    });
    try {
      const traversal = await client.callTool({
        name: 'compute_macro_stats',
        arguments: {
          mode: 'correlation',
          geo: 'DE',
          indicatorA: '../../package',
          indicatorB: 'de_bund_10y',
        },
      });
      expect(traversal.isError).toBe(true);

      // live: true on missing snapshot calls liveFetcher ONCE (no double attempt, SEC-05)
      liveSpy.mockClear();
      const destatisLive = await client.callTool({
        name: 'query_series',
        arguments: { indicatorId: 'destatis_cpi', live: true },
      });
      expect(destatisLive.isError).toBe(true);
      expect(liveSpy).toHaveBeenCalledTimes(1);
      expect((destatisLive.content as Array<{ text: string }>)[0].text).toContain('DESTATIS_API_TOKEN');

      // Maastricht aggregate flag on EA21 & fcIndicator deep link
      const eaMaastricht = await client.callTool({
        name: 'compute_macro_stats',
        arguments: { mode: 'maastricht_check', geo: 'EA21' },
      });
      const eaJson = JSON.parse((eaMaastricht.content as Array<{ text: string }>)[0].text) as {
        isAggregate: boolean;
        aggregateNote: string;
        workbenchUrl: string;
      };
      expect(eaJson.isAggregate).toBe(true);
      expect(eaJson.aggregateNote).toContain('Art.-126');
      expect(eaJson.workbenchUrl).toContain('fc=ameco_debt_gdp');

      // Auto tab resolution in build_workbench_link (MCP-07)
      const autoLink = await client.callTool({
        name: 'build_workbench_link',
        arguments: { indicator: 'ameco_debt_gdp', fromYear: '2018' },
      });
      const autoUrl = (JSON.parse((autoLink.content as Array<{ text: string }>)[0].text) as { url: string }).url;
      expect(autoUrl).toContain('tab=forecasts');
      expect(autoUrl).toContain('fc=ameco_debt_gdp');

      // compare_countries returns unit, frequency, commonLatestPeriod, and sources (MCP-11)
      const cmp = await client.callTool({
        name: 'compare_countries',
        arguments: { indicatorId: 'oecd_cli', geos: ['DE', 'US', 'G7'], fromPeriod: '2022' },
      });
      const cmpJson = JSON.parse((cmp.content as Array<{ text: string }>)[0].text) as {
        unit: string;
        frequency: string;
        commonLatestPeriod: string;
        sources: unknown[];
      };
      expect(cmpJson.unit).toBe('index');
      expect(cmpJson.frequency).toBe('M');
      expect(cmpJson.commonLatestPeriod).toBeTruthy();
      expect(cmpJson.sources).toHaveLength(1);
    } finally {
      await close();
    }

    // eu://sources returns status: 'unknown' when manifest is missing (MCP-08)
    const emptyDir = await mkdtemp(path.join(os.tmpdir(), 'eu-wirtschaft-empty-'));
    const { client: emptyClient, close: closeEmpty } = await createConnectedClient(emptyDir);
    try {
      const srcRes = await emptyClient.readResource({ uri: 'eu://sources' });
      const srcJson = JSON.parse((srcRes.contents[0] as { text: string }).text) as Array<{
        id: string;
        status: string;
      }>;
      expect(srcJson.every((s) => s.status === 'unknown')).toBe(true);
    } finally {
      await closeEmpty();
      await rm(emptyDir, { recursive: true, force: true });
    }
  });
});
