# Architektur — `eu-wirtschaft-explorer`

## Leitprinzipien

1. **Ein gemeinsames TypeScript/Zod-Core-Paket für alle Schichten:**
   Daten-Pipeline (GitHub Actions), statische Web-App (GitHub Pages) und lokaler MCP-Server importieren denselben Indikator-Katalog, dieselben Zod-Schemas (inkl. strikter Perioden-, Geo- und Label-Validierung), dieselbe Länder-/NUTS-Mapping-Tabelle (`isEcbRateApplicable`) und dieselbe deterministische Analyse- & Deep-Link-Logik aus `@eu-wirtschaft/core`.
2. **Statische, kostenfreie, datenschutzfreundliche Web-App:**
   Die Web-App enthält bewusst keinen LLM-Chat, benötigt weder Backend noch API-Keys, hostet alle Webfonts lokal (`@fontsource`) und schützt sich durch eine strikte Content-Security-Policy (`connect-src 'self'; font-src 'self'`).
3. **Hybrid-Zugriff im MCP-Server:**
   Der MCP-Server liest standardmäßig aus den vorab normalisierten JSON-Snapshots (`apps/web/public/data/`) mit strukturierter Provenance (`fetchedAt`, `ageDays`, `stale`) und kann über `@eu-wirtschaft/data-pipeline/live` gezielt Live-Abfragen mit knappem Timeout-Budget (8 s, max. 1 Retry) ausführen.

## Monorepo-Übersicht

```text
packages/
  core/           Zod-Schemas, Perioden-Utilities, 7-Quellen-Katalog (22 Definitionen, 21 schlüsselfrei live),
                  EU-Vocabularies, Glossar, Analytics (Realzins, Maastricht, Niveau+Δ-Korrelation), Deep-Links
  data-pipeline/  Unified Connector Registry, SDMX/JSON-stat/Bundesbank/GISCO/OECD/Destatis-Fetcher,
                  Plausibilitäts-Gates, diff-freundliche JSON-Serialisierung & Live-Dispatcher
  mcp-server/     Stdio MCP-Server (registerTool/registerResource/registerPrompt, kompaktes JSON, hermetic Tests)
apps/
  web/            React 19 + Vite 6 + Tree-shaken Apache ECharts + selbstgehostete Fonts + Vanilla CSS
```

## Datenfluss, Plausibilitätsprüfung & Normalisierung

```text
Eurostat (JSON-stat 2.0 + ECOICOP v2) ─┐
EZB (SDMX 2.1 CSV)                    ─┤
AMECO via EZB AME (SDMX)              ─┼─► packages/data-pipeline ─► Zod + Plausibilitäts-Gate ─► apps/web/public/data/*.json
Bundesbank (DE-CSV BBIM1 + BBSIS/D)   ─┤   (Fallback auf Vor-Snapshot bei Upstream-Fehler)           │
GISCO (NUTS-0 & NUTS-2 2024)          ─┤                                                             ├─► GitHub Pages (apps/web)
OECD SDMX (CLI International)         ─┘                                                             └─► Lokaler MCP-Server
Destatis GENESIS v5.1 POST (optional Secret DESTATIS_API_TOKEN) ──► aktiviert sich automatisch
```

### Besonderheiten der EU-APIs (in der Pipeline gelöst)
- **Eurostat HICP ECOICOP v2 (2026):** Nutzt das aktive ECOICOP-v2-Dataset `prc_hicp_minr` (`unit=RCH_A`) für Gesamtinflation (`TOTAL`), Kerninflation (`TOT_X_NRG_FOOD`) und alle **4 disjunkten Hauptkomponenten** (`NRG`, `FOOD`, `IGD_NNRG`, `SERV`), inklusive Übernahme der Eurostat-Statusflags (`e` = Flash-Schätzung, `p` = vorläufig) und strenger Dimensionsprüfung (`size[i] === 1`).
- **Ländercode-Normalisierung & Euroraum-Beitrittsdaten:** Einheitlich auf ISO-2 + Aggregate (`GR`, `RO`, `EA21`, `EU27`, plus internationale Benchmarks `US`, `GB`, `JP`, `CN`, `G4E = DE/FR/IT/UK`, `G7`). `isEcbRateApplicable(code, period)` stellt sicher, dass EZB-Realzinsen nur für Euroraum-Mitglieder ab ihrem Euro-Beitritt (z. B. `HR` ab `2023-01`, `BG` ab `2026-01`) berechnet werden.
- **EZB-Leitzinsen (`FM/...DFR.LEV`) & Staatsanleihen (`IRS`):** Leitzinsen werden via `stepFillDailyRatesToMonthly` auf den jeweils zum Monatsende gültigen Satz je `YYYY-MM` abgebildet (laufender Kalendermonat mit `status: "p"` markiert). Bei `IRS` verhindert `parseObsValue` das Umwandeln fehlender Werte (z. B. Griechenland `2015-07` während der Kapitalverkehrskontrollen) in `0`; Dual-Währungs-Länder werden zugunsten von `EUR` dedupliziert.
- **Bundesbank-CSV (`BBIM1` & `BBSIS/D`):** Semikolon-getrennt mit UTF-8-BOM und deutschem Dezimalkomma. Für `de_bund_10y` werden die täglichen `BBSIS/D`-Renditen zu echten Monatsdurchschnitten aggregiert (konsistent zu EZB-IRS-Monatsmitteln statt Monatsendstand `WZ9826`).
- **OECD SDMX CLI (`OECD.SDD.STES,DSD_STES@DF_CLI,`):** Verwendet die offene (nicht versionsgepinnte) Datenfluss-Referenz mit `Accept-Language: en` und bewahrt bei temporären Rate-Limits oder `--skip-oecd` automatisch den bestehenden Snapshot.
- **Destatis GENESIS v5.1 (`destatis_cpi`):** Ruft Tabelle `61111-0002` (nationaler VPI-Gesamtindex) per HTTPS-`POST` (`application/x-www-form-urlencoded`, `redirect: 'error'`) an `https://genesis.destatis.de/genesisWS/rest/2020/data/tablefile` ab.
- **AMECO-Prognosen:** Reales BIP (`OVGD`) wird exakt in jährliches reales Wachstum (%) umgerechnet; die Prognosegrenze berücksichtigt den EU-Frühjahrs-Release-Zyklus (Stichtag 20. Mai) und trennt historische Ist-Werte sauber von Prognosejahren (`isForecast: true`).
- **GISCO-Karten (NUTS 2024):** Überseegebiete außerhalb Kontinentaleuropas werden aus dem Karten-Viewport gefiltert (**236 kontinentale NUTS-2-Polygone** für BIP/Kopf, **233** mit vorliegenden Arbeitslosenquoten; die **8 EU-Überseeregionen** `ES70`, `PT20`, `PT30`, `FRY1`–`FRY5` werden im Frontend transparent in einer eigenen Tabelle unterhalb der Karte ausgewiesen).
- **Gehärtete CI/CD-Workflows:** Alle GitHub Actions sind auf 40-stellige Commit-SHAs gepinnt; `update-data.yml` trennt Datenabruf + Build/Test-Verifikation (`contents: read`) strikt vom Commit-Job (`contents: write` mit `git pull --rebase`); `deploy-pages.yml` prüft Tests vor dem Build und beschränkt `pages: write` + `id-token: write` ausschließlich auf den `deploy`-Job.
