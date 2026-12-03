import { useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  EURO_AREA_CODE,
  GEO_ENTITIES,
  GEO_PRESETS,
  getGeoEntity,
  getGeoLabel,
  t,
  type IndicatorDefinition,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { SERIES_COLORS } from '../constants/colors';

interface QueryBuilderBarProps {
  state: WorkbenchState;
  indicators: readonly IndicatorDefinition[];
  activeGeos: string[];
  availableGeos: string[];
  onChange: (patch: Partial<WorkbenchState>) => void;
  lang: Locale;
}

const BASE_START_YEARS = ['2015', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025'];

export function QueryBuilderBar({
  state,
  indicators,
  activeGeos,
  availableGeos,
  onChange,
  lang,
}: QueryBuilderBarProps) {
  // Preserve multi-country EU selection when briefly inspecting a single-geo benchmark or OECD global series
  const lastEuMultiGeosRef = useRef<string[]>(
    state.geo.filter((g) => !getGeoEntity(g)?.isInternationalBenchmark).length > 1
      ? state.geo.filter((g) => !getGeoEntity(g)?.isInternationalBenchmark)
      : ['AT', 'DE', 'ES', EURO_AREA_CODE]
  );
  const currentIsInternational = state.indicator === 'oecd_cli';
  if (availableGeos.length > 1 && activeGeos.length > 1 && !currentIsInternational) {
    lastEuMultiGeosRef.current = activeGeos;
  }

  const timeSeriesIndicators = indicators;
  const overlayCandidates = timeSeriesIndicators.filter(
    (i) => i.isOverlayFriendly && i.id !== state.indicator
  );

  const isSingleGeoIndicator = availableGeos.length === 1;
  const selectableGeos = GEO_ENTITIES.filter(
    (g) => availableGeos.length === 0 || availableGeos.includes(g.code)
  );
  const addableGeos = selectableGeos.filter((g) => !activeGeos.includes(g.code));

  const startYearOptions = BASE_START_YEARS.includes(state.from)
    ? BASE_START_YEARS
    : [...BASE_START_YEARS, state.from].sort();

  const handleAddGeo = (code: string) => {
    if (!code || activeGeos.includes(code)) return;
    onChange({ geo: [...activeGeos, code].slice(0, 7) });
  };

  const handleRemoveGeo = (code: string) => {
    if (activeGeos.length <= 1) return;
    onChange({ geo: activeGeos.filter((g) => g !== code) });
  };

  return (
    <section
      className="query-builder"
      aria-label={lang === 'de' ? 'Geführter Vergleichs-Baukasten' : 'Guided Comparison Builder'}
    >
      <div className="sentence-row">
        <span className="sentence-word">{lang === 'de' ? 'Vergleiche' : 'Compare'}</span>

        <select
          id="builder-indicator-select"
          className="terminal-select accent-cyan"
          aria-label={lang === 'de' ? 'Hauptindikator' : 'Primary indicator'}
          value={state.indicator}
          onChange={(e) => {
            const nextInd = timeSeriesIndicators.find((i) => i.id === e.target.value);
            if (!nextInd) return;
            const nextIsSingle = nextInd.defaultGeo.length === 1;
            const nextIsOecd = nextInd.id === 'oecd_cli';
            let nextGeos: string[];
            if (nextIsSingle) {
              nextGeos = nextInd.defaultGeo;
            } else if (nextIsOecd) {
              nextGeos = activeGeos.some((g) => getGeoEntity(g)?.isInternationalBenchmark)
                ? activeGeos
                : nextInd.defaultGeo;
            } else if (isSingleGeoIndicator || currentIsInternational) {
              nextGeos = lastEuMultiGeosRef.current;
            } else {
              nextGeos = activeGeos.length > 0 ? activeGeos : nextInd.defaultGeo;
            }

            const nextOverlay =
              state.overlay === nextInd.id ||
              (nextIsOecd && (state.overlay === 'ecb_dfr' || state.overlay === 'ecb_mrr'))
                ? null
                : state.overlay;

            onChange({
              indicator: nextInd.id,
              overlay: nextOverlay,
              geo: nextGeos,
            });
          }}
        >
          {timeSeriesIndicators.map((ind) => (
            <option key={ind.id} value={ind.id}>
              {t(ind.shortTitle, lang)}
            </option>
          ))}
        </select>

        <span className="sentence-word">{lang === 'de' ? 'für' : 'for'}</span>

        <div className="geo-chips-wrap">
          {activeGeos.map((code, idx) => (
            <span key={code} className="geo-chip">
              <span
                className="geo-chip-dot"
                style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }}
              />
              <span>
                {code} · {getGeoLabel(code, lang)}
              </span>
              {!isSingleGeoIndicator && activeGeos.length > 1 && (
                <button
                  type="button"
                  aria-label={lang === 'de' ? `${code} entfernen` : `Remove ${code}`}
                  onClick={() => handleRemoveGeo(code)}
                >
                  ×
                </button>
              )}
            </span>
          ))}

          {!isSingleGeoIndicator && addableGeos.length > 0 && activeGeos.length < 7 && (
            <select
              id="builder-add-geo"
              className="terminal-select"
              value=""
              aria-label={lang === 'de' ? 'Land hinzufügen' : 'Add country'}
              onChange={(e) => handleAddGeo(e.target.value)}
            >
              <option value="">{lang === 'de' ? '+ Land / Region' : '+ Add country'}</option>
              {addableGeos.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.code} — {t(g.name, lang)}
                </option>
              ))}
            </select>
          )}
        </div>

        <span className="sentence-word">{lang === 'de' ? 'seit' : 'since'}</span>

        <select
          id="builder-from-select"
          className="terminal-select mono"
          aria-label={lang === 'de' ? 'Startjahr' : 'Start year'}
          value={state.from}
          onChange={(e) => onChange({ from: e.target.value })}
        >
          {startYearOptions.map((yr) => (
            <option key={yr} value={yr}>
              {yr}
            </option>
          ))}
        </select>

        <span className="sentence-word">{lang === 'de' ? 'mit' : 'overlaid with'}</span>

        <select
          id="builder-overlay-select"
          className="terminal-select accent-amber"
          aria-label={lang === 'de' ? 'Vergleichs-Overlay' : 'Overlay series'}
          value={state.overlay ?? 'none'}
          onChange={(e) =>
            onChange({ overlay: e.target.value === 'none' ? null : e.target.value })
          }
        >
          <option value="none">
            {lang === 'de' ? 'kein zweiter Indikator' : 'no second indicator'}
          </option>
          {overlayCandidates.map((ind) => (
            <option key={ind.id} value={ind.id}>
              {t(ind.shortTitle, lang)}
            </option>
          ))}
        </select>
      </div>

      <div className="presets-bar">
        {isSingleGeoIndicator ? (
          <div className="preset-group">
            <span className="badge badge-muted">
              {lang === 'de'
                ? `Einzelreihe (${availableGeos[0]} · ${getGeoLabel(availableGeos[0], lang)}) — nutze das Overlay für Vergleiche`
                : `Single-series benchmark (${availableGeos[0]} · ${getGeoLabel(availableGeos[0], lang)}) — use Overlay to compare`}
            </span>
          </div>
        ) : (
          <div className="preset-group">
            <span className="preset-label">
              {lang === 'de' ? 'Länder-Sets:' : 'Country sets:'}
            </span>
            {GEO_PRESETS.map((preset) => {
              const intlRequired = preset.geos.filter(
                (g) => getGeoEntity(g)?.isInternationalBenchmark
              );
              const validPresetGeos = preset.geos.filter(
                (g) => availableGeos.length === 0 || availableGeos.includes(g)
              );
              if (availableGeos.length > 0) {
                if (
                  intlRequired.length > 0 &&
                  !intlRequired.every((g) => availableGeos.includes(g))
                ) {
                  return null;
                }
                if (validPresetGeos.length < Math.ceil(preset.geos.length * 0.75)) {
                  return null;
                }
              }
              return (
                <button
                  key={preset.id}
                  id={`builder-preset-${preset.id}`}
                  type="button"
                  className="preset-btn"
                  onClick={() => onChange({ geo: validPresetGeos })}
                >
                  {t(preset.label, lang)}
                </button>
              );
            })}
          </div>
        )}

        <button
          id="builder-reset-btn"
          type="button"
          className="btn btn-ghost btn-xs"
          onClick={() =>
            onChange({
              indicator: 'hicp_inflation',
              overlay: 'ecb_dfr',
              geo: ['AT', 'DE', 'ES', EURO_AREA_CODE],
              from: '2021',
            })
          }
        >
          <RotateCcw size={12} />
          <span>
            {lang === 'de' ? 'Standard (AT/DE/ES vs. EZB)' : 'Reset (AT/DE/ES vs ECB)'}
          </span>
        </button>
      </div>
    </section>
  );
}
