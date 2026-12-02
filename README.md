# EU Wirtschaft Explorer

Interaktive **EU-Makro-Workbench (GitHub Pages)** plus **eigener lokaler MCP-Server** auf Basis offener europäischer Statistik-APIs (**Eurostat, EZB, AMECO, Deutsche Bundesbank, EU Vocabularies/GISCO** – plus Welle-2-Adapter für **OECD** & **Destatis**).

- **Web-App (GitHub Pages):** Bewusst **ohne KI und ohne API-Key-Hürde** – dafür im modernen Dark-First Finanz- & Makro-Terminal-Look mit **geführtem Vergleichs- & Frage-Baukasten**, EU-27- & NUTS-2-Karten, offiziellen EU-Konjunkturprognosen bis 2028, zweisprachiger Oberfläche (**DE / EN**) und **leicht verständlichen, deterministischen Erklärungen** direkt aus den Zahlen.
- **KI-Lernfokus (MCP-Server):** Ein lokaler TypeScript-MCP-Server (`packages/mcp-server`), der exakt dieselben Zod-Schemas, Daten-Snapshots, Live-API-Fallbacks und Workbench-Deep-Links teilt.

---

## Live-Vorschau (GitHub Pages)

Nach dem Merge auf `main` und Aktivierung von **Settings → Pages → Source: GitHub Actions** läuft die App kostenlos unter:

`https://johnsweat.github.io/eu-wirtschaft-explorer/`

---

## Features im Überblick

1. **Überblick & 6 kuratierte Stories:** Kompakte KPI-Leiste (EA20-Inflation, EZB-Leitzins, Realzins, Bauzinsen DE, 10J-Bund, EU-27-Arbeitslosigkeit) plus 1-Klick-Einstieg in typische Fragestellungen (z. B. *„Inflation in AT, DE & ES vs. EZB-Leitzins seit 2021“*).
2. **Geführter Vergleichs- & Frage-Baukasten:** Satz-Baukasten (*„Vergleiche [Indikator] für [Länder] seit [Jahr] mit [Overlay]“*), komplett URL-synchronisiert für Share-Links und MCP-Deep-Links.
3. **EU- & NUTS-2-Regionenkarte:** Interaktive Apache-ECharts-Choropleth-Karte auf Basis amtlicher GISCO-Geodaten – umschaltbar zwischen EU-27-Staaten und NUTS-2-Regionen (inkl. Länderfokus z. B. alle 38 deutschen Regionen).
4. **Konjunkturprognosen bis 2028 (AMECO):** Offizielle Prognosen der EU-Kommission (reales BIP-Wachstum, Arbeitslosigkeit, Staatsschuldenquote vs. 60-%-Maastricht-Grenze, Haushaltssaldo vs. −3-%-Grenze) mit klarer visueller Trennung *Ist vs. Prognose*.
5. **Deutschland & Finanzmärkte:** Bundesbank-Bauzinsen (>10 J.) vs. 10J-Bundesanleihe vs. EZB-Leitzins inkl. live berechneter Korrelationen, Eurozone-10J-Anleihenrenditen, EUR/USD und DE NUTS-2-Spitzen-/Schlussregionen.
6. **Zweisprachiges Glossar (DE / EN):** Durchsuchbares Slide-Over-Glossar mit Alltagsbeispielen zu HVPI, EZB-Einlagefazilität, Realzins, Maastricht-Kriterien, NUTS-2 und SDMX.

---

## Datenquellen (Welle 1 aktiv, Welle 2 vorbereitet)

| Quelle | Welle | Endpunkte / Datasets | Auth |
| :--- | :---: | :--- | :--- |
| **Eurostat** | 1 | `prc_hicp_minr`, `namq_10_gdp`, `une_rt_m`, `nama_10r_2gdp`, `lfst_r_lfu3rt` | Kein Key |
| **EZB Data Portal** | 1 | `FM/...DFR.LEV`, `FM/...MRR_FR.LEV`, `EXR/M.USD.EUR.SP00.A`, `IRS/...` | Kein Key |
| **AMECO (EU-Kommission)** | 1 | `AME` (`OVGD`, `ZUTN`, `UDGGL`, `UBLGE` bis 2028) | Kein Key |
| **Deutsche Bundesbank** | 1 | `BBIM1` (Bauzinsen >10 J.), `BBSIS` (10J-Bund) | Kein Key |
| **EU Vocabularies / GISCO** | 1 | `NUTS_RG_20M_2024_4326_LEVL_0` & `LEVL_2` + ISO/NUTS Cross-Walk | Kein Key |
| **OECD Data Explorer** | 2 | Composite Leading Indicators (`DF_CLI`, aktivierbar mit `--include-wave2`) | Kein Key |
| **Destatis GENESIS v5.1** | 2 | DE-VPI-Detaildaten (`61111-0002`, aktiv per `DESTATIS_API_TOKEN`) | Kostenloser Token |

---

## Schnellstart (Lokal)

Voraussetzungen: **Node.js ≥ 22** und **pnpm ≥ 10**.

```bash
pnpm install
pnpm build
pnpm test

# Optional: Aktuelle Live-Daten direkt von Eurostat/EZB/AMECO/Bundesbank ziehen
pnpm pipeline:fetch

# Lokale Web-App starten
pnpm dev
```

---

## Lokalen MCP-Server einbinden (Claude Desktop / Cursor / Antigravity)

Der MCP-Server liegt unter [`packages/mcp-server`](packages/mcp-server) und arbeitet **hybrid**: Er liest blitzschnell aus den lokalen JSON-Snapshots (`apps/web/public/data/`) und unterstützt per `live: true` (oder automatischem Fallback) direkte Live-Abfragen an Eurostat, EZB, Bundesbank und AMECO.

1. Einmalig bauen:

```bash
pnpm install && pnpm build
```

2. In der MCP-Konfiguration deines KI-Clients eintragen (Pfad an dein lokales Repo anpassen):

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

- **Tools:**
  - `list_indicators` – Durchsucht den kompletten Indikator-Katalog inkl. API-Codes & Erklärungen
  - `query_series` – Lädt Zeitreihen oder NUTS-2-Daten (Snapshot oder `live: true`)
  - `compare_countries` – Vergleicht EU-Länder inkl. Ranking, Hoch/Tief, deterministischer Insights & Deep-Link
  - `compute_macro_stats` – Berechnet **Realzins** (`real_rate`), **Pearson-Korrelation** (`correlation`) oder **Maastricht-Check** (`maastricht_check`)
  - `build_workbench_link` – Generiert direkt eine klickbare GitHub-Pages-URL für exakt den besprochenen Chart
- **Resources:** `eu://glossary`, `eu://sources`, `eu://manifest`
- **Prompts:** `inflation_rate_check`, `country_macro_briefing`, `de_mortgage_vs_ecb`

---

## Weitere Architekturdetails

Siehe [`ARCHITECTURE.md`](ARCHITECTURE.md) für das Monorepo-Design, das Daten-Schema und den GitHub-Actions-Datenfluss.
