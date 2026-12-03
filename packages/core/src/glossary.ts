import type { BilingualText } from './i18n.js';

export interface GlossaryEntry {
  id: string;
  term: BilingualText;
  shortLabel: BilingualText;
  summary: BilingualText;
  everydayExample: BilingualText;
  relatedIndicators: string[];
}

export const GLOSSARY_ENTRIES: readonly GlossaryEntry[] = [
  {
    id: 'hvpi',
    term: { de: 'HVPI (Harmonisierter Verbraucherpreisindex)', en: 'HICP (Harmonised Index of Consumer Prices)' },
    shortLabel: { de: 'HVPI / Inflation', en: 'HICP / Inflation' },
    summary: {
      de: 'Der EU-weit einheitliche Maßstab für Inflation. Er erfasst die Preisentwicklung von Konsumgütern und Dienstleistungen nach identischen Regeln in allen EU-Staaten – im Gegensatz zu leicht abweichenden nationalen Warenkörben.',
      en: 'The EU-wide harmonized measure of consumer inflation. It tracks goods and services prices using uniform methodology across member states so countries can be compared fairly.',
    },
    everydayExample: {
      de: 'Steht der HVPI bei +3,0 %, kostet ein typischer 1.000-€-Monats-Warenkorb (Wohnen, Energie, Lebensmittel, Mobilität, Dienstleistungen) im Schnitt 1.030 € gegenüber dem Vorjahr.',
      en: 'An HICP reading of +3.0% means a representative €1,000 monthly household basket (housing, energy, groceries, transport, services) costs €1,030 compared with one year earlier.',
    },
    relatedIndicators: ['hicp_inflation', 'ecb_dfr'],
  },
  {
    id: 'kerninflation',
    term: { de: 'Kerninflation (ohne Energie & Lebensmittel)', en: 'Core Inflation (ex. Energy & Food)' },
    shortLabel: { de: 'Kerninflation', en: 'Core Inflation' },
    summary: {
      de: 'Zeigt den stabileren Grundtrend der Teuerung (Industriegüter ohne Energie + Dienstleistungen), indem schwankungsanfällige Energie- und Lebensmittelpreise herausgerechnet werden. Formales EZB-Ziel bleibt der Gesamt-HVPI von 2,0 %.',
      en: 'Captures the underlying inflation trend (non-energy industrial goods + services) by stripping out volatile energy and food prices. The ECB’s formal 2.0% target remains headline HICP.',
    },
    everydayExample: {
      de: 'Fällt der Ölpreis stark, sinkt die Gesamtinflation sofort – bleiben aber Mieten, Handwerker und Restaurants teuer, verharrt die Kerninflation hoch.',
      en: 'If oil prices plunge, headline inflation drops quickly—but if rents, dining, and services keep climbing, core inflation stays elevated.',
    },
    relatedIndicators: ['hicp_core', 'hicp_services', 'hicp_neig', 'hicp_energy', 'hicp_food'],
  },
  {
    id: 'ezb_dfr',
    term: { de: 'EZB-Leitzins (Einlagefazilität / DFR)', en: 'ECB Policy Rate (Deposit Facility / DFR)' },
    shortLabel: { de: 'EZB-Leitzins', en: 'ECB Deposit Rate' },
    summary: {
      de: 'Zinssatz, den Geschäftsbanken für Übernacht-Einlagen bei der Europäischen Zentralbank erhalten. Im heutigen Umfeld hoher Bankenliquidität steuert primär die Einlagefazilität das Zinsniveau im Euroraum.',
      en: 'Interest rate paid to commercial banks for overnight deposits held at the ECB. In today’s ample-liquidity regime, the Deposit Facility Rate is the main lever steering Euro Area market rates.',
    },
    everydayExample: {
      de: 'Senkt die EZB den Einlagezins von 4,0 % auf 2,0 %, sinken in der Regel kurz darauf die Zinsen auf Tagesgeld- und Geldmarktkonten.',
      en: 'When the ECB cuts the deposit rate from 4.0% to 2.0%, overnight savings and money-market yields usually follow down quickly.',
    },
    relatedIndicators: ['ecb_dfr', 'ecb_mrr', 'de_mortgage_10y'],
  },
  {
    id: 'realzins',
    term: { de: 'Ex-post-Realzins (Leitzins minus Inflation)', en: 'Ex-Post Real Interest Rate (Policy Rate minus Inflation)' },
    shortLabel: { de: 'Realzins', en: 'Real Rate' },
    summary: {
      de: 'Der um die realisierte HVPI-Inflation bereinigte Ex-post-Leitzins (EZB-Einlagezins minus aktuelle Inflation, gilt nur im Euroraum). Die vereinfachte Einordnung orientiert sich an r* ≈ 0 %; ökonomisch hängt Neutralität vom unbeobachtbaren natürlichen Zins r* ab.',
      en: 'Inflation-adjusted ex-post policy rate (ECB Deposit Rate minus realized HICP inflation, applicable only inside the Euro Area). Simplified stance labels use r* ≈ 0%; economically, neutrality depends on the unobserved natural rate r*.',
    },
    everydayExample: {
      de: 'Bei 2,00 % EZB-Zins und 2,2 % Inflation liegt der Ex-post-Realzins bei −0,20 Prozentpunkten: Nominal gibt es Zinsen, real verliert Geldmarktguthaben aber leicht an Kaufkraft.',
      en: 'With a 2.00% ECB rate and 2.2% inflation, the ex-post real rate is −0.20 percentage points: nominal cash earns interest, yet real purchasing power slips slightly.',
    },
    relatedIndicators: ['hicp_inflation', 'ecb_dfr'],
  },
  {
    id: 'bip_real',
    term: { de: 'Reales BIP-Wachstum', en: 'Real GDP Growth' },
    shortLabel: { de: 'Reales BIP', en: 'Real GDP' },
    summary: {
      de: 'Das Bruttoinlandsprodukt (BIP) summiert alle im Inland produzierten Güter und Dienstleistungen. „Real“ bedeutet: Preissteigerungen (Inflation) wurden herausgerechnet, sodass echtes Mengenwachstum sichtbar wird.',
      en: 'Gross Domestic Product measures total domestic output of goods and services. “Real” strips out inflation so only genuine volume growth remains.',
    },
    everydayExample: {
      de: 'Wächst das nominale BIP um 4 %, die Preise steigen aber um 3 %, bleibt nur rund +1 % echtes (reales) Wirtschaftswachstum übrig.',
      en: 'If nominal GDP rises 4% while prices climb 3%, real volume growth is only about +1%.',
    },
    relatedIndicators: ['gdp_growth_q', 'ameco_gdp_growth'],
  },
  {
    id: 'arbeitslosenquote',
    term: { de: 'Arbeitslosenquote (ILO / EU-LFS)', en: 'Unemployment Rate (ILO / EU-LFS)' },
    shortLabel: { de: 'Arbeitslosenquote', en: 'Unemployment' },
    summary: {
      de: 'Anteil der Personen (15–74 Jahre) ohne Erwerbstätigkeit, die aktiv suchen und kurzfristig verfügbar sind. Eurostat nutzt die EU-Arbeitskräfteerhebung (LFS) nach ILO-Standard – sie weicht systematisch von nationalen Registerquoten (z. B. Bundesagentur für Arbeit / SGB III) ab.',
      en: 'Share of the labor force (ages 15–74) without work who actively seek and are available for employment. Eurostat uses the ILO Labour Force Survey (LFS), which systematically differs from national administrative claimant counts.',
    },
    everydayExample: {
      de: 'Nach ILO-Definition zählt bereits ab einer bezahlten Stunde pro Woche jemand als erwerbstätig – deshalb liegt die Eurostat-Quote für Deutschland deutlich unter der nationalen BA-Quote.',
      en: 'Under ILO rules, working even one paid hour per week counts as employed, making Eurostat LFS rates structurally lower than national registry figures.',
    },
    relatedIndicators: ['unemployment_m', 'nuts2_unemployment'],
  },
  {
    id: 'bauzinsen',
    term: { de: 'Bauzinsen (Effektivzins >10 J.)', en: 'Mortgage Rates (>10Y Fixation)' },
    shortLabel: { de: 'Bauzinsen', en: 'Mortgage Rates' },
    summary: {
      de: 'Von der Bundesbank erhobener Durchschnittszins für neue Immobilienkredite an Privathaushalte in Deutschland mit langer Zinsbindung (>10 Jahre).',
      en: 'Bundesbank volume-weighted effective rate on new residential home loans in Germany with more than 10 years of fixed interest.',
    },
    everydayExample: {
      de: 'Obwohl die EZB den kurzfristigen Leitzins senkt, können 10-jährige Bauzinsen stabil bleiben oder steigen, wenn langfristige Bundesanleihen zulegen.',
      en: 'Even when the ECB cuts overnight policy rates, 10-year mortgage rates can stay elevated or climb if long-term Bund yields rise.',
    },
    relatedIndicators: ['de_mortgage_10y', 'de_bund_10y', 'ecb_dfr'],
  },
  {
    id: 'staatsanleihenrendite',
    term: { de: '10-Jahres-Staatsanleihenrendite & Spread', en: '10-Year Sovereign Bond Yield & Spread' },
    shortLabel: { de: '10J-Anleiherendite', en: '10Y Bond Yield' },
    summary: {
      de: 'Die jährliche Verzinsung, die Investoren für zehnjährige Staatsanleihen eines Landes verlangen. Der Zinsabstand zur deutschen Bundesanleihe heißt „Spread“.',
      en: 'Annual yield demanded by bond investors to lend to a government for 10 years. The yield gap over Germany’s Bund is called the sovereign spread.',
    },
    everydayExample: {
      de: 'Rentiert eine 10J-Bundesanleihe bei 2,6 % und eine italienische Anleihe bei 3,6 %, beträgt der Risikoaufschlag (Spread) genau 1,00 Prozentpunkt (100 Basispunkte).',
      en: 'If German 10Y Bunds yield 2.6% and Italian 10Y bonds yield 3.6%, the risk spread is 1.00 percentage point (100 basis points).',
    },
    relatedIndicators: ['de_bund_10y', 'gov_bond_10y'],
  },
  {
    id: 'maastricht_schulden',
    term: { de: 'Maastricht-Schuldengrenze (60 % BIP)', en: 'Maastricht Debt Benchmark (60% GDP)' },
    shortLabel: { de: '60 %-Schuldengrenze', en: '60% Debt Rule' },
    summary: {
      de: 'Referenzwert aus Art. 126 AEUV (Protokoll Nr. 12, ursprünglich Vertrag von Maastricht): Die konsolidierte Staatsschuld eines Mitgliedstaates soll unter 60 % des BIP liegen oder hinreichend rückläufig sein.',
      en: 'EU fiscal benchmark under Art. 126 TFEU / Maastricht Treaty (Protocol No. 12): general government gross debt of a member state should stay below 60% of GDP or decline at a satisfactory pace.',
    },
    everydayExample: {
      de: 'Ein Land mit 100 % Schuldenquote schuldet insgesamt genau so viel, wie seine gesamte Volkswirtschaft in einem Jahr erwirtschaftet.',
      en: 'A 100% debt-to-GDP ratio means total government debt equals one full year of national economic output.',
    },
    relatedIndicators: ['ameco_debt_gdp', 'ameco_fiscal_balance'],
  },
  {
    id: 'maastricht_defizit',
    term: { de: 'Maastricht-Defizitgrenze (3 % Defizit / −3 % Saldo)', en: 'Maastricht Deficit Limit (3% Deficit / −3% Balance)' },
    shortLabel: { de: '−3 %-Defizitgrenze', en: '−3% Deficit Rule' },
    summary: {
      de: 'Obergrenze für die jährliche Neuverschuldung eines EU-Mitgliedstaates nach Art. 126 AEUV (Protokoll Nr. 12) und Stabilitäts- und Wachstumspakt. Liegt das Defizit dauerhaft über 3 % des BIP (Haushaltssaldo unter −3,0 %), kann ein Defizitverfahren (EDP) eingeleitet werden.',
      en: 'Annual budget deficit ceiling for EU member states under Art. 126 TFEU / Maastricht Treaty (Protocol No. 12) and the Stability and Growth Pact. Deficits persistently above 3% of GDP (balance below −3.0%) can trigger an Excessive Deficit Procedure.',
    },
    everydayExample: {
      de: 'Bei −3,5 % Haushaltssaldo (= 3,5 % Defizit) gibt der Staat pro Jahr 3,5 % der Wirtschaftsleistung mehr aus, als er an Steuern und Abgaben einnimmt.',
      en: 'A −3.5% fiscal balance (3.5% deficit) means annual public spending exceeds revenues by 3.5% of GDP.',
    },
    relatedIndicators: ['ameco_fiscal_balance', 'ameco_debt_gdp'],
  },
  {
    id: 'nuts2',
    term: { de: 'NUTS-2 (Europäische Regionen)', en: 'NUTS-2 (European Regions)' },
    shortLabel: { de: 'NUTS-2 Regionen', en: 'NUTS-2 Regions' },
    summary: {
      de: 'Amtliche Gebietssystematik der EU (Nomenclature of Territorial Units for Statistics). NUTS-0 sind ganze Staaten, NUTS-2 sind Regionen mit typischerweise 800.000 bis 3 Mio. Einwohnern – in Deutschland die 38 Regierungsbezirke/Länder.',
      en: 'Official EU regional statistical classification. NUTS-0 represents countries; NUTS-2 represents regions of roughly 800k–3M people (e.g. Germany’s 38 administrative districts).',
    },
    everydayExample: {
      de: 'Code DE21 steht für Oberbayern (München), DE30 für Berlin, AT13 für Wien – so lassen sich Regionen europaweit maschinenlesbar verknüpfen.',
      en: 'Code DE21 maps to Upper Bavaria (Munich), DE30 to Berlin, and AT13 to Vienna—allowing clean cross-border regional comparisons.',
    },
    relatedIndicators: ['nuts2_gdp_per_capita', 'nuts2_unemployment'],
  },
  {
    id: 'ameco_prognose',
    term: { de: 'AMECO-Konjunkturprognose (EU-Kommission)', en: 'AMECO Economic Forecast (EU Commission)' },
    shortLabel: { de: 'AMECO-Prognose', en: 'AMECO Forecast' },
    summary: {
      de: 'Jährliche Makro-Datenbank der Generaldirektion Wirtschaft und Finanzen (DG ECFIN). Sie vereint historische Zeitreihen nahtlos mit den offiziellen Frühjahrs- und Herbstprognosen der EU-Kommission.',
      en: 'Annual macroeconomic database maintained by DG ECFIN, seamlessly joining historical series with the European Commission’s Spring and Autumn forecasts.',
    },
    everydayExample: {
      de: 'In der Workbench sind prognostizierte Jahre ab dem aktuellen Prognosehorizont (z. B. 2026–2028) klar gestrichelt und farblich abgesetzt.',
      en: 'In the workbench, projected years (e.g. 2026–2028) are visually separated with dashed lines and a shaded forecast band.',
    },
    relatedIndicators: ['ameco_gdp_growth', 'ameco_unemployment', 'ameco_debt_gdp', 'ameco_fiscal_balance'],
  },
  {
    id: 'sdmx',
    term: { de: 'SDMX & JSON-stat (Offene Statistik-APIs)', en: 'SDMX & JSON-stat (Open Statistical APIs)' },
    shortLabel: { de: 'SDMX-Standard', en: 'SDMX Standard' },
    summary: {
      de: 'Internationaler ISO-Standard (Statistical Data and Metadata eXchange), über den Eurostat, EZB, Bundesbank, AMECO und OECD ihre Daten kostenfrei und maschinenlesbar bereitstellen.',
      en: 'ISO standard (Statistical Data and Metadata eXchange) used by Eurostat, ECB, Bundesbank, AMECO, and OECD for free machine-readable statistical APIs.',
    },
    everydayExample: {
      de: 'Eine Zeitreihe wie FM/B.U2.EUR.4F.KR.DFR.LEV kodiert Frequenz (B), Region (U2 = Eurozone), Währung (EUR) und Instrument (DFR) kompakt in der URL.',
      en: 'A series key like FM/B.U2.EUR.4F.KR.DFR.LEV encodes frequency (B), area (U2 = Euro Area), currency (EUR), and rate type (DFR) right in the URL.',
    },
    relatedIndicators: ['hicp_inflation', 'ecb_dfr', 'de_mortgage_10y'],
  },
  {
    id: 'oecd_cli',
    term: { de: 'OECD-Frühindikator (CLI)', en: 'OECD Composite Leading Indicator (CLI)' },
    shortLabel: { de: 'OECD CLI', en: 'OECD CLI' },
    summary: {
      de: 'Frühwarnsystem der OECD für Konjunkturwenden: Kombiniert Unternehmensstimmung, Auftragseingänge und Finanzindikatoren auf einer Trendlinie um 100.',
      en: 'OECD early-warning gauge for business-cycle turning points combining business confidence, orders, and financial signals around a 100 trend baseline.',
    },
    everydayExample: {
      de: 'Dreht der CLI von 98,5 nach oben Richtung 100, deutet das oft ein halbes Jahr im Voraus auf eine Belebung der Industrie hin.',
      en: 'When the CLI turns upward from 98.5 toward 100, industrial activity often picks up roughly two quarters later.',
    },
    relatedIndicators: ['oecd_cli'],
  },
  {
    id: 'destatis_vpi',
    term: { de: 'Destatis GENESIS-Online (VPI)', en: 'Destatis GENESIS-Online (CPI)' },
    shortLabel: { de: 'Destatis VPI', en: 'Destatis CPI' },
    summary: {
      de: 'Die amtliche Statistik-Datenbank des Statistischen Bundesamtes für Deutschland. Die REST-API ist kostenlos, erfordert aber einen persönlichen API-Token aus dem GENESIS-Konto.',
      en: 'Germany’s Federal Statistical Office database. Its REST API is free of charge but requires a personal API token from a free GENESIS account.',
    },
    everydayExample: {
      de: 'Hinterlegst du DESTATIS_API_TOKEN als GitHub Secret, ergänzt die Pipeline automatisch den nationalen deutschen VPI-Gesamtindex (Tabelle 61111-0002).',
      en: 'Adding DESTATIS_API_TOKEN as a GitHub repository secret automatically enables Germany’s national headline CPI (table 61111-0002) in the pipeline.',
    },
    relatedIndicators: ['destatis_cpi'],
  },
];

export const GLOSSARY_MAP = new Map(GLOSSARY_ENTRIES.map((g) => [g.id, g]));
