import type { IndicatorDefinition } from '@eu-wirtschaft/core';

export const READONLY_LOCAL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

export const READONLY_LIVE_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

export function dedupe(items: readonly string[]): string[] {
  return Array.from(new Set(items));
}

/** Compact single-line JSON saves ~45% LLM context tokens vs pretty-printed 2-space JSON (MCP-01) */
export function compactJson(payload: unknown): string {
  return JSON.stringify(payload);
}

export function textResult(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: compactJson(payload) }],
  };
}

export function errorResult(message: string) {
  return {
    isError: true,
    content: [{ type: 'text' as const, text: message }],
  };
}

export function formatDatasetUnavailable(def: IndicatorDefinition): string {
  if (def.requiresSecret) {
    return `Dataset "${def.id}" requires the optional free API secret ${def.requiresSecret} (not configured in this environment or snapshot). Set ${def.requiresSecret} and run "pnpm pipeline:fetch", or query key-free live alternatives such as hicp_inflation, hicp_core, hicp_energy, hicp_food, hicp_neig, or hicp_services.`;
  }
  return `Dataset "${def.id}" could not be loaded (source: ${def.source}).`;
}
