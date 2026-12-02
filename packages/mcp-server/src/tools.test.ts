import { describe, expect, it } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { HybridDataStore } from './data-store.js';
import { registerEuWirtschaftCapabilities } from './tools.js';

describe('@eu-wirtschaft/mcp-server', () => {
  it('registers all expected tools, resources, and prompts and generates workbench deep-links', async () => {
    const server = new McpServer({ name: 'test-eu-wirtschaft', version: '0.1.0' });
    const store = new HybridDataStore('/non-existent-dir');
    registerEuWirtschaftCapabilities(server, store);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test-client', version: '0.1.0' });

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const tools = await client.listTools();
    const toolNames = tools.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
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

    const listRes = await client.callTool({
      name: 'list_indicators',
      arguments: { wave: 1, lang: 'de' },
    });
    const listText = (listRes.content as Array<{ text: string }>)[0].text;
    const parsedList = JSON.parse(listText) as { count: number };
    expect(parsedList.count).toBeGreaterThanOrEqual(14);

    const linkRes = await client.callTool({
      name: 'build_workbench_link',
      arguments: {
        tab: 'compare',
        indicator: 'hicp_inflation',
        overlay: 'ecb_dfr',
        geos: ['AT', 'DE', 'ES'],
        fromYear: '2021',
        lang: 'de',
      },
    });
    const linkJson = JSON.parse(
      (linkRes.content as Array<{ text: string }>)[0].text
    ) as { url: string };
    expect(linkJson.url).toContain('indicator=hicp_inflation');
    expect(linkJson.url).toContain('overlay=ecb_dfr');
    expect(linkJson.url).toContain('geo=AT%2CDE%2CES');

    await client.close();
    await server.close();
  });
});
