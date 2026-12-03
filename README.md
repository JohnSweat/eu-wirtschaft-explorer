# EU Wirtschaft Explorer

Interaktive **EU-Makro-Workbench (GitHub Pages)** plus **eigener lokaler MCP-Server** auf Basis offener europäischer & internationaler Statistik-APIs (**Eurostat, EZB, AMECO, Deutsche Bundesbank, OECD, EU Vocabularies/GISCO** – plus optionaler **Destatis GENESIS**-Adapter).

- **Web-App (GitHub Pages):** Bewusst **ohne KI und ohne API-Key-Hürde** – dafür im modernen Dark-First Finanz- & Makro-Terminal-Look mit **geführtem Vergleichs- & Frage-Baukasten**, EU-27- & NUTS-2-Karten, offiziellen EU-Konjunkturprognosen bis 2028, OECD-Frühindikatoren (EU vs. USA/UK/Japan/G7), Warenkorb-Inflationstreibern, zweisprachiger Oberfläche (**DE / EN**) und **leicht verständlichen, deterministischen Erklärungen** direkt aus den Zahlen.
- **KI-Lernfokus (MCP-Server):** Ein lokaler TypeScript-MCP-Server (`packages/mcp-server`), der exakt dieselben Zod-Schemas, Daten-Snapshots, Live-API-Fallbacks und Workbench-Deep-Links teilt.

---

## Live-Website (GitHub Pages)

Die App läuft automatisch aktualisiert über GitHub Actions & GitHub Pages unter:

`https://johnsweat.github.io/eu-wirtschaft-explorer/`

---

## Features im Überblick (Welle 1 + Welle 2)

1. **Überblick & 8 kuratierte Stories:** Kompakte KPI-Leiste (EA21-Inflation, EZB-Leitzins, Realzins, Bauzinsen DE, 10J-Bund, EU-27-Arbeitslosigkeit) plus 1-Klick-Einstieg in 8 zentrale Fragestellungen (inkl. OECD-Konjunkturfrühindikator & Inflations-Treiber).
2. **Geführter Vergleichs- & Frage-Baukasten:** Satz-Baukasten (*„Vergleiche [Indikator] für [Länder] seit [Jahr] mit [Overlay]“*) für alle Welle-1- & Welle-2-Zeitreihen (inkl. Kerninflation, Energie, Lebensmittel, Dienstleistungen & OECD CLI mit USA/UK/Japan/China/G7), komplett URL-synchronisiert.
3. **EU- & NUTS-2-Regionenkarte:** Interaktive Apache-ECharts-Choropleth-Karte auf Basis amtlicher GISCO-NUTS-2024-Geodaten – umschaltbar zwischen EU-27-Staaten (inkl. HVPI, Kerninflation & Energie) und 236 kontinentalen NUTS-2-Regionen (inkl. Länderfokus z. B. alle 38 deutschen Regionen).
4. **Konjunkturprognosen bis 2028 (AMECO) + OECD-Frühindikatoren (CLI):** Offizielle Prognosen der EU-Kommission (reales BIP-Wachstum, Arbeitslosigkeit, Staatsschuldenquote vs. 60-%-Maastricht-Grenze, Haushaltssaldo vs. −3-%-Grenze) plus **OECD Composite Leading Indicator** für DE, FR, USA, UK, Japan & G7.
5. **Deutschland & Finanzmärkte + Inflations-Treiber:** Bundesbank-Bauzinsen (>10 J.) vs. 10J-Bundesanleihe vs. EZB-Leitzins inkl. live berechneter Korrelationen, **Warenkorb-Zerlegung der Inflation** (Gesamt vs. Kernrate, Energie, Lebensmittel & Dienstleistungen nach Land), 10J-Staatsanleihen (EU-27), EUR/USD, DE NUTS-2-Regionen und optionaler Destatis-GENESIS-Integration.
6. **Zweisprachiges Glossar (DE / EN):** Durchsuchbares Slide-Over-Glossar (15 Begriffe) mit Alltagsbeispielen zu HVPI, Kerninflation, EZB-Einlagefazilität, Realzins, Maastricht-Kriterien, OECD CLI, NUTS-2 und SDMX.

---

