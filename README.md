# EU Wirtschaft Explorer

Interaktive **EU-Makro-Workbench (GitHub Pages)** plus **eigener lokaler MCP-Server** auf Basis offener europäischer & internationaler Statistik-APIs (**Eurostat, EZB, AMECO, Deutsche Bundesbank, OECD, EU Vocabularies/GISCO** – plus optionaler **Destatis GENESIS**-Adapter).

- **Web-App (GitHub Pages):** Bewusst **ohne KI, ohne API-Key-Hürde und ohne externe Font-/Tracking-Aufrufe** (selbstgehostete IBM-Plex-Fonts + strikte Content-Security-Policy) – im Dark-First Finanz- & Makro-Terminal-Look mit **geführtem Vergleichs- & Frage-Baukasten**, EU-27- & NUTS-2-Karten, offiziellen EU-Konjunkturprognosen bis 2028, OECD-Frühindikatoren (EU vs. USA/UK/Japan/G7), allen 4 disjunkten HVPI-Hauptgruppen, zweisprachiger Oberfläche (**DE / EN**) und **leicht verständlichen, deterministischen Erklärungen** direkt aus den Zahlen.
- **KI-Lernfokus (MCP-Server):** Ein lokaler TypeScript-MCP-Server (`packages/mcp-server`), der exakt dieselben Zod-Schemas, Daten-Snapshots, Live-API-Fallbacks und Workbench-Deep-Links teilt.

---

## Live-Website (GitHub Pages)

Die App läuft automatisch aktualisiert über GitHub Actions & GitHub Pages unter:

`https://johnsweat.github.io/eu-wirtschaft-explorer/`

*(Voraussetzung bei eigenem Fork: Unter **Settings → Pages → Source** auf **GitHub Actions** umstellen.)*

---

## Features im Überblick (21 aktive Live-Datasets)

1. **Überblick & 8 kuratierte Stories:** Kompakte KPI-Leiste (EA21-Inflation inkl. Flash-Kennzeichnung, EZB-Leitzins, Ex-post-Realzins, Bauzinsen DE, 10J-Bund-Monatsmittel, EU-27-Arbeitslosigkeit) plus 1-Klick-Einstieg in 8 zentrale Fragestellungen.
2. **Geführter Vergleichs- & Frage-Baukasten:** Satz-Baukasten (*„Vergleiche [Indikator] für [Länder] seit [Jahr] mit [Overlay]“*) für alle Zeitreihen (inkl. Kerninflation, Energie, Lebensmittel, Industriegüter o. E., Dienstleistungen & OECD CLI mit USA/UK/Japan/China/G7), URL-synchronisiert mit isoliertem Tab-State (`indicator`, `fc`, `deFocus`, `mapIndicator`) und Euroraum-geprüftem Ex-post-Realzins.
3. **EU- & NUTS-2-Regionenkarte:** Interaktive Apache-ECharts-Choropleth-Karte auf Basis amtlicher GISCO-NUTS-2024-Geodaten – umschaltbar zwischen EU-27-Staaten (inkl. zielzentrierter 2-%-Inflationsskala) und **236 kontinentalen NUTS-2-Regionen** (P5–P95-Perzentil-Farbskala bei BIP/Kopf) plus separater Auflistung der 8 EU-Überseeregionen (`ES70`, `PT20`, `PT30`, `FRY1`–`FRY5`).
4. **Konjunkturprognosen bis 2028 (AMECO) + OECD-Frühindikatoren (CLI):** Offizielle Prognosen der EU-Kommission (reales BIP-Wachstum, Arbeitslosigkeit, Staatsschuldenquote vs. 60-%-Maastricht-Grenze, Haushaltssaldo vs. −3-%-Grenze mit getrennter Ist- & Prognose-Bewertung sowie Aggregat-Hinweis für `EA21`/`EU27`) plus **OECD Composite Leading Indicator**.
5. **Deutschland & Finanzmärkte + HVPI-Hauptgruppen:** Bundesbank-Bauzinsen (>10 J.) vs. 10J-Bundesanleihe (Monatsmittel aus `BBSIS/D`) vs. EZB-Leitzins inkl. Niveau- & Monatsänderungs-Korrelation (`r` + `Δ m/m`), **Teuerungsraten aller 4 disjunkten HVPI-Hauptgruppen** (Energie, Lebensmittel, Industriegüter o. E., Dienstleistungen) plus Gesamt & Kernrate, 10J-Staatsanleihen (EU-27), EUR/USD, DE NUTS-2-Regionen und optionaler Destatis-GENESIS-Integration.
6. **Zweisprachiges Glossar (DE / EN):** Durchsuchbares natives `<dialog>`-Glossar (15 Begriffe) mit Tastatur-Fokusfalle und Alltagsbeispielen.

---

## Datenquellen (6/7 live schlüsselfrei aktiv, 1 optional per kostenlosem Token)

