import type { BilingualText, Locale } from './i18n.js';
import { normalizeToMonthlyPeriod } from './period.js';

export interface GeoEntity {
  code: string; // Canonical ISO-2 or aggregate ('DE', 'GR', 'RO', 'EA21', 'EU27', 'US', 'G7')
  eurostatCode: string; // e.g. 'EL', 'EU27_2020', 'EA21'
  ecbCode: string; // e.g. 'GR', 'U2'
  amecoCode: string; // e.g. 'DEU', 'GRC', 'ROM', 'EA21', 'EU27', 'USA'
  giscoCode?: string; // GISCO NUTS-0 CNTR_CODE ('EL' for Greece)
  isAggregate: boolean;
  inEurozone: boolean;
  /** Month (YYYY-MM) when the member adopted the Euro (used to guard ECB real-rate attribution) */
  eurozoneJoined?: string;
  isInternationalBenchmark?: boolean;
  name: BilingualText;
}

export const EURO_AREA_CODE = 'EA21';

export const GEO_ENTITIES: readonly GeoEntity[] = [
  { code: 'EA21', eurostatCode: 'EA21', ecbCode: 'U2', amecoCode: 'EA21', isAggregate: true, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Eurozone (EA21)', en: 'Euro Area (EA21)' } },
  { code: 'EU27', eurostatCode: 'EU27_2020', ecbCode: 'B6', amecoCode: 'EU27', isAggregate: true, inEurozone: false, name: { de: 'EU-27 Gesamt', en: 'EU-27 Total' } },
  { code: 'DE', eurostatCode: 'DE', ecbCode: 'DE', amecoCode: 'DEU', giscoCode: 'DE', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Deutschland', en: 'Germany' } },
  { code: 'AT', eurostatCode: 'AT', ecbCode: 'AT', amecoCode: 'AUT', giscoCode: 'AT', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Österreich', en: 'Austria' } },
  { code: 'FR', eurostatCode: 'FR', ecbCode: 'FR', amecoCode: 'FRA', giscoCode: 'FR', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Frankreich', en: 'France' } },
  { code: 'ES', eurostatCode: 'ES', ecbCode: 'ES', amecoCode: 'ESP', giscoCode: 'ES', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Spanien', en: 'Spain' } },
  { code: 'IT', eurostatCode: 'IT', ecbCode: 'IT', amecoCode: 'ITA', giscoCode: 'IT', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Italien', en: 'Italy' } },
  { code: 'NL', eurostatCode: 'NL', ecbCode: 'NL', amecoCode: 'NLD', giscoCode: 'NL', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Niederlande', en: 'Netherlands' } },
  { code: 'PL', eurostatCode: 'PL', ecbCode: 'PL', amecoCode: 'POL', giscoCode: 'PL', isAggregate: false, inEurozone: false, name: { de: 'Polen', en: 'Poland' } },
  { code: 'BE', eurostatCode: 'BE', ecbCode: 'BE', amecoCode: 'BEL', giscoCode: 'BE', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Belgien', en: 'Belgium' } },
  { code: 'BG', eurostatCode: 'BG', ecbCode: 'BG', amecoCode: 'BGR', giscoCode: 'BG', isAggregate: false, inEurozone: true, eurozoneJoined: '2026-01', name: { de: 'Bulgarien', en: 'Bulgaria' } },
  { code: 'HR', eurostatCode: 'HR', ecbCode: 'HR', amecoCode: 'HRV', giscoCode: 'HR', isAggregate: false, inEurozone: true, eurozoneJoined: '2023-01', name: { de: 'Kroatien', en: 'Croatia' } },
  { code: 'CY', eurostatCode: 'CY', ecbCode: 'CY', amecoCode: 'CYP', giscoCode: 'CY', isAggregate: false, inEurozone: true, eurozoneJoined: '2008-01', name: { de: 'Zypern', en: 'Cyprus' } },
  { code: 'CZ', eurostatCode: 'CZ', ecbCode: 'CZ', amecoCode: 'CZE', giscoCode: 'CZ', isAggregate: false, inEurozone: false, name: { de: 'Tschechien', en: 'Czechia' } },
  { code: 'DK', eurostatCode: 'DK', ecbCode: 'DK', amecoCode: 'DNK', giscoCode: 'DK', isAggregate: false, inEurozone: false, name: { de: 'Dänemark', en: 'Denmark' } },
  { code: 'EE', eurostatCode: 'EE', ecbCode: 'EE', amecoCode: 'EST', giscoCode: 'EE', isAggregate: false, inEurozone: true, eurozoneJoined: '2011-01', name: { de: 'Estland', en: 'Estonia' } },
  { code: 'FI', eurostatCode: 'FI', ecbCode: 'FI', amecoCode: 'FIN', giscoCode: 'FI', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Finnland', en: 'Finland' } },
  { code: 'GR', eurostatCode: 'EL', ecbCode: 'GR', amecoCode: 'GRC', giscoCode: 'EL', isAggregate: false, inEurozone: true, eurozoneJoined: '2001-01', name: { de: 'Griechenland', en: 'Greece' } },
  { code: 'HU', eurostatCode: 'HU', ecbCode: 'HU', amecoCode: 'HUN', giscoCode: 'HU', isAggregate: false, inEurozone: false, name: { de: 'Ungarn', en: 'Hungary' } },
  { code: 'IE', eurostatCode: 'IE', ecbCode: 'IE', amecoCode: 'IRL', giscoCode: 'IE', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Irland', en: 'Ireland' } },
  { code: 'LV', eurostatCode: 'LV', ecbCode: 'LV', amecoCode: 'LVA', giscoCode: 'LV', isAggregate: false, inEurozone: true, eurozoneJoined: '2014-01', name: { de: 'Lettland', en: 'Latvia' } },
  { code: 'LT', eurostatCode: 'LT', ecbCode: 'LT', amecoCode: 'LTU', giscoCode: 'LT', isAggregate: false, inEurozone: true, eurozoneJoined: '2015-01', name: { de: 'Litauen', en: 'Lithuania' } },
  { code: 'LU', eurostatCode: 'LU', ecbCode: 'LU', amecoCode: 'LUX', giscoCode: 'LU', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Luxemburg', en: 'Luxembourg' } },
  { code: 'MT', eurostatCode: 'MT', ecbCode: 'MT', amecoCode: 'MLT', giscoCode: 'MT', isAggregate: false, inEurozone: true, eurozoneJoined: '2008-01', name: { de: 'Malta', en: 'Malta' } },
  { code: 'PT', eurostatCode: 'PT', ecbCode: 'PT', amecoCode: 'PRT', giscoCode: 'PT', isAggregate: false, inEurozone: true, eurozoneJoined: '1999-01', name: { de: 'Portugal', en: 'Portugal' } },
  { code: 'RO', eurostatCode: 'RO', ecbCode: 'RO', amecoCode: 'ROM', giscoCode: 'RO', isAggregate: false, inEurozone: false, name: { de: 'Rumänien', en: 'Romania' } },
  { code: 'SK', eurostatCode: 'SK', ecbCode: 'SK', amecoCode: 'SVK', giscoCode: 'SK', isAggregate: false, inEurozone: true, eurozoneJoined: '2009-01', name: { de: 'Slowakei', en: 'Slovakia' } },
  { code: 'SI', eurostatCode: 'SI', ecbCode: 'SI', amecoCode: 'SVN', giscoCode: 'SI', isAggregate: false, inEurozone: true, eurozoneJoined: '2007-01', name: { de: 'Slowenien', en: 'Slovenia' } },
  { code: 'SE', eurostatCode: 'SE', ecbCode: 'SE', amecoCode: 'SWE', giscoCode: 'SE', isAggregate: false, inEurozone: false, name: { de: 'Schweden', en: 'Sweden' } },
  // International OECD Benchmarks
  { code: 'US', eurostatCode: 'US', ecbCode: 'US', amecoCode: 'USA', isAggregate: false, inEurozone: false, isInternationalBenchmark: true, name: { de: 'USA', en: 'United States' } },
  { code: 'GB', eurostatCode: 'UK', ecbCode: 'GB', amecoCode: 'GBR', isAggregate: false, inEurozone: false, isInternationalBenchmark: true, name: { de: 'Großbritannien', en: 'United Kingdom' } },
  { code: 'JP', eurostatCode: 'JP', ecbCode: 'JP', amecoCode: 'JPN', isAggregate: false, inEurozone: false, isInternationalBenchmark: true, name: { de: 'Japan', en: 'Japan' } },
  { code: 'CN', eurostatCode: 'CN', ecbCode: 'CN', amecoCode: 'CHN', isAggregate: false, inEurozone: false, isInternationalBenchmark: true, name: { de: 'China', en: 'China' } },
  { code: 'G4E', eurostatCode: 'G4E', ecbCode: 'G4E', amecoCode: 'G4E', isAggregate: true, inEurozone: false, isInternationalBenchmark: true, name: { de: 'Große 4 Europas lt. OECD (DE/FR/IT/UK)', en: 'OECD Four Big European (DE/FR/IT/UK)' } },
  { code: 'G7', eurostatCode: 'G7', ecbCode: 'G7', amecoCode: 'G7', isAggregate: true, inEurozone: false, isInternationalBenchmark: true, name: { de: 'G7-Volkswirtschaften', en: 'G7 Economies' } },
];

export const EU27_COUNTRY_CODES = GEO_ENTITIES.filter(
  (g) => !g.isAggregate && !g.isInternationalBenchmark
).map((g) => g.code);

export interface GeoPreset {
  id: string;
  label: BilingualText;
  geos: string[];
}

export const GEO_PRESETS: readonly GeoPreset[] = [
  {
    id: 'at_de_es',
    label: { de: 'AT · DE · ES + EA21', en: 'AT · DE · ES + EA21' },
    geos: ['AT', 'DE', 'ES', 'EA21'],
  },
  {
    id: 'big4',
    label: { de: 'Große 4 EU (DE, FR, IT, ES)', en: 'Big 4 EU (DE, FR, IT, ES)' },
    geos: ['DE', 'FR', 'IT', 'ES', 'EA21'],
  },
  {
    id: 'core_eu',
    label: { de: 'Kernländer + Polen', en: 'Core EU + Poland' },
    geos: ['DE', 'AT', 'FR', 'NL', 'PL', 'EU27'],
  },
  {
    id: 'north_south',
    label: { de: 'Nord vs. Süd', en: 'North vs. South' },
    geos: ['DE', 'NL', 'SE', 'ES', 'IT', 'GR'],
  },
  {
    id: 'oecd_global',
    label: { de: 'DE vs. USA · UK · JP · G7', en: 'DE vs. US · UK · JP · G7' },
    geos: ['DE', 'FR', 'US', 'GB', 'JP', 'G7'],
  },
];

const BY_CODE = new Map(GEO_ENTITIES.map((g) => [g.code, g]));
const BY_EUROSTAT = new Map(GEO_ENTITIES.map((g) => [g.eurostatCode, g]));
const BY_AMECO = new Map(GEO_ENTITIES.map((g) => [g.amecoCode, g]));
const BY_ECB = new Map(GEO_ENTITIES.map((g) => [g.ecbCode, g]));

// Backward-compatible aliases (e.g. legacy EA20 links or Eurostat generic EA)
const LEGACY_ALIASES: Record<string, string> = {
  EA: 'EA21',
  EA19: 'EA21',
  EA20: 'EA21',
  U2: 'EA21',
};

export function getGeoEntity(code: string): GeoEntity | undefined {
  const upper = code.trim().toUpperCase();
  const aliased = LEGACY_ALIASES[upper] ?? upper;
  return (
    BY_CODE.get(aliased) ??
    BY_EUROSTAT.get(aliased) ??
    BY_AMECO.get(aliased) ??
    BY_ECB.get(aliased)
  );
}

export function normalizeGeoCode(raw: string): string {
  const upper = raw.trim().toUpperCase();
  return getGeoEntity(upper)?.code ?? upper;
}

export function getGeoLabel(code: string, locale: Locale): string {
  const entity = getGeoEntity(code);
  if (!entity) return code;
  return locale === 'de' ? entity.name.de : entity.name.en;
}

/**
 * Checks whether the ECB Deposit Facility / MRO policy rate actually governs the given economy
 * (optionally checking whether the country had already joined the Eurozone in `period`).
 */
export function isEcbRateApplicable(code: string, period?: string): boolean {
  const entity = getGeoEntity(code);
  if (!entity || !entity.inEurozone) return false;
  if (!period || !entity.eurozoneJoined) return true;
  const month = normalizeToMonthlyPeriod(period);
  return month >= entity.eurozoneJoined;
}

export function toEurostatGeo(code: string): string {
  return getGeoEntity(code)?.eurostatCode ?? code;
}

export function toAmecoGeo(code: string): string {
  return getGeoEntity(code)?.amecoCode ?? code;
}

export function toEcbGeo(code: string): string {
  return getGeoEntity(code)?.ecbCode ?? code;
}

/** Canonical relative snapshot file path inside the data directory */
export function datasetFilePath(indicatorId: string): string {
  return `indicators/${indicatorId}.json`;
}

/** Curated German NUTS-2 region names (plus Austria) for crisp labeling even before GeoJSON loads */
export const DE_NUTS2_LABELS: Record<string, string> = {
  DE11: 'Stuttgart',
  DE12: 'Karlsruhe',
  DE13: 'Freiburg',
  DE14: 'Tübingen',
  DE21: 'Oberbayern (München)',
  DE22: 'Niederbayern',
  DE23: 'Oberpfalz',
  DE24: 'Oberfranken',
  DE25: 'Mittelfranken',
  DE26: 'Unterfranken',
  DE27: 'Schwaben',
  DE30: 'Berlin',
  DE40: 'Brandenburg',
  DE50: 'Bremen',
  DE60: 'Hamburg',
  DE71: 'Darmstadt (Frankfurt/Rhein-Main)',
  DE72: 'Gießen',
  DE73: 'Kassel',
  DE80: 'Mecklenburg-Vorpommern',
  DE91: 'Braunschweig',
  DE92: 'Hannover',
  DE93: 'Lüneburg',
  DE94: 'Weser-Ems',
  DEA1: 'Düsseldorf',
  DEA2: 'Köln',
  DEA3: 'Münster',
  DEA4: 'Detmold',
  DEA5: 'Arnsberg',
  DEB1: 'Koblenz',
  DEB2: 'Trier',
  DEB3: 'Rheinhessen-Pfalz',
  DEC0: 'Saarland',
  DED2: 'Dresden',
  DED4: 'Chemnitz',
  DED5: 'Leipzig',
  DEE0: 'Sachsen-Anhalt',
  DEF0: 'Schleswig-Holstein',
  DEG0: 'Thüringen',
  AT11: 'Burgenland',
  AT12: 'Niederösterreich',
  AT13: 'Wien',
  AT21: 'Kärnten',
  AT22: 'Steiermark',
  AT31: 'Oberösterreich',
  AT32: 'Salzburg',
  AT33: 'Tirol',
  AT34: 'Vorarlberg',
};
