import {
  GEO_ENTITIES,
  getGeoLabel,
  t,
  type Locale,
} from '@eu-wirtschaft/core';
import { SERIES_COLORS } from '../constants/colors';

interface GeoChipPickerProps {
  activeGeos: string[];
  availableGeos: string[];
  lang: Locale;
  selectId: string;
  selectAriaLabel: { de: string; en: string };
  addPlaceholder: { de: string; en: string };
  maxCount?: number;
  disabled?: boolean;
  onAdd: (code: string) => void;
  onRemove: (code: string) => void;
}

/**
 * Shared country/region chip bar + add-select control (eliminates duplication across CompareTab & ForecastsTab, ARCH-13).
 */
export function GeoChipPicker({
  activeGeos,
  availableGeos,
  lang,
  selectId,
  selectAriaLabel,
  addPlaceholder,
  maxCount = 7,
  disabled = false,
  onAdd,
  onRemove,
}: GeoChipPickerProps) {
  const selectableGeos = GEO_ENTITIES.filter(
    (g) => availableGeos.length === 0 || availableGeos.includes(g.code)
  );
  const addableGeos = selectableGeos.filter((g) => !activeGeos.includes(g.code));

  return (
    <div className="geo-chips-wrap">
      {activeGeos.map((code, idx) => (
        <span key={code} className="geo-chip">
          <span
            className="geo-chip-dot"
            style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }}
            aria-hidden="true"
          />
          <span>
            {code} · {getGeoLabel(code, lang)}
          </span>
          {!disabled && activeGeos.length > 1 && (
            <button
              type="button"
              aria-label={lang === 'de' ? `${code} entfernen` : `Remove ${code}`}
              onClick={() => onRemove(code)}
            >
              ×
            </button>
          )}
        </span>
      ))}

      {!disabled && addableGeos.length > 0 && activeGeos.length < maxCount && (
        <select
          id={selectId}
          className="terminal-select"
          value=""
          aria-label={lang === 'de' ? selectAriaLabel.de : selectAriaLabel.en}
          onChange={(e) => {
            if (e.target.value) onAdd(e.target.value);
          }}
        >
          <option value="">{lang === 'de' ? addPlaceholder.de : addPlaceholder.en}</option>
          {addableGeos.map((g) => (
            <option key={g.code} value={g.code}>
              {g.code} — {t(g.name, lang)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
