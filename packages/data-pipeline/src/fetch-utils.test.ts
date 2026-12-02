import { describe, expect, it } from 'vitest';
import {
  normalizeToMonthlyPeriod,
  parseBundesbankCsv,
  parseEurostatJsonStat,
  parseSdmxCsv,
  stepFillDailyRatesToMonthly,
} from './fetch-utils.js';
import { parseDestatisCpiFfcsv } from './connectors/destatis.js';

describe('@eu-wirtschaft/data-pipeline parsers', () => {
  it('parses Bundesbank semicolon CSV with German decimal commas and metadata lines', () => {
    const sample = [
      '\uFEFF"";BBIM1.M.DE.B.A2C.P.R.A.2250.EUR.N;FLAGS',
      'Einheit;% p.a.;',
      'Stand vom;02.12.2026 11:51:29 Uhr;',
      '2025-01;3,41;',
      '2025-02;3,48;',
      '2025-03;.;',
    ].join('\n');

    const parsed = parseBundesbankCsv(sample);
    expect(parsed.updatedAt).toBe('02.12.2026 11:51:29 Uhr');
    expect(parsed.points).toEqual([
      { period: '2025-01', value: 3.41 },
      { period: '2025-02', value: 3.48 },
    ]);
  });

  it('parses RFC-4180 SDMX CSV with quoted commas cleanly', () => {
    const sample = [
      'KEY,REF_AREA,TIME_PERIOD,OBS_VALUE,TITLE',
      'IRS.M.DE.L,DE,2025-01,2.51,"Germany, 10-year yield"',
      'IRS.M.AT.L,AT,2025-01,2.91,"Austria, 10-year yield"',
    ].join('\r\n');

    const rows = parseSdmxCsv(sample);
    expect(rows).toHaveLength(2);
    expect(rows[0].REF_AREA).toBe('DE');
    expect(rows[0].TITLE).toBe('Germany, 10-year yield');
  });

  it('decodes Eurostat JSON-stat 2.0 sparse values across geo x time', () => {
    const parsed = parseEurostatJsonStat({
      updated: '2026-12-01',
      id: ['freq', 'geo', 'time'],
      size: [1, 2, 2],
      value: { '0': 2.1, '1': 2.4, '2': 3.0 },
      dimension: {
        freq: { category: { index: { M: 0 } } },
        geo: { category: { index: { DE: 0, AT: 1 }, label: { DE: 'Germany', AT: 'Austria' } } },
        time: { category: { index: { '2025-01': 0, '2025-02': 1 } } },
      },
    });
    expect(parsed.seriesByGeo.DE).toEqual([
      { period: '2025-01', value: 2.1 },
      { period: '2025-02', value: 2.4 },
    ]);
    expect(parsed.seriesByGeo.AT).toEqual([{ period: '2025-01', value: 3 }]);
  });

  it('step-fills irregular ECB rate decision dates onto a continuous monthly grid and handles quarterly/year inputs', () => {
    expect(normalizeToMonthlyPeriod('2025')).toBe('2025-01');
    expect(normalizeToMonthlyPeriod('2025-Q1')).toBe('2025-01');
    expect(normalizeToMonthlyPeriod('2025-Q3')).toBe('2025-07');

    const monthly = stepFillDailyRatesToMonthly(
      [
        { date: '2024-12-18', value: 3.0 },
        { date: '2025-02-05', value: 2.75 },
        { date: '2025-04-23', value: 2.25 },
      ],
      '2025-Q1',
      '2025-05'
    );
    expect(monthly).toEqual([
      { period: '2025-01', value: 3 },
      { period: '2025-02', value: 2.75 },
      { period: '2025-03', value: 2.75 },
      { period: '2025-04', value: 2.25 },
      { period: '2025-05', value: 2.25 },
    ]);
  });

  it('filters Destatis GENESIS ffcsv rows strictly to YoY % change without interleaving index levels', () => {
    const sampleFfcsv = [
      'time;2_variable_attribute_code;value_variable_code;value_variable_label;value',
      '2025;MONAT01;PREIS1;Verbraucherpreisindex;120,4',
      '2025;MONAT01;PREIS1_VJM;Veränderung zum Vorjahresmonat;2,3',
      '2025;MONAT01;PREIS1_VMM;Veränderung zum Vormonat;-0,2',
      '2025;MONAT02;PREIS1;Verbraucherpreisindex;120,9',
      '2025;MONAT02;PREIS1_VJM;Veränderung zum Vorjahresmonat;2,5',
    ].join('\n');

    expect(parseDestatisCpiFfcsv(sampleFfcsv)).toEqual([
      { period: '2025-01', value: 2.3 },
      { period: '2025-02', value: 2.5 },
    ]);
  });
});
