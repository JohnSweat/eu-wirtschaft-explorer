import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { HybridDataStore } from './data-store.js';
import { registerEuWirtschaftCapabilities } from './tools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_DIR = path.resolve(__dirname, '../../../apps/web/public/data');

async function createConnectedClient(dataDir = SNAPSHOT_DIR) {
  const server = new McpServer({ name: 'test-eu-wirtschaft', version: '0.1.0' });
  const store = new HybridDataStore(dataDir);
  registerEuWirtschaftCapabilities(server, store);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '0.1.0' });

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

describe('@eu-wirtschaft/mcp-server', () => {
  it('registers all tools, resources, and prompts and generates mapCountry deep-links', async () => {
    const { client, close } = await createConnectedClient();
    try {
      const tools = await client.listTools();
      expect(tools.tools.map((t) => t.name).sort()).toEqual([
        'build_workbench_link',
        'compare_countries',
        'compute_macro_stats',
        'list_indicators',
        'query_series',
      ]);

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
        'inflation_rate_check',
      ]);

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
      const linkJson = JSON.parse(
        (linkRes.content as Array<{ text: string }>)[0].text
      ) as { url: string };
      expect(linkJson.url).toContain('mapMode=nuts2');
      expect(linkJson.url).toContain('mapCountry=DE');
    } finally {
      await close();
    }
  });

  it('rejects path-traversal indicator IDs, invalid geos, and invalid overlays cleanly', async () => {
    const { client, close } = await createConnectedClient();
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

      const badGeo = await client.callTool({
        name: 'query_series',
        arguments: { indicatorId: 'hicp_inflation', geos: ['ZZ'] },
      });
      expect(badGeo.isError).toBe(true);

      const badOverlay = await client.callTool({
        name: 'compare_countries',
        arguments: {
          indicatorId: 'hicp_inflation',
          overlayIndicatorId: 'nuts2_gdp_per_capita',
          geos: ['DE'],
        },
      });
      expect(badOverlay.isError).toBe(true);

      const badMaastricht = await client.callTool({
        name: 'compute_macro_stats',
        arguments: { mode: 'maastricht_check', geo: 'XX' },
      });
      expect(badMaastricht.isError).toBe(true);

      const mismatchedCorr = await client.callTool({
        name: 'compute_macro_stats',
        arguments: {
          mode: 'correlation',
          geo: 'AT',
          indicatorA: 'de_mortgage_10y',
          indicatorB: 'hicp_inflation',
        },
      });
      expect(mismatchedCorr.isError).toBe(true);
    } finally {
      await close();
    }
  });

  it('supports NUTS-2 ID filtering, Q-vs-M correlation, and deduplicated Maastricht actual+forecast output', async () => {
    const { client, close } = await createConnectedClient();
    try {
      const nuts2Res = await client.callTool({
        name: 'query_series',
        arguments: { indicatorId: 'nuts2_gdp_per_capita', geos: ['DE21'] },
      });
      expect(nuts2Res.isError).not.toBe(true);
      const nuts2Json = JSON.parse(
        (nuts2Res.content as Array<{ text: string }>)[0].text
      ) as { totalMatched: number; regions: Array<{ nutsId: string }> };
      expect(nuts2Json.totalMatched).toBe(1);
      expect(nuts2Json.regions[0].nutsId).toBe('DE21');

      const qmRes = await client.callTool({
        name: 'compute_macro_stats',
        arguments: {
          mode: 'correlation',
          geo: 'DE',
          indicatorA: 'gdp_growth_q',
          indicatorB: 'hicp_inflation',
          fromPeriod: '2021',
        },
      });
      expect(qmRes.isError).not.toBe(true);
      const qmJson = JSON.parse(
        (qmRes.content as Array<{ text: string }>)[0].text
      ) as { correlation: { alignment: string; overlapCount: number } | null };
      expect(qmJson.correlation).not.toBeNull();
      expect(qmJson.correlation!.alignment).toBe('monthly_to_quarterly');

      const mRes = await client.callTool({
        name: 'compute_macro_stats',
        arguments: { mode: 'maastricht_check', geo: 'DE' },
      });
      expect(mRes.isError).not.toBe(true);
      const mJson = JSON.parse(
        (mRes.content as Array<{ text: string }>)[0].text
      ) as {
        latestActualDebt: { period: string } | null;
        projectedDebt: { period: string } | null;
        workbenchUrl: string;
      };
      expect(mJson.latestActualDebt?.period).toBe('2025');
      expect(mJson.projectedDebt?.period).toBe('2028');
      expect(mJson.workbenchUrl).not.toContain('DE%2CDE');
    } finally {
      await close();
    }
  });
});
