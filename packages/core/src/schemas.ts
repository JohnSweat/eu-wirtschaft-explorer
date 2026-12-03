import { z } from 'zod';
import { BilingualTextSchema, LocaleSchema } from './i18n.js';
import { PeriodSchema } from './period.js';

export const DataSourceIdSchema = z.enum([
  'eurostat',
  'ecb',
  'ameco',
  'bundesbank',
  'eu_vocabularies',
  'oecd',
  'destatis',
]);
export type DataSourceId = z.infer<typeof DataSourceIdSchema>;

export const IndicatorCategorySchema = z.enum([
  'prices_rates',
  'growth_labor',
  'forecasts_fiscal',
  'markets_germany',
  'regions',
]);
export type IndicatorCategory = z.infer<typeof IndicatorCategorySchema>;

export const FrequencySchema = z.enum(['M', 'Q', 'A']);
export type Frequency = z.infer<typeof FrequencySchema>;

export const UnitTypeSchema = z.enum([
  'pct',
  'pct_gdp',
  'eur_hab',
  'usd_per_eur',
  'index',
]);
export type UnitType = z.infer<typeof UnitTypeSchema>;

export const GeoKeySchema = z.string().regex(/^[A-Z0-9_]{2,8}$/);
export const SafeLabelSchema = z
  .string()
  .min(1)
  .max(140)
  .refine((s) => !/[<>]/.test(s), 'Label must not contain HTML angle brackets');

export const ReferenceLineSchema = z.object({
  value: z.number(),
  label: BilingualTextSchema,
  tone: z.enum(['target', 'warning', 'neutral']).default('neutral'),
});
export type ReferenceLine = z.infer<typeof ReferenceLineSchema>;

export const IndicatorDefinitionSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/),
  source: DataSourceIdSchema,
  wave: z.union([z.literal(1), z.literal(2)]),
  category: IndicatorCategorySchema,
  frequency: FrequencySchema,
  unit: UnitTypeSchema,
  unitLabel: BilingualTextSchema,
  datasetCode: z.string(),
  apiEndpointHint: z.string(),
  sourceUrl: z.string().url(),
  isRegional: z.boolean().default(false),
  isForecastCapable: z.boolean().default(false),
  isOverlayFriendly: z.boolean().default(true),
  higherIsBetter: z.boolean().nullable().default(null),
  /** Optional policy target value (e.g. 2.0 for HICP & Core HICP ECB target) */
  targetValue: z.number().optional(),
  defaultGeo: z.array(z.string()),
  title: BilingualTextSchema,
  shortTitle: BilingualTextSchema,
  shortExplanation: BilingualTextSchema,
  whyItMatters: BilingualTextSchema,
  howToRead: BilingualTextSchema,
  referenceLines: z.array(ReferenceLineSchema).default([]),
  glossaryIds: z.array(z.string()).default([]),
  requiresSecret: z.string().optional(),
});
export type IndicatorDefinition = z.infer<typeof IndicatorDefinitionSchema>;

export const DataPointSchema = z.object({
  period: PeriodSchema,
  value: z.number().finite(),
  isForecast: z.boolean().optional(),
  /** Optional upstream status flag (e.g. 'e' = Flash/estimated, 'p' = provisional) */
  status: z.string().max(16).optional(),
});
export type DataPoint = z.infer<typeof DataPointSchema>;

export const IndicatorDatasetSchema = z.object({
  indicatorId: z.string().regex(/^[a-z0-9_]+$/),
  source: DataSourceIdSchema,
  datasetCode: z.string(),
  frequency: FrequencySchema,
  unit: UnitTypeSchema,
  fetchedAt: z.string(),
  sourceUpdatedAt: z.string().optional(),
  forecastStartPeriod: PeriodSchema.optional(),
  series: z.record(GeoKeySchema, z.array(DataPointSchema)),
});
export type IndicatorDataset = z.infer<typeof IndicatorDatasetSchema>;

export const RegionalObservationSchema = z.object({
  nutsId: GeoKeySchema,
  countryCode: GeoKeySchema,
  name: SafeLabelSchema,
  period: PeriodSchema,
  value: z.number().finite(),
  history: z.array(DataPointSchema).default([]),
});
export type RegionalObservation = z.infer<typeof RegionalObservationSchema>;

export const RegionalDatasetSchema = z.object({
  indicatorId: z.string().regex(/^[a-z0-9_]+$/),
  source: DataSourceIdSchema,
  datasetCode: z.string(),
  unit: UnitTypeSchema,
  fetchedAt: z.string(),
  latestPeriod: PeriodSchema,
  regions: z.array(RegionalObservationSchema),
});
export type RegionalDataset = z.infer<typeof RegionalDatasetSchema>;

export const SourceStatusSchema = z.object({
  source: DataSourceIdSchema,
  wave: z.union([z.literal(1), z.literal(2)]),
  status: z.enum(['active', 'optional_secret', 'planned', 'error', 'stale', 'unknown']),
  indicatorCount: z.number().int().min(0),
  lastFetchedAt: z.string().optional(),
  note: BilingualTextSchema.optional(),
});
export type SourceStatus = z.infer<typeof SourceStatusSchema>;

export const DataManifestSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  generatedAt: z.string(),
  basePagesUrl: z.string().url(),
  datasets: z.record(
    z.string(),
    z.object({
      file: z.string(),
      kind: z.enum(['timeseries', 'regional']),
      source: DataSourceIdSchema,
      fetchedAt: z.string(),
      latestPeriod: PeriodSchema.nullable(),
      geoCount: z.number().int().min(0),
      pointCount: z.number().int().min(0),
    })
  ),
  sources: z.array(SourceStatusSchema),
});
export type DataManifest = z.infer<typeof DataManifestSchema>;

export const WorkbenchTabSchema = z.enum([
  'overview',
  'compare',
  'map',
  'forecasts',
  'germany',
]);
export type WorkbenchTab = z.infer<typeof WorkbenchTabSchema>;

export const GermanyFocusSchema = z.enum(['rates', 'drivers']);
export type GermanyFocus = z.infer<typeof GermanyFocusSchema>;

export const WorkbenchStateSchema = z.object({
  tab: WorkbenchTabSchema.default('overview'),
  indicator: z.string().default('hicp_inflation'),
  overlay: z.string().nullable().default('ecb_dfr'),
  geo: z.array(z.string()).default(['AT', 'DE', 'ES', 'EA21']),
  from: PeriodSchema.default('2021'),
  /** Dedicated forecast indicator so ForecastsTab never clobbers CompareTab's indicator */
  fcIndicator: z.string().default('ameco_gdp_growth'),
  /** Dedicated panel focus for GermanyMarketsTab so tab clicks never overwrite CompareTab's indicator */
  deFocus: GermanyFocusSchema.default('rates'),
  mapMode: z.enum(['eu27', 'nuts2']).default('eu27'),
  mapIndicator: z.string().default('hicp_inflation'),
  mapCountry: z.string().default('ALL'),
  lang: LocaleSchema.default('de'),
});
export type WorkbenchState = z.infer<typeof WorkbenchStateSchema>;
