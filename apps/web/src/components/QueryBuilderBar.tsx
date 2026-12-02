import { useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  EURO_AREA_CODE,
  GEO_ENTITIES,
  GEO_PRESETS,
  getGeoLabel,
  getWave1TimeSeriesIndicators,
  t,
  type Locale,
  type WorkbenchState,
} from '@eu-wirtschaft/core';
import { SERIES_COLORS } from '../constants/colors';

interface QueryBuilderBarProps {
  state: WorkbenchState;
  activeGeos: string[];
  availableGeos: string[];
  onChange: (patch: Partial<WorkbenchState>) => void;
  lang: Locale;
}

const BASE_START_YEARS = ['2015', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025'];

export function QueryBuilderBar({
  state,
  activeGeos,
  availableGeos,
  onChange,
  lang,
}: QueryBuilderBarProps) {
  // Preserve multi-country selection when briefly inspecting a single-geo benchmark (e.g. ecb_dfr or de_mortgage_10y)
  const lastMultiGeosRef = useRef<string[]>(
    state.geo.length > 1 ? state.geo : ['AT', 'DE', 'ES', EURO_AREA_CODE]
  );
  if (availableGeos.length > 1 && activeGeos.length > 1) {
    lastMultiGeosRef.current = activeGeos;
  }

  const timeSeriesIndicators = getWave1TimeSeriesIndicators().filter(
    (i) => !i.isForecastCapable
  );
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
            const nextGeos = nextIsSingle
              ? nextInd.defaultGeo
              : isSingleGeoIndicator
                ? lastMultiGeosRef.current
                : activeGeos.length > 0
                  ? activeGeos
                  : nextInd.defaultGeo;

            onChange({
              indicator: nextInd.id,
              overlay: state.overlay === nextInd.id ? null : state.overlay,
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
              const validPresetGeos = preset.geos.filter(
                (g) => availableGeos.length === 0 || availableGeos.includes(g)
              );
              if (validPresetGeos.length === 0) return null;
              return (
                <button
                  key={preset.id}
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
