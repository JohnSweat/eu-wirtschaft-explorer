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
      de: 'Steht der HVPI bei +3,0 %, kostet ein typischer 100-€-Wocheneinkauf inklusive anteiliger Energie- und Dienstleistungskosten im Schnitt 103 € gegenüber dem Vorjahr.',
      en: 'An HICP reading of +3.0% means a representative €100 basket of goods and services costs €103 compared with one year earlier.',
    },
    relatedIndicators: ['hicp_inflation', 'ecb_dfr'],
  },
  {
    id: 'kerninflation',
    term: { de: 'Kerninflation (ohne Energie & Lebensmittel)', en: 'Core Inflation (ex. Energy & Food)' },
    shortLabel: { de: 'Kerninflation', en: 'Core Inflation' },
    summary: {
      de: 'Zeigt den stabileren Grundtrend der Teuerung, indem stark schwankende Energie- und Lebensmittelpreise herausgerechnet werden. Für die EZB ist sie zentral, um vorübergehende Preisschocks von dauerhaftem Lohndruck zu unterscheiden.',
      en: 'Captures the underlying inflation trend by stripping out volatile energy and food prices. Central banks rely on it to separate temporary price shocks from persistent domestic cost pressures.',
    },
    everydayExample: {
      de: 'Fällt der Ölpreis stark, sinkt die Gesamtinflation sofort – bleiben aber Mieten, Handwerker und Restaurants teuer, verharrt die Kerninflation hoch.',
      en: 'If oil prices plunge, headline inflation drops quickly—but if rents, dining, and services keep climbing, core inflation stays elevated.',
    },
    relatedIndicators: ['hicp_core', 'hicp_services', 'hicp_energy', 'hicp_food'],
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
    term: { de: 'Realzins (Leitzins minus Inflation)', en: 'Real Interest Rate (Policy Rate minus Inflation)' },
    shortLabel: { de: 'Realzins', en: 'Real Rate' },
    summary: {
      de: 'Der um die Inflation bereinigte Zins (vereinfacht: EZB-Einlagezins minus aktuelle HVPI-Inflation). Er zeigt, ob Geldpolitik tatsächlich bremsend (positiver Realzins) oder locker (negativer Realzins) wirkt.',
      en: 'Interest rate adjusted for inflation (approximated as ECB Deposit Rate minus current HICP inflation). It shows whether monetary policy is genuinely restrictive (positive) or accommodative (negative).',
    },
    everydayExample: {
      de: 'Bei 2,25 % EZB-Zins und 2,5 % Inflation liegt der Realzins bei −0,25 Prozentpunkten: Nominal gibt es Zinsen, aber real schrumpft die Kaufkraft leicht.',
      en: 'With a 2.25% ECB rate and 2.5% inflation, the real rate is −0.25 percentage points: nominal cash earns interest, yet purchasing power slips slightly.',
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
    term: { de: 'Arbeitslosenquote (ILO-Standard)', en: 'Unemployment Rate (ILO Standard)' },
    shortLabel: { de: 'Arbeitslosenquote', en: 'Unemployment' },
    summary: {
      de: 'Anteil der Personen ohne Erwerbstätigkeit, die aktiv suchen und kurzfristig verfügbar sind. Eurostat nutzt die internationale ILO-Befragung – sie liegt in Deutschland meist niedriger als die nationale BA-Quote.',
      en: 'Share of the labor force without work who are actively looking and available. Eurostat uses the ILO survey standard, which often differs from national administrative registers.',
    },
    everydayExample: {
      de: 'In Deutschland zählt ein Minijobber mit 5 Stunden/Woche nach ILO-Definition als erwerbstätig, weshalb die Eurostat-Quote spürbar unter der nationalen Quote liegt.',
      en: 'Under ILO rules, someone working even a few paid hours per week counts as employed, making Eurostat rates structurally different from national claimant counts.',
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
      de: 'Referenzwert aus dem EU-Vertrag von Maastricht: Die gesamte Staatsschuld soll möglichst unter 60 % des jährlichen BIP bleiben – oder glaubwürdig abgebaut werden.',
      en: 'EU fiscal treaty benchmark stating consolidated public debt should remain below 60% of annual GDP—or follow a credible downward path.',
    },
    everydayExample: {
      de: 'Ein Land mit 100 % Schuldenquote schuldet insgesamt genau so viel, wie seine gesamte Volkswirtschaft in einem Jahr erwirtschaftet.',
      en: 'A 100% debt-to-GDP ratio means total government debt equals one full year of national economic output.',
    },
    relatedIndicators: ['ameco_debt_gdp', 'ameco_fiscal_balance'],
  },
  {
    id: 'maastricht_defizit',
    term: { de: 'Maastricht-Defizitgrenze (−3 % BIP)', en: 'Maastricht Deficit Limit (−3% GDP)' },
    shortLabel: { de: '−3 %-Defizitgrenze', en: '−3% Deficit Rule' },
    summary: {
      de: 'Obergrenze für die jährliche Neuverschuldung eines EU-Staates im Stabilitäts- und Wachstumspakt. Bei anhaltender Überschreitung greift das EU-Defizitverfahren.',
      en: 'Annual budget deficit ceiling under the EU Stability and Growth Pact. Persistent breaches can trigger an Excessive Deficit Procedure.',
    },
    everydayExample: {
      de: 'Bei −3,5 % Haushaltssaldo gibt der Staat pro Jahr 3,5 % der Wirtschaftsleistung mehr aus, als er an Steuern und Abgaben einnimmt.',
      en: 'A −3.5% fiscal balance means annual public spending exceeds revenues by 3.5% of GDP.',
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
      de: 'In der Workbench sind prognostizierte Jahre ab dem aktuellen Prognosehorizont (z. B. 2027–2028) klar gestrichelt und farblich abgesetzt.',
      en: 'In the workbench, projected years (e.g. 2027–2028) are visually separated with dashed lines and a shaded forecast band.',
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
      de: 'Hinterlegst du DESTATIS_API_TOKEN als GitHub Secret, ergänzt die Pipeline automatisch feine deutsche Preis-Untergruppen.',
      en: 'Adding DESTATIS_API_TOKEN as a GitHub repository secret automatically enables granular German price sub-indices in the pipeline.',
    },
    relatedIndicators: ['destatis_cpi_energy'],
  },
];

export const GLOSSARY_MAP = new Map(GLOSSARY_ENTRIES.map((g) => [g.id, g]));
