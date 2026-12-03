# Architektur — `eu-wirtschaft-explorer`

## Leitprinzipien

1. **Ein gemeinsames TypeScript/Zod-Core-Paket für alle Schichten:**
   Daten-Pipeline (GitHub Actions), statische Web-App (GitHub Pages) und lokaler MCP-Server importieren denselben Indikator-Katalog, dieselben Zod-Schemas, dieselbe Länder-/NUTS-Mapping-Tabelle und dieselbe deterministische Analyse- & Deep-Link-Logik aus `@eu-wirtschaft/core`.
2. **Statische, kostenfreie, schlüsselfreie Web-App:**
   Die Web-App enthält bewusst keinen LLM-Chat und benötigt weder Backend noch API-Keys. Alle Erklärungen und Einordnungen sind deterministisch, transparent und quellenbasiert.
3. **Hybrid-Zugriff im MCP-Server:**
   Der MCP-Server liest standardmäßig aus den vorab normalisierten JSON-Snapshots (`apps/web/public/data/`) für Millisekunden-Antwortzeiten und kann über `@eu-wirtschaft/data-pipeline/live` gezielt Live-Abfragen an Eurostat, EZB, AMECO, Bundesbank und OECD ausführen.

## Monorepo-Übersicht

```text
packages/
  core/           Zod-Schemas, 7-Quellen-Katalog, EU-Vocabularies, Glossar, Analytics, Deep-Links
  data-pipeline/  SDMX-/JSON-stat-/Bundesbank-/GISCO-Fetcher, Normalizer & Live-Dispatcher
  mcp-server/     Stdio MCP-Server (Tools, Resources, Prompts)
apps/
  web/            React 19 + Vite + Apache ECharts + Vanilla CSS Terminal-Design-System
```

## Datenfluss & Normalisierung

```text
Eurostat (JSON-stat 2.0 + ECOICOP v2) ─┐
EZB (SDMX 2.1 CSV)                    ─┤
AMECO via EZB AME (SDMX)              ─┼─► packages/data-pipeline ─► Zod-Validierung ─► apps/web/public/data/*.json
Bundesbank (DE-CSV)                   ─┤                                                   │
GISCO (NUTS-0 & NUTS-2 2024)          ─┤                                                   ├─► GitHub Pages (apps/web)
OECD SDMX (CLI International)         ─┘                                                   └─► Lokaler MCP-Server (+ Live-Fallback)
Destatis GENESIS v5.1 (optional Secret DESTATIS_API_TOKEN) ──► aktiviert sich automatisch
```

### Besonderheiten der EU-APIs (in der Pipeline gelöst)
- **Eurostat HICP ECOICOP v2 (2026):** Statt des 2025 eingefrorenen Alt-Datasets `prc_hicp_manr` nutzt die Pipeline das aktuelle ECOICOP-v2-Dataset `prc_hicp_minr` (`unit=RCH_A`) für Gesamtinflation (`TOTAL`) sowie die 4 Welle-2-Warenkorb-Treiber (`TOT_X_NRG_FOOD`, `NRG`, `FOOD`, `SERV`).
- **Ländercode-Normalisierung (`EA21` + internationale OECD-Benchmarks):** Einheitlich auf ISO-2 + Aggregate (`GR`, `RO`, `EA21`, `EU27`, plus internationale Benchmarks `US`, `GB`, `JP`, `CN`, `G4E`, `G7`) über Eurostat (`EL`, `EU27_2020`, `EA21`), EZB (`U2`, `GR`), AMECO (`GRC`, `ROM`, `DEU`), OECD (`USA`, `GBR`, `JPN`, `CHN`) und GISCO (`EL`). Legacy-Codes (`EA20`, `EA`, `U2`) werden rückwärtskompatibel auf `EA21` abgebildet.
- **EZB-Leitzinsen (`FM/...DFR.LEV`) & Staatsanleihen (`IRS`):** Leitzinsen werden via `stepFillDailyRatesToMonthly` verlustfrei auf ein monatliches `YYYY-MM`-Raster überführt; bei 10J-Anleihen deckt ein Währungs-Wildcard mit EUR-Priorisierung alle 27 EU-Staaten ab.
- **OECD SDMX CLI (`DSD_STES@DF_CLI,4.1`):** Lädt monatliche Konjunkturfrühindikatoren (`DE, FR, IT, ES, G4E, G7, GB, US, JP, CN`) schlüsselfrei und bewahrt bei temporären Rate-Limits automatisch den letzten validierten Snapshot.
- **Bundesbank-CSV:** Semikolon-getrennt mit UTF-8-BOM, Metadaten-Kopfzeilen und deutschem Dezimalkomma (`3,41`).
- **AMECO-Prognosen:** Reales BIP (`OVGD`, Niveau zu 2020-Preisen) wird exakt in jährliches reales Wachstum (%) umgerechnet; Prognosejahre werden ab dem Release-Zyklus-Startjahr per `isForecast: true` markiert und im Chart gestrichelt + schattiert dargestellt.
- **GISCO-Karten (NUTS 2024):** Überseegebiete außerhalb Kontinentaleuropas (z. B. Französisch-Guayana, Réunion) werden herausgefiltert, sodass 236/236 (100 %) kontinentale NUTS-2-Regionen sauber auf Eurostat-Daten abbilden.
- **Automatischer Deploy-Chain:** `update-data.yml` aktualisiert wöchentlich die JSON-Snapshots; `deploy-pages.yml` triggert zusätzlich über `workflow_run` automatisch einen frischen GitHub-Pages-Deploy.
