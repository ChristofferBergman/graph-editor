import { expect, it } from 'vitest';
import neo4j from 'neo4j-driver';
import { parseTemporal, temporalType } from './temporalCodec';
import type { TemporalType } from './temporalCodec';
import { editableType, editText, makeListDraft, parseList, propertyEqual } from './propertyCodec';
import { buildPatch, draftDirty, makeDraft, validateDraft } from '../../state/inspectorDraft';

const { Date: NeoDate, LocalTime, Time, LocalDateTime, DateTime, Duration } = neo4j.types;
const cases = [
  ['Date', '2028-02-29', new NeoDate(2028, 2, 29)],
  ['LocalTime', '23:59:59.000000015', new LocalTime(23, 59, 59, 15)],
  ['Time', '12:34:56.999999999-03:30', new Time(12, 34, 56, 999999999, -12600)],
  ['LocalDateTime', '2028-02-29T01:02:03.123456789', new LocalDateTime(2028, 2, 29, 1, 2, 3, 123456789)],
  ['DateTime', '2026-10-25T02:30:00.000000015+01:00[Europe/Stockholm]', new DateTime(2026, 10, 25, 2, 30, 0, 15, 3600, 'Europe/Stockholm')],
  ['Duration', '-P1M2DT0.000000015S', new Duration(neo4j.int(-1), neo4j.int(-2), neo4j.int(-1), neo4j.int(999999985))],
] as const;

it.each(cases)('round-trips native %s values and homogeneous lists without flattening', (type, text, expected) => {
  const parsed = parseTemporal(type, text);
  expect(temporalType(parsed)).toBe(type); expect(editableType(expected)).toBe(type);
  expect(propertyEqual(parsed, expected)).toBe(true);
  expect(propertyEqual(parseTemporal(type, editText(expected)), expected)).toBe(true);
  const list = makeListDraft([expected, parsed]); expect(list.elementType).toBe(type);
  expect(propertyEqual(parseList(list), [expected, parsed])).toBe(true);
});

it.each([1, 15, 123456789, 999999937, 999999999])('preserves %i nanoseconds exactly in times and datetimes', (nano) => {
  const fraction = String(nano).padStart(9, '0');
  for (const [type, text] of [['LocalTime', `01:02:03.${fraction}`], ['Time', `01:02:03.${fraction}+05:45:30`], ['LocalDateTime', `2026-11-30T01:02:03.${fraction}`], ['DateTime', `2026-11-30T01:02:03.${fraction}Z`]] as const) {
    const value = parseTemporal(type, text);
    expect(neo4j.isLocalTime(value) || neo4j.isTime(value) || neo4j.isLocalDateTime(value) || neo4j.isDateTime(value)).toBe(true);
    expect(String(Reflect.get(value as object, 'nanosecond'))).toBe(String(nano));
  }
});

it('supports Gregorian leap rules, year zero, BCE and expanded years independently of the browser calendar', () => {
  for (const text of ['0000-02-29', '-00001-12-31', '+10000-02-29', '+999999999-12-31', '-999999999-01-01']) {
    expect(propertyEqual(parseTemporal('Date', String(parseTemporal('Date', text))), parseTemporal('Date', text))).toBe(true);
  }
  expect(String(parseTemporal('DateTime', '+999999999-12-31T23:59:59.999999999+18:00'))).toContain('999999999');
  expect(String(parseTemporal('DateTime', '0000-02-29T00:00:00Z[UTC]'))).toContain('0000-02-29');
  expect(() => parseTemporal('DateTime', '+999999999-12-31T23:59:59Z[UTC]')).toThrow('browser calendar range');
});

it('distinguishes both occurrences of a DST overlap and rejects gaps or inconsistent offsets', () => {
  const first = parseTemporal('DateTime', '2026-10-25T02:30:00+02:00[Europe/Stockholm]');
  const second = parseTemporal('DateTime', '2026-10-25T02:30:00+01:00[Europe/Stockholm]');
  expect(propertyEqual(first, second)).toBe(false);
  for (const text of ['2026-10-25T02:30:00+03:00[Europe/Stockholm]', '2026-03-29T02:30:00+01:00[Europe/Stockholm]', '2026-03-29T02:30:00+02:00[Europe/Stockholm]']) expect(() => parseTemporal('DateTime', text)).toThrow('offset does not match');
  expect(() => parseTemporal('DateTime', '2026-11-30T12:30:00+01:00[No/Such_Zone]')).toThrow();
});

it.each([
  ['Date', '2026-02-29'], ['Date', '1900-02-29'], ['Date', '2026-04-31'], ['Date', '2026-13-01'], ['Date', '2026-01-00'],
  ['LocalTime', '24:00:00'], ['LocalTime', '23:60:00'], ['LocalTime', '23:59:60'], ['LocalTime', '12:30:00Z'],
  ['Time', '12:30:00'], ['Time', '12:30:00+18:00:01'], ['Time', '12:30:00+00:60'], ['Time', '12:30:00+19:00'],
  ['LocalDateTime', '2026-11-30T12:30:00+01:00'], ['DateTime', '2026-11-30T12:30:00'], ['DateTime', '2026-11-30T12:30:00[Europe/Stockholm]'],
  ['LocalTime', '12:30:00.1234567891'], ['Duration', 'PT0.1234567891S'], ['Duration', 'P0.5M'], ['Duration', 'P'], ['Duration', 'P1DT'], ['Duration', 'PT'],
] satisfies [TemporalType, string][])('rejects invalid or ambiguous %s input %s locally', (type, text) => {
  expect(() => parseTemporal(type, text)).toThrow();
});

it('parses signed/fractional durations exactly, without average-month or binary-float conversions', () => {
  const value = parseTemporal('Duration', '-P1Y2M3W4DT5H6M7.5S');
  expect(propertyEqual(value, new Duration(neo4j.int(-14), neo4j.int(-25), neo4j.int(-18368), neo4j.int(500000000)))).toBe(true);
  expect(String(parseTemporal('Duration', 'PT-0.000000001S'))).toBe('PT-0.000000001S');
  expect(String(parseTemporal('Duration', 'PT1.000000015S'))).toBe('PT1.000000015S');
  for (const text of ['P9007199254740993M', 'P-9007199254740993D', 'PT9223372036854775807S', 'PT-9223372036854775808S']) {
    const original = parseTemporal('Duration', text);
    expect(propertyEqual(parseTemporal('Duration', editText(original)), original)).toBe(true);
  }
  for (const text of ['PT9223372036854775808S', 'PT-9223372036854775808.1S', 'P9223372036854775808M']) expect(() => parseTemporal('Duration', text)).toThrow('64-bit');
});

it('preserves every untouched native temporal value, including zone-only driver objects, on unrelated saves', () => {
  const properties = Object.fromEntries([...cases.map(([key, , value]) => [key, value]), ['zoneOnly', new DateTime(2026, 11, 30, 12, 30, 0, 15, undefined, 'Europe/Stockholm')], ['name', 'A'], ['dates', cases.map(([, , value]) => value)]]);
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, { elementId: 'a', labels: [], properties });
  expect(draftDirty(draft)).toBe(false); expect(validateDraft(draft).properties.size).toBe(0);
  expect(buildPatch({ ...draft, rows: draft.rows.map((row) => row.key === 'name' ? { ...row, text: 'B' } : row) }).patch).toEqual({ name: 'B' });
  for (const [type, , value] of cases) expect(properties[type]).toBe(value);
});
