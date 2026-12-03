import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertPlausibleTimeseriesSnapshot,
  fetchTextWithRetry,
  normalizeToMonthlyPeriod,
  parseBundesbankCsv,
  parseBundesbankDailyToMonthlyAvg,
  parseEurostatJsonStat,
  parseObsValue,
  parseSdmxCsv,
  stepFillDailyRatesToMonthly,
} from './fetch-utils.js';
import { parseDestatisCpiFfcsv } from './connectors/destatis.js';
import { resolveForecastStartYear } from './connectors/ameco.js';

describe('@eu-wirtschaft/data-pipeline parsers & guards', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strictly rejects empty/missing SDMX observations so "" never becomes 0 (DATA-01)', () => {
    expect(parseObsValue('')).toBeNull();
    expect(parseObsValue('   ')).toBeNull();
    expect(parseObsValue('.')).toBeNull();
    expect(parseObsValue('-')).toBeNull();
    expect(parseObsValue(':')).toBeNull();
    expect(parseObsValue('NaN')).toBeNull();
    expect(parseObsValue('0', 'M')).toBeNull();
    expect(parseObsValue('2.5', 'L')).toBeNull();
    expect(parseObsValue('0')).toBe(0);
    expect(parseObsValue('2.51', 'A')).toBe(2.51);
    expect(parseObsValue('3,41', undefined, true)).toBe(3.41);
  });

  it('parses Bundesbank monthly CSV and aggregates daily BBSIS/D yields into monthly averages (CALC-09 / DATA-04)', () => {
    const monthlySample = [
      '\uFEFF"";BBIM1.M.DE.B.A2C.P.R.A.2250.EUR.N;FLAGS',
      'Einheit;% p.a.;',
      'Stand vom;02.12.2026 11:51:29 Uhr;',
      '2025-01;3,41;',
      '2025-02;3,48;',
      '2025-03;.;',
    ].join('\n');

    const parsed = parseBundesbankCsv(monthlySample);
    expect(parsed.updatedAt).toBe('02.12.2026 11:51:29 Uhr');
    expect(parsed.points).toEqual([
      { period: '2025-01', value: 3.41 },
      { period: '2025-02', value: 3.48 },
    ]);

    const dailySample = [
      'Stand vom;03.12.2026;',
      '2026-11-02;2,40;',
      '2026-11-03;2,60;',
      '2026-11-04;.;',
      '2026-12-01;2,70;',
      '2026-12-02;2,80;',
    ].join('\n');
    const avg = parseBundesbankDailyToMonthlyAvg(dailySample, new Date('2026-12-03T12:00:00Z'));
    expect(avg.points).toEqual([
      { period: '2026-11', value: 2.5 },
      { period: '2026-12', value: 2.75, status: 'p' },
    ]);
  });

  it('parses RFC-4180 SDMX CSV with quoted commas cleanly', () => {
    const sample = [
      'KEY,REF_AREA,TIME_PERIOD,OBS_VALUE,TITLE',
      'IRS.M.DE.L,DE,2025-01,2.51,"Germany, 10-year yield"',
      'IRS.M.GR.L,GR,2015-07,,"Greece, missing capital controls"',
    ].join('\r\n');

    const rows = parseSdmxCsv(sample);
    expect(rows).toHaveLength(2);
    expect(parseObsValue(rows[0].OBS_VALUE)).toBe(2.51);
    expect(parseObsValue(rows[1].OBS_VALUE)).toBeNull();
  });

  it('decodes Eurostat JSON-stat 2.0, preserves Flash status flags (DATA-03), and throws on unexpected multi-size dims (DATA-06)', () => {
    const parsed = parseEurostatJsonStat({
      updated: '2026-12-01',
      id: ['freq', 'geo', 'time'],
      size: [1, 2, 2],
      value: { '0': 2.1, '1': 2.4, '2': 3.0 },
      status: { '1': 'e' },
      dimension: {
        freq: { category: { index: { M: 0 } } },
        geo: { category: { index: { DE: 0, AT: 1 }, label: { DE: 'Germany', AT: 'Austria' } } },
        time: { category: { index: { '2025-01': 0, '2025-02': 1 } } },
      },
    });
    expect(parsed.seriesByGeo.DE).toEqual([
      { period: '2025-01', value: 2.1 },
      { period: '2025-02', value: 2.4, status: 'e' },
    ]);
    expect(parsed.seriesByGeo.AT).toEqual([{ period: '2025-01', value: 3 }]);

    expect(() =>
      parseEurostatJsonStat({
        id: ['unit', 'geo', 'time'],
        size: [2, 1, 1],
        value: { '0': 1.0, '1': 2.0 },
        dimension: {
          unit: { category: { index: { A: 0, B: 1 } } },
          geo: { category: { index: { DE: 0 } } },
          time: { category: { index: { '2025-01': 0 } } },
        },
      })
    ).toThrow(/unexpected size 2/i);
  });

  it('step-fills ECB rates onto a monthly grid and marks the ongoing current month as provisional (CALC-13)', () => {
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
      '2025-05',
      new Date('2025-05-10T00:00:00Z')
    );
    expect(monthly).toEqual([
      { period: '2025-01', value: 3 },
      { period: '2025-02', value: 2.75 },
      { period: '2025-03', value: 2.75 },
      { period: '2025-04', value: 2.25 },
      { period: '2025-05', value: 2.25, status: 'p' },
    ]);
  });

  it('respects late-May AMECO Spring release cutoff across dates (CALC-17)', () => {
    expect(resolveForecastStartYear(2028, new Date('2026-05-10T00:00:00Z'))).toBe(2025);
    expect(resolveForecastStartYear(2028, new Date('2026-05-25T00:00:00Z'))).toBe(2026);
    expect(resolveForecastStartYear(2028, new Date('2026-12-03T00:00:00Z'))).toBe(2026);
  });

  it('rejects empty or truncated snapshots via assertPlausibleTimeseriesSnapshot (SEC-01 / DATA-02)', () => {
    const prev = {
      indicatorId: 'hicp_inflation',
      source: 'eurostat' as const,
      datasetCode: 'prc_hicp_minr',
      frequency: 'M' as const,
      unit: 'pct' as const,
      fetchedAt: '2026-12-01T00:00:00Z',
      series: {
        DE: [{ period: '2026-10', value: 2.0 }, { period: '2026-11', value: 2.1 }],
        AT: [{ period: '2026-10', value: 2.5 }, { period: '2026-11', value: 2.6 }],
      },
    };
    const truncated = { ...prev, series: { DE: [{ period: '2026-10', value: 2.0 }] } };
    expect(() => assertPlausibleTimeseriesSnapshot(truncated, prev)).toThrow(/rejected/i);
    expect(() => assertPlausibleTimeseriesSnapshot({ ...prev, series: {} }, prev)).toThrow(/0 geos/i);
  });

  it('does NOT retry permanent 404 responses (SEC-05 / DATA-07)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Not Found', { status: 404, statusText: 'Not Found' })
    );
    await expect(
      fetchTextWithRetry('https://example.org/data?secret=should_not_leak', { retries: 3 })
    ).rejects.toThrow('HTTP 404 Not Found for https://example.org/data');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('filters Destatis GENESIS ffcsv rows strictly to YoY % change without interleaving index levels', () => {
    const sampleFfcsv = [
      'time;2_variable_attribute_code;value_variable_code;value_variable_label;value',
      '2025;MONAT01;PREIS1;Verbraucherpreisindex;120,4',
      '2025;MONAT01;PREIS1_VJM;Veränderung zum Vorjahresmonat;2,3',
      '2025;MONAT01;PREIS1_VMM;Veränderung zum Vormonat;-0,2',
      '2025;MONAT02;PREIS1;Verbraucherpreisindex;120,9',
      '2025;MONAT02;PREIS1_VJM;Veränderung zum Vorjahresmonat;2,5',
      '2025;MONAT03;PREIS1_VJM;Veränderung zum Vorjahresmonat;.',
    ].join('\n');

    expect(parseDestatisCpiFfcsv(sampleFfcsv)).toEqual([
      { period: '2025-01', value: 2.3 },
      { period: '2025-02', value: 2.5 },
    ]);
  });
});
