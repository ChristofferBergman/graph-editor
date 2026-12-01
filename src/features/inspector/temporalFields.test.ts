import { expect, it } from 'vitest';
import { calendarDate, calendarText, temporalFields, temporalText } from './temporalFields';
import { parseTemporal } from './temporalCodec';

it('changes calendar/clock fields independently without shifting zone or losing nanoseconds', () => {
  const text = '2026-10-25T02:30:56.123456789+01:00[Europe/Stockholm]';
  const fields = temporalFields('DateTime', text);
  expect(temporalText('DateTime', fields)).toBe(text);
  const changed = temporalText('DateTime', { ...fields, date: '2026-10-26', clock: '13:45' });
  expect(changed).toBe('2026-10-26T13:45:00.123456789+01:00[Europe/Stockholm]');
  expect(String(parseTemporal('DateTime', changed))).toBe(changed);
  const cleared = temporalFields('DateTime', temporalText('DateTime', { ...fields, clock: '' }));
  expect(cleared.fraction).toBe('123456789'); expect(cleared.zone).toBe('Europe/Stockholm');
  expect(() => parseTemporal('DateTime', temporalText('DateTime', { ...fields, clock: '' }))).toThrow();
});
it('preserves local values and second-resolution offsets while clock selectors change', () => {
  for (const [type, text] of [['LocalTime', '23:59:59.000000015'], ['Time', '12:34:56.999999999-03:30:15'], ['LocalDateTime', '+12345-02-28T01:02:03.123456789']] as const) {
    expect(temporalText(type, temporalFields(type, text))).toBe(text);
  }
});
it('bridges only calendar fields through JS Date, retaining early years and rejecting normalized/expanded dates', () => {
  for (const text of ['0001-01-01', '0099-12-31', '2028-02-29', '9999-12-31']) expect(calendarText(calendarDate(text)!)).toBe(text);
  for (const text of ['2026-02-29', '+12345-02-28', '-0001-01-01', '0000-01-01']) expect(calendarDate(text)).toBeNull();
});
