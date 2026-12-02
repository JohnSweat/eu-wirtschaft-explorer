#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { HybridDataStore } from './data-store.js';
import { registerEuWirtschaftCapabilities } from './tools.js';

async function main(): Promise<void> {
  const server = new McpServer({
    name: 'eu-wirtschaft-explorer',
    version: '0.1.0',
  });

  const store = new HybridDataStore();
  registerEuWirtschaftCapabilities(server, store);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[eu-wirtschaft-mcp] Fatal error:', err);
  process.exit(1);
});
