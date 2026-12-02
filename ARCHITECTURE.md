# Architektur — `eu-wirtschaft-explorer`

## Leitprinzipien

1. **Ein gemeinsames TypeScript/Zod-Core-Paket für alle Schichten:**
   Daten-Pipeline (GitHub Actions), statische Web-App (GitHub Pages) und lokaler MCP-Server importieren denselben Indikator-Katalog, dieselben Zod-Schemas, dieselbe Länder-/NUTS-Mapping-Tabelle und dieselbe deterministische Analyse- & Deep-Link-Logik aus `@eu-wirtschaft/core`.
2. **Statische, kostenfreie, schlüsselfreie Web-App:**
   Die Web-App enthält bewusst keinen LLM-Chat und benötigt weder Backend noch API-Keys. Alle Erklärungen und Einordnungen sind deterministisch, transparent und quellenbasiert.
3. **Hybrid-Zugriff im MCP-Server:**
   Der MCP-Server liest standardmäßig aus den vorab normalisierten JSON-Snapshots (`apps/web/public/data/`) für Millisekunden-Antwortzeiten und kann über `@eu-wirtschaft/data-pipeline/live` gezielt Live-Abfragen an Eurostat, EZB, AMECO und Bundesbank ausführen.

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
Eurostat (JSON-stat 2.0)  ─┐
EZB (SDMX 2.1 CSV)        ─┤
AMECO via EZB AME (SDMX)  ─┼─► packages/data-pipeline ─► Zod-Validierung ─► apps/web/public/data/*.json
Bundesbank (DE-CSV)       ─┤                                                   │
GISCO (NUTS-0 & NUTS-2)   ─┘                                                   ├─► GitHub Pages (apps/web)
OECD / Destatis (Welle 2) ── (optional via Flag / DESTATIS_API_TOKEN)          └─► Lokaler MCP-Server (+ Live-Fallback)
```

### Besonderheiten der EU-APIs (in der Pipeline gelöst)
- **Eurostat HICP ECOICOP v2 (2026):** Statt des 2025 eingefrorenen Alt-Datasets `prc_hicp_manr` nutzt die Pipeline das aktuelle ECOICOP-v2-Dataset `prc_hicp_minr` (`unit=RCH_A&coicop18=TOTAL`) für nahtlose Zeitreihen ab 2015 bis zum jeweils neuesten Monat.
- **Ländercode-Normalisierung:** Einheitlich auf ISO-2 + Aggregate (`GR`, `RO`, `EA20`, `EU27`) über Eurostat (`EL`, `EU27_2020`), EZB (`U2`, `GR`), AMECO (`GRC`, `ROM`, `DEU`) und GISCO (`EL`).
- **EZB-Leitzinsen (`FM/...DFR.LEV`):** Die EZB liefert Änderungsdaten an unregelmäßigen Beschlusstagen; `stepFillDailyRatesToMonthly` überführt sie verlustfrei auf ein monatliches `YYYY-MM`-Raster für exakte Realzins-Berechnungen gegen den monatlichen HVPI.
- **Bundesbank-CSV:** Semikolon-getrennt mit UTF-8-BOM, Metadaten-Kopfzeilen und deutschem Dezimalkomma (`3,41`).
- **AMECO-Prognosen:** Reales BIP (`OVGD`, Niveau zu 2020-Preisen) wird exakt in jährliches reales Wachstum (%) umgerechnet; Prognosejahre werden ab dem laufenden Jahr per `isForecast: true` markiert und im Chart gestrichelt + schattiert dargestellt.
- **GISCO-Karten:** Überseegebiete außerhalb Kontinentaleuropas (z. B. Französisch-Guayana, Réunion) werden sauber herausgefiltert, damit Apache ECharts optimal auf Europa zoomt.
