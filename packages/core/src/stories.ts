import type { BilingualText } from './i18n.js';
import type { WorkbenchState } from './schemas.js';

export interface StoryPreset {
  id: string;
  tag: BilingualText;
  title: BilingualText;
  summary: BilingualText;
  takeawayHint: BilingualText;
  targetState: Partial<WorkbenchState>;
}

export const STORY_PRESETS: readonly StoryPreset[] = [
  {
    id: 'inflation-vs-ecb',
    tag: { de: 'Inflation & Geldpolitik', en: 'Inflation & Monetary Policy' },
    title: {
      de: 'Inflation in AT, DE & ES vs. EZB-Leitzins seit 2021',
      en: 'Inflation in AT, DE & ES vs. ECB Policy Rate since 2021',
    },
    summary: {
      de: 'Wie schnell schoss der Preisdruck 2022 hoch, wann zog die EZB nach – und in welchen Ländern ist der Realzins heute wieder positiv?',
      en: 'How fast did price pressure surge in 2022, when did the ECB respond, and where are real interest rates positive again?',
    },
    takeawayHint: {
      de: 'Direktvergleich HVPI (Eurostat) mit EZB-Einlagefazilität + automatischer Realzins-Auswertung.',
      en: 'Direct HICP (Eurostat) overlay against the ECB Deposit Rate with automated real-rate calculation.',
    },
    targetState: {
      tab: 'compare',
      indicator: 'hicp_inflation',
      overlay: 'ecb_dfr',
      geo: ['AT', 'DE', 'ES', 'EA21'],
      from: '2021',
    },
  },
  {
    id: 'mortgages-vs-ecb',
    tag: { de: 'Deutschland & Zinsen', en: 'Germany & Rates' },
    title: {
      de: 'Wie der EZB-Leitzins auf deutsche Bauzinsen durchschlägt',
      en: 'How ECB Policy Rates Transmit to German Mortgages',
    },
    summary: {
      de: 'Warum Bauzinsen (>10 Jahre) oft schon Monate vor der EZB steigen – und weshalb sie eher an 10J-Bundesanleihen hängen.',
      en: 'Why >10-year mortgage rates often move months ahead of the ECB—and track 10-year German Bund yields closely.',
    },
    takeawayHint: {
      de: 'Bundesbank-Bauzinsen (>10J), 10J-Bundesanleihe & EZB-Leitzins auf einer Zeitachse.',
      en: 'Bundesbank mortgage rates (>10Y), 10Y Bund yield, and ECB policy rate side by side.',
    },
    targetState: {
      tab: 'germany',
      deFocus: 'rates',
      from: '2019',
    },
  },
  {
    id: 'ameco-gdp-2028',
    tag: { de: 'EU-Prognosen bis 2028', en: 'EU Forecasts to 2028' },
    title: {
      de: 'Wachstums-Schere bis 2028: Wer zieht Europa?',
      en: 'EU Growth Divergence through 2028: Who Leads?',
    },
    summary: {
      de: 'Offizielle AMECO-Konjunkturprognosen der EU-Kommission für Deutschland, Österreich, Spanien, Frankreich und Polen.',
      en: 'Official European Commission AMECO growth projections comparing Germany, Austria, Spain, France, and Poland.',
    },
    takeawayHint: {
      de: 'Klare visuelle Trennung zwischen historischen Ist-Werten und offiziellen EU-Prognosejahren.',
      en: 'Clear visual boundary between realized history and official Commission forecast years.',
    },
    targetState: {
      tab: 'forecasts',
      fcIndicator: 'ameco_gdp_growth',
      geo: ['DE', 'AT', 'ES', 'FR', 'PL', 'EA21'],
      from: '2018',
    },
  },
  {
    id: 'maastricht-debt-check',
    tag: { de: 'Staatsfinanzen & Maastricht', en: 'Public Debt & Maastricht' },
    title: {
      de: 'Maastricht-Check bis 2028: Schuldenquoten & Defizite',
      en: 'Maastricht Check to 2028: Public Debt & Deficits',
    },
    summary: {
      de: 'Welche EU-Volkswirtschaften bleiben nahe der 60-%-Schuldenmarke – und wo übersteigen Defizite 3 % (Saldo unter −3 %)?',
      en: 'Which EU economies stay near the 60% debt benchmark—and where do deficits exceed 3% of GDP (balance below −3%)?',
    },
    takeawayHint: {
      de: 'Inklusive Maastricht-Referenzlinien (60 % Schuldenquote / −3 % Defizit) bis 2028.',
      en: 'Includes Maastricht reference lines (60% debt ratio / −3% deficit) through 2028.',
    },
    targetState: {
      tab: 'forecasts',
      fcIndicator: 'ameco_debt_gdp',
      geo: ['DE', 'AT', 'FR', 'IT', 'ES', 'EA21'],
      from: '2015',
    },
  },
  {
    id: 'eu-labor-north-south',
    tag: { de: 'Arbeitsmarkt EU-27', en: 'EU-27 Labor Market' },
    title: {
      de: 'Arbeitslosigkeit im EU-Vergleich seit 2015',
      en: 'EU Unemployment Dynamics Since 2015',
    },
    summary: {
      de: 'Wie sich die Arbeitsmärkte in Nord-, Zentral- und Südeuropa nach Pandemie und Energiekrise entwickelt haben.',
      en: 'How labor markets across Northern, Central, and Southern Europe evolved after the pandemic and energy shock.',
    },
    takeawayHint: {
      de: 'Harmonisierte monatliche Eurostat-ILO-Quoten für direkten Ländervergleich.',
      en: 'Harmonized monthly Eurostat ILO unemployment rates for apples-to-apples comparison.',
    },
    targetState: {
      tab: 'compare',
      indicator: 'unemployment_m',
      overlay: null,
      geo: ['DE', 'AT', 'NL', 'PL', 'FR', 'ES'],
      from: '2015',
    },
  },
  {
    id: 'nuts2-regional-power',
    tag: { de: 'Regionale Karte (NUTS-2)', en: 'Regional Map (NUTS-2)' },
    title: {
      de: 'Wirtschaftskraft nach Regionen (NUTS-2-Karte)',
      en: 'Regional Economic Power (NUTS-2 Map)',
    },
    summary: {
      de: 'Hinter dem Länderdurchschnitt: Vergleiche das BIP pro Kopf in Oberbayern, Hamburg, Wien und Europas Metropolregionen.',
      en: 'Look beneath national averages: compare GDP per capita across Upper Bavaria, Hamburg, Vienna, and EU metro regions.',
    },
    takeawayHint: {
      de: 'Interaktive GISCO-Europakarte mit Umschalter zwischen EU-27-Ländern und NUTS-2-Regionen.',
      en: 'Interactive GISCO Europe map toggling between EU-27 countries and NUTS-2 administrative regions.',
    },
    targetState: {
      tab: 'map',
      mapMode: 'nuts2',
      mapIndicator: 'nuts2_gdp_per_capita',
      mapCountry: 'ALL',
    },
  },
  {
    id: 'oecd-cli-global',
    tag: { de: 'OECD Frühindikatoren', en: 'OECD Leading Indicators' },
    title: {
      de: 'Konjunktur-Frühindikator (OECD CLI): EU vs. USA, UK & Japan',
      en: 'Economic Leading Indicator (OECD CLI): EU vs. US, UK & Japan',
    },
    summary: {
      de: 'Wo dreht die Konjunktur 6–9 Monate vor dem BIP? Vergleiche Deutschland & Frankreich direkt gegen USA, Großbritannien, Japan und G7.',
      en: 'Where is the cycle turning 6–9 months ahead of GDP? Compare Germany & France directly against the US, UK, Japan, and G7.',
    },
    takeawayHint: {
      de: 'Wöchentlich aktualisierte OECD-SDMX-Daten mit Langfrist-Trendlinie bei 100.',
      en: 'Weekly refreshed OECD SDMX leading indicators anchored at the 100 long-term trend.',
    },
    targetState: {
      tab: 'compare',
      indicator: 'oecd_cli',
      overlay: null,
      geo: ['DE', 'FR', 'US', 'GB', 'JP', 'G7'],
      from: '2018',
    },
  },
  {
    id: 'inflation-drivers-basket',
    tag: { de: 'HVPI-Hauptgruppen', en: 'HICP Main Components' },
    title: {
      de: 'Was treibt die Inflation? Energie, Lebensmittel, Industriegüter & Dienste',
      en: 'What Drives Inflation? Energy, Food, Industrial Goods & Services',
    },
    summary: {
      de: 'Vergleiche die Teuerungsraten der 4 offiziellen HVPI-Hauptgruppen plus Gesamt- und Kernrate – und erkenne sofort, welche Gruppen aktuell treiben.',
      en: 'Compare year-on-year inflation across all 4 official HICP main components alongside headline and core rates to see what drives prices now.',
    },
    takeawayHint: {
      de: 'Alle 4 disjunkten HVPI-Hauptgruppen (Eurostat ECOICOP v2) + Kernrate & Destatis-Status.',
      en: 'All 4 disjoint HICP main components (Eurostat ECOICOP v2) + Core rate & Destatis status.',
    },
    targetState: {
      tab: 'germany',
      deFocus: 'drivers',
      from: '2021',
    },
  },
];