## Datenquellen (6/7 live schlüsselfrei aktiv, 1 optional per kostenlosem Token)

| Quelle | Welle | Status | Endpunkte / Datasets | Auth |
| :--- | :---: | :---: | :--- | :--- |
| **Eurostat** | 1 + 2 | Live | `prc_hicp_minr` (`TOTAL`, `TOT_X_NRG_FOOD`, `NRG`, `FOOD`, `SERV`), `namq_10_gdp`, `une_rt_m`, `nama_10r_2gdp`, `lfst_r_lfu3rt` | Kein Key |
| **EZB Data Portal** | 1 | Live | `FM/...DFR.LEV`, `FM/...MRR_FR.LEV`, `EXR/M.USD.EUR.SP00.A`, `IRS/...` (alle 27 EU-Staaten) | Kein Key |
| **AMECO (EU-Kommission)** | 1 | Live | `AME` (`OVGD`, `ZUTN`, `UDGGL`, `UBLGE` bis 2028) | Kein Key |
| **Deutsche Bundesbank** | 1 | Live | `BBIM1` (Bauzinsen >10 J.), `BBSIS` (10J-Bund) | Kein Key |
| **EU Vocabularies / GISCO** | 1 | Live | `NUTS_RG_20M_2024_4326_LEVL_0` & `LEVL_2` + ISO/NUTS Cross-Walk | Kein Key |
| **OECD Data Explorer** | 2 | Live | Composite Leading Indicators (`OECD.SDD.STES,DSD_STES@DF_CLI,4.1` — DE, FR, IT, ES, G4E, G7, US, GB, JP, CN) | Kein Key |
| **Destatis GENESIS v5.1** | 2 | Opt. Secret | DE-VPI-Detaildaten (`61111-0002`, aktiviert sich automatisch über Repo-Secret `DESTATIS_API_TOKEN`) | Kostenloser Token |

---

## Schnellstart (Lokal)

Voraussetzungen: **Node.js ≥ 22** und **pnpm ≥ 10**.

```bash
pnpm install
pnpm build
pnpm test

# Optional: Aktuelle Live-Daten direkt von Eurostat/EZB/AMECO/Bundesbank/OECD ziehen
pnpm pipeline:fetch

# Optional inkl. Destatis GENESIS (kostenloser API-Token)
DESTATIS_API_TOKEN=... pnpm pipeline:fetch

# Lokale Web-App starten
pnpm dev
```

---

## Lokalen MCP-Server einbinden (Claude Desktop / Cursor / Antigravity)

Der MCP-Server liegt unter [`packages/mcp-server`](packages/mcp-server) und arbeitet **hybrid**: Er liest blitzschnell aus den lokalen JSON-Snapshots (`apps/web/public/data/`) und unterstützt per `live: true` (oder automatischem Fallback) direkte Live-Abfragen an Eurostat, EZB, AMECO, Bundesbank und OECD.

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
  - `list_indicators` – Durchsucht den kompletten Indikator-Katalog (Welle 1 + Welle 2) inkl. API-Codes & Erklärungen
  - `query_series` – Lädt Zeitreihen (inkl. `oecd_cli` & `hicp_core`/`energy`/`food`/`services`) oder NUTS-2-Daten (Snapshot oder `live: true`)
  - `compare_countries` – Vergleicht EU- & internationale OECD-Volkswirtschaften inkl. Ranking, Hoch/Tief, deterministischer Insights & Deep-Link
  - `compute_macro_stats` – Berechnet **Realzins** (`real_rate`), **Pearson-Korrelation** (`correlation`, inkl. Q↔M-Alignment) oder **Maastricht-Check** (`maastricht_check`)
  - `build_workbench_link` – Generiert direkt eine klickbare GitHub-Pages-URL für exakt den besprochenen Chart
- **Resources:** `eu://glossary`, `eu://sources`, `eu://manifest`
- **Prompts:** `inflation_rate_check`, `country_macro_briefing`, `de_mortgage_vs_ecb`, `global_leading_indicators`

---

## Weitere Architekturdetails

Siehe [`ARCHITECTURE.md`](ARCHITECTURE.md) für das Monorepo-Design, das Daten-Schema und den GitHub-Actions-Datenfluss.
