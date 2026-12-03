import {
  EURO_AREA_CODE,
  classifyRealRate,
  computeRealInterestRateSeries,
  computeSeriesStats,
  formatNumber,
  formatPeriodLabel,
  formatSignedDelta,
  formatUnitValue,
  selectEuroAreaSeries,
  type DataPoint,
  type IndicatorDataset,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';

interface KpiStripProps {
  datasets: Record<string, IndicatorDataset>;
  lang: Locale;
  onNavigate: (patch: Partial<WorkbenchState>) => void;
}

interface KpiTile {
  id: string;
  label: { de: string; en: string };
  geoTag: string;
  valueText: string;
  periodText: string;
  deltaText: string;
  deltaTone: 'positive' | 'negative' | 'neutral';
  explainLine: { de: string; en: string };
  target: Partial<WorkbenchState>;
}

function formatPeriodWithStatus(pt: DataPoint, lang: Locale): string {
  const base = formatPeriodLabel(pt.period, lang);
  if (pt.status === 'e') return `${base} · Flash`;
  if (pt.status === 'p') return `${base} · ${lang === 'de' ? 'vorl.' : 'prov.'}`;
  return base;
}

export function KpiStrip({ datasets, lang, onNavigate }: KpiStripProps) {
  const tiles: KpiTile[] = [];
  const since2019 = lang === 'de' ? 's. 2019' : 'vs 2019';

  const hicp = datasets.hicp_inflation?.series[EURO_AREA_CODE];
  const hicpStats = hicp ? computeSeriesStats(hicp, '2021') : null;
  if (hicpStats) {
    const distTarget = hicpStats.latest.value - 2.0;
    tiles.push({
      id: 'kpi-ea21-hicp',
      label: { de: 'Inflation (HVPI)', en: 'Inflation (HICP)' },
      geoTag: EURO_AREA_CODE,
      valueText: formatUnitValue(hicpStats.latest.value, 'pct', lang),
      periodText: formatPeriodWithStatus(hicpStats.latest, lang),
      deltaText: `${distTarget >= 0 ? '+' : ''}${formatNumber(distTarget, lang, 1)} ${lang === 'de' ? 'vs. 2 %' : 'vs 2%'}`,
      deltaTone:
        Math.abs(distTarget) <= 0.4 ? 'positive' : 'negative',
      explainLine: {
        de: 'EZB-Ziel liegt bei 2,0 % – Vergleich AT/DE/ES öffnen',
        en: 'ECB target sits at 2.0% — open AT/DE/ES comparison',
      },
      target: {
        tab: 'compare',
        indicator: 'hicp_inflation',
        overlay: 'ecb_dfr',
        geo: ['AT', 'DE', 'ES', EURO_AREA_CODE],
        from: '2021',
      },
    });
  }

  const dfr = selectEuroAreaSeries(datasets.ecb_dfr);
  const dfrStats = dfr ? computeSeriesStats(dfr, '2021') : null;
  if (dfrStats) {
    tiles.push({
      id: 'kpi-ecb-dfr',
      label: { de: 'EZB-Leitzins (DFR)', en: 'ECB Policy Rate' },
      geoTag: lang === 'de' ? 'EZB' : 'ECB',
      valueText: formatUnitValue(dfrStats.latest.value, 'pct', lang),
      periodText: formatPeriodWithStatus(dfrStats.latest, lang),
      deltaText: `${lang === 'de' ? 'Hoch' : 'Peak'} ${formatUnitValue(dfrStats.max.value, 'pct', lang)}`,
      deltaTone: 'neutral',
      explainLine: {
        de: 'Einlagefazilität: Taktgeber für Tagesgeld & Kredite',
        en: 'Deposit facility: anchor for Euro Area rates',
      },
      target: {
        tab: 'compare',
        indicator: 'ecb_dfr',
        overlay: 'hicp_inflation',
        geo: [EURO_AREA_CODE],
        from: '2021',
      },
    });
  }

  if (hicp && dfr) {
    const realSeries = computeRealInterestRateSeries(dfr, hicp, '2021', EURO_AREA_CODE);
    const latestReal = realSeries[realSeries.length - 1];
    if (latestReal) {
      const stance = classifyRealRate(latestReal.realRate, lang);
      tiles.push({
        id: 'kpi-real-rate',
        label: { de: 'Ex-post-Realzins', en: 'Ex-Post Real Rate' },
        geoTag: lang === 'de' ? 'DFR−HVPI' : 'DFR−HICP',
        valueText: formatSignedDelta(latestReal.realRate, 'pct', lang, 2),
        periodText: formatPeriodLabel(latestReal.period, lang),
        deltaText: stance.shortLabel,
        deltaTone:
          stance.tone === 'good'
            ? 'positive'
            : stance.tone === 'bad'
              ? 'negative'
              : 'neutral',
        explainLine: {
          de: 'Leitzins minus Inflation (Euroraum, vs. r* ≈ 0 %)',
          en: 'Policy rate minus inflation (Euro Area, vs r* ≈ 0%)',
        },
        target: {
          tab: 'compare',
          indicator: 'hicp_inflation',
          overlay: 'ecb_dfr',
          geo: [EURO_AREA_CODE, 'DE', 'AT', 'ES'],
          from: '2021',
        },
      });
    }
  }

  const mortgage = datasets.de_mortgage_10y?.series.DE;
  const mortStats = mortgage ? computeSeriesStats(mortgage, '2019') : null;
  if (mortStats) {
    const atPeak = Math.abs(mortStats.deltaFromPeak) < 0.05;
    tiles.push({
      id: 'kpi-de-mortgage',
      label: { de: 'Bauzinsen (>10J)', en: 'DE Mortgages (>10Y)' },
      geoTag: 'DE',
      valueText: formatUnitValue(mortStats.latest.value, 'pct', lang),
      periodText: formatPeriodWithStatus(mortStats.latest, lang),
      deltaText: atPeak
        ? lang === 'de'
          ? 'Am Hoch s. 2019'
          : 'At peak s. 2019'
        : `${formatSignedDelta(mortStats.deltaFromPeak, 'pct', lang)} ${lang === 'de' ? 'v. Hoch' : 'off peak'}`,
      deltaTone: atPeak ? 'neutral' : mortStats.deltaFromPeak < 0 ? 'positive' : 'negative',
      explainLine: {
        de: 'Bundesbank Neugeschäft – folgen 10J-Bundesanleihen',
        en: 'Bundesbank new business — tracks 10Y Bund yields',
      },
      target: {
        tab: 'germany',
        deFocus: 'rates',
        from: '2019',
      },
    });
  }

  const bund = datasets.de_bund_10y?.series.DE;
  const bundStats = bund ? computeSeriesStats(bund, '2019') : null;
  if (bundStats) {
    tiles.push({
      id: 'kpi-de-bund',
      label: { de: '10J-Bundesanleihe', en: '10Y German Bund' },
      geoTag: 'DE',
      valueText: formatUnitValue(bundStats.latest.value, 'pct', lang),
      periodText: formatPeriodWithStatus(bundStats.latest, lang),
      deltaText: `${formatSignedDelta(bundStats.deltaFromStart, 'pct', lang)} ${since2019}`,
      deltaTone: 'neutral',
      explainLine: {
        de: 'Monatsmittel (BBSIS) – Referenzzins für langfristige Kredite',
        en: 'Monthly avg (BBSIS) — benchmark long-term risk-free yield',
      },
      target: {
        tab: 'germany',
        deFocus: 'rates',
        from: '2019',
      },
    });
  }

  const unemp = datasets.unemployment_m?.series.EU27;
  const unempStats = unemp ? computeSeriesStats(unemp, '2019') : null;
  if (unempStats) {
    tiles.push({
      id: 'kpi-eu-unemp',
      label: { de: 'Arbeitslosigkeit', en: 'Unemployment' },
      geoTag: 'EU-27',
      valueText: formatUnitValue(unempStats.latest.value, 'pct', lang),
      periodText: formatPeriodWithStatus(unempStats.latest, lang),
      deltaText: `${formatSignedDelta(unempStats.deltaFromStart, 'pct', lang)} ${since2019}`,
      deltaTone: unempStats.deltaFromStart <= 0 ? 'positive' : 'negative',
      explainLine: {
        de: 'Harmonisierte ILO-Quote für faire EU-Vergleiche',
        en: 'Harmonized ILO rate for EU-wide comparisons',
      },
      target: {
        tab: 'compare',
        indicator: 'unemployment_m',
        overlay: null,
        geo: ['DE', 'AT', 'NL', 'PL', 'FR', 'ES', 'EU27'],
        from: '2015',
      },
    });
  }

  return (
    <section className="kpi-grid" aria-label={lang === 'de' ? 'Kernkennzahlen' : 'Key Indicators'}>
      {tiles.map((tile) => (
        <button
          key={tile.id}
          id={tile.id}
          type="button"
          className="kpi-card"
          onClick={() => onNavigate(tile.target)}
        >
          <div className="kpi-top">
            <span className="kpi-label">{lang === 'de' ? tile.label.de : tile.label.en}</span>
            <span className="kpi-geo-tag">{tile.geoTag}</span>
          </div>
          <div className="kpi-value">{tile.valueText}</div>
          <div className="kpi-meta">
            <span>{tile.periodText}</span>
            <span className={`kpi-delta ${tile.deltaTone}`}>{tile.deltaText}</span>
          </div>
          <div className="kpi-explain-line">
            {lang === 'de' ? tile.explainLine.de : tile.explainLine.en}
          </div>
        </button>
      ))}
    </section>
  );
}