| Quelle | Status | Endpunkte / Datasets | Auth |
| :--- | :---: | :--- | :--- |
| **Eurostat** | Live | `prc_hicp_minr` (`TOTAL`, `TOT_X_NRG_FOOD`, `NRG`, `FOOD`, `IGD_NNRG`, `SERV`), `namq_10_gdp`, `une_rt_m`, `nama_10r_2gdp`, `lfst_r_lfu3rt` | Kein Key |
| **EZB Data Portal** | Live | `FM/...DFR.LEV`, `FM/...MRR_FR.LEV`, `EXR/M.USD.EUR.SP00.A`, `IRS/...` (alle 27 EU-Staaten) | Kein Key |
| **AMECO (EU-Kommission)** | Live | `AME` (`OVGD`, `ZUTN`, `UDGGL`, `UBLGE` bis 2028) | Kein Key |
| **Deutsche Bundesbank** | Live | `BBIM1` (Bauzinsen >10 J.), `BBSIS/D` (tägliche 10J-Bund-Renditen als Monatsmittel) | Kein Key |
| **EU Vocabularies / GISCO** | Live | `NUTS_RG_20M_2024_4326_LEVL_0` (27) & `LEVL_2` (236 kontinental) + ISO/NUTS Cross-Walk | Kein Key |
| **OECD Data Explorer** | Live | Composite Leading Indicators (`OECD.SDD.STES,DSD_STES@DF_CLI,` — neuste Version, DE, FR, IT, ES, G4E, G7, US, GB, JP, CN) | Kein Key |
| **Destatis GENESIS v5.1** | Opt. Secret | Nationaler DE-VPI-Gesamtindex (`61111-0002`, POST an `genesis.destatis.de`, Secret `DESTATIS_API_TOKEN`) | Kostenloser Token |

---

## Schnellstart, CLI-Flags & Umgebungsvariablen

Voraussetzungen: **Node.js ≥ 22** und **pnpm ≥ 10**.

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test

# Aktuelle Live-Daten direkt von Eurostat/EZB/AMECO/Bundesbank/OECD/GISCO laden
pnpm pipeline:fetch

# Pipeline-CLI-Optionen:
#   --skip-oecd   Behält bestehenden OECD-Snapshot bei, überspringt OECD-Abruf
#   --out <dir>   Schreibt Snapshots in ein eigenes Ausgabeverzeichnis
pnpm --filter @eu-wirtschaft/data-pipeline run sync -- --skip-oecd

# Optional inkl. Destatis GENESIS (kostenloser API-Token)
DESTATIS_API_TOKEN=... pnpm pipeline:fetch

# Lokale Web-App starten
pnpm dev
```

### Umgebungsvariablen (Pipeline & MCP-Server)
- `DESTATIS_API_TOKEN`: Optionaler kostenloser GENESIS-Online-API-Token für Tabelle `61111-0002` (`destatis_cpi`).
- `EU_WIRTSCHAFT_DATA_DIR`: Optionaler Pfad zum Snapshot-Datenverzeichnis für den MCP-Server (Standard: `apps/web/public/data`).
- `EU_WIRTSCHAFT_PAGES_URL`: Optionale Basis-URL für generierte Deep-Links im MCP-Server (Standard: `manifest.basePagesUrl` bzw. GitHub-Pages-URL).

---

## Lokalen MCP-Server einbinden (Claude Desktop / Cursor / Antigravity)

Der MCP-Server liegt unter [`packages/mcp-server`](packages/mcp-server) und arbeitet **hybrid**: Er liest lokal aus den validierten JSON-Snapshots (`apps/web/public/data/`) mit voller Provenance-Metadaten-Ausgabe (`sources[]`) und unterstützt per `live: true` direkte Live-Abfragen (8 s Timeout-Budget).

1. Einmalig bauen:

```bash
pnpm install && pnpm build
```

2. In der MCP-Konfiguration deines KI-Clients eintragen (absoluten Pfad an dein lokales Repo anpassen):

```json
{
  "mcpServers": {
    "eu-wirtschaft-explorer": {
      "command": "node",
      "args": ["/ABSOLUTER/PFAD/ZU/eu-wirtschaft-explorer/packages/mcp-server/dist/index.js"]
    }
  }
}
```

### Verfügbare MCP-Tools, Resources & Prompts

- **Tools (alle mit `readOnlyHint: true`):**
  - `list_indicators` – Durchsucht den kompletten Indikator-Katalog inkl. `available`-Status, Zielwerten (`targetValue`), API-Codes & Erklärungen
  - `query_series` – Lädt Zeitreihen (inkl. `toPeriod`, `maxPointsPerGeo`, `hicp_neig`, `oecd_cli`) oder NUTS-2-Regionen (inkl. `geos: ["ALL"]`)
  - `compare_countries` – Vergleicht EU- & OECD-Volkswirtschaften inkl. `commonLatestPeriod`, `unit`, `higherIsBetter`, Ranking, Insights & Deep-Link
  - `compute_macro_stats` – Berechnet Euroraum-geprüften **Ex-post-Realzins** (`real_rate`), **Pearson-Korrelation** (`correlation`, Niveau `r` + Periodenänderungen `changesPearsonR` über M/Q/A) oder **Maastricht-Check** (`maastricht_check`, Ist + Prognose + Aggregat-Flag)
  - `build_workbench_link` – Generiert direkt eine klickbare GitHub-Pages-URL inkl. automatischer Tab-Wahl, `fc`-/`deFocus`-Parametern und voller `fromPeriod`
- **Resources:** `eu://glossary`, `eu://sources`, `eu://manifest`
- **Prompts (zweisprachig `de`/`en`):** `inflation_rate_check`, `country_macro_briefing`, `de_mortgage_vs_ecb`, `global_leading_indicators`

---

## Weitere Architekturdetails

Siehe [`ARCHITECTURE.md`](ARCHITECTURE.md) für das Monorepo-Design, Sicherheits- & Plausibilitätsprüfungen und den GitHub-Actions-Datenfluss.
