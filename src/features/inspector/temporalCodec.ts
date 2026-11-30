import { int, isDate, isLocalTime, isTime, isLocalDateTime, isDateTime, isDuration, types } from 'neo4j-driver';

export const temporalTypes = ['Date', 'LocalTime', 'Time', 'LocalDateTime', 'DateTime', 'Duration'] as const;
export type TemporalType = typeof temporalTypes[number];
/** Driver 6.3.2 appends a bare T to calendar-only durations; omit that delimiter. */
export function durationText(value: { toString(): string }): string { return value.toString().replace(/T$/, ''); }
export function temporalType(value: unknown): TemporalType | null {
  if (isDate(value)) return 'Date';
  if (isLocalTime(value)) return 'LocalTime';
  if (isTime(value)) return 'Time';
  if (isLocalDateTime(value)) return 'LocalDateTime';
  if (isDateTime(value)) return 'DateTime';
  if (isDuration(value)) return 'Duration';
  return null;
}
export const temporalHelp: Record<TemporalType, string> = {
  Date: 'YYYY-MM-DD, for example 2026-11-30. Signed expanded years are supported.',
  LocalTime: 'HH:mm:ss[.fffffffff], for example 12:30:00.123456789. No timezone.',
  Time: 'HH:mm:ss[.fffffffff] with Z or ±HH:mm[:ss], for example 12:30:00.123456789+01:00.',
  LocalDateTime: 'YYYY-MM-DDTHH:mm:ss[.fffffffff], for example 2026-11-30T12:30:00.123456789. No timezone.',
  DateTime: 'Date and time with an explicit offset, optionally [Area/City], for example 2026-11-30T12:30:00.123456789+01:00[Europe/Stockholm].',
  Duration: 'ISO duration, for example P1M2DT3.123456789S or -PT0.5S. Whole Y/M/W/D/H/M units; seconds allow up to 9 fractional digits.',
};
export function temporalLabel(type: string): string {
  if (type === 'Time' || type === 'DateTime') return `${type} (zoned)`;
  if (type === 'LocalTime' || type === 'LocalDateTime') return `${type} (no zone)`;
  return type;
}

const datePattern = '(?:[+-]\\d{5,9}|\\d{4})-\\d{2}-\\d{2}';
const timePattern = '\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?';
const offsetPattern = '(?:Z|[+-]\\d{2}:\\d{2}(?::\\d{2})?)';
function dateParts(text: string): [number, number, number] {
  const match = /^([+-]?\d+)-(\d{2})-(\d{2})$/.exec(text);
  if (!match) throw new Error('Enter a calendar date as YYYY-MM-DD.');
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!days || day < 1 || day > days) throw new Error('Enter a valid calendar date (check month, day and leap year).');
  return [year, month, day];
}
function timeParts(text: string): [number, number, number, number] {
  const [whole, fraction = ''] = text.split('.');
  const [hour = 0, minute = 0, second = 0] = whole!.split(':').map(Number);
  // Decimal digits go straight to nanoseconds, never through a fractional Number.
  return [hour, minute, second, Number(fraction.padEnd(9, '0'))];
}
function offsetSeconds(text: string): number {
  if (text === 'Z') return 0;
  const [hour = 0, minute = 0, second = 0] = text.slice(1).split(':').map(Number);
  if (hour > 18 || minute > 59 || second > 59 || (hour === 18 && (minute || second))) throw new Error('Timezone offset must be within ±18:00, with valid minutes and seconds.');
  return (text[0] === '-' ? -1 : 1) * (hour * 3600 + minute * 60 + second);
}

/** Proleptic Gregorian days from 1970-01-01; no browser Date conversion. */
function epochDay(year: number, month: number, day: number): bigint {
  const y = year - (month <= 2 ? 1 : 0), era = Math.floor(y / 400), yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  return BigInt(era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468);
}
function validateZone(zone: string, date: [number, number, number], time: [number, number, number, number], offset: number) {
  const seconds = epochDay(...date) * 86400n + BigInt(time[0] * 3600 + time[1] * 60 + time[2] - offset);
  const millis = seconds * 1000n;
  if (millis < -8640000000000000n || millis > 8640000000000000n) throw new Error('Named timezone validation is outside the browser calendar range. Use an offset-only DateTime.');
  let parts: Intl.DateTimeFormatPart[];
  try {
    // Intl is only used to check zone rules at this instant. Native fields/nanos
    // are built from the original digits below, never from this formatter.
    parts = new Intl.DateTimeFormat('en-GB-u-ca-gregory-nu-latn', { timeZone: zone, era: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(Number(millis));
  } catch (error) { throw new Error('Enter a timezone supported by this browser, for example Europe/Stockholm.', { cause: error }); }
  const part = (name: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === name)?.value;
  const year = Number(part('year')) * (part('era') === 'BC' ? -1 : 1) + (part('era') === 'BC' ? 1 : 0);
  if ([year, Number(part('month')), Number(part('day')), Number(part('hour')), Number(part('minute')), Number(part('second'))].some((value, i) => value !== [...date, ...time.slice(0, 3)][i])) throw new Error('The offset does not match this timezone at that date/time. Check daylight saving time or use an offset-only DateTime.');
}

const minInt = -(1n << 63n), maxInt = (1n << 63n) - 1n;
function exactInt(value: bigint) {
  if (value < minInt || value > maxInt) throw new Error('Duration components must fit signed 64-bit integers.');
  return int(value.toString());
}
function duration(text: string) {
  const match = /^([+-])?P(?:(-?\d+)Y)?(?:(-?\d+)M)?(?:(-?\d+)W)?(?:(-?\d+)D)?(?:T(?:(-?\d+)H)?(?:(-?\d+)M)?(?:(-?)(\d+)(?:\.(\d{1,9}))?S)?)?$/.exec(text);
  if (!match || !match.slice(2).some((value) => value !== undefined) || text.endsWith('T')) throw new Error('Enter an ISO duration such as P1M2DT3.123456789S or -PT0.5S; only seconds may be fractional (up to 9 digits).');
  const value = (index: number) => BigInt(match[index] ?? '0');
  const sign = match[1] === '-' ? -1n : 1n;
  const months = sign * (value(2) * 12n + value(3)), days = sign * (value(4) * 7n + value(5));
  const secondsSign = match[8] === '-' ? -1n : 1n;
  const totalNanos = sign * ((value(6) * 3600n + value(7) * 60n + secondsSign * value(9)) * 1000000000n + secondsSign * BigInt((match[10] ?? '').padEnd(9, '0')));
  let seconds = totalNanos / 1000000000n, nanos = totalNanos % 1000000000n;
  if (nanos < 0n) { seconds--; nanos += 1000000000n; }
  return new types.Duration(exactInt(months), exactInt(days), exactInt(seconds), exactInt(nanos));
}

export function parseTemporal(type: TemporalType, text: string): unknown {
  const value = text.trim();
  if (type === 'Duration') return duration(value);
  if (type === 'Date') {
    if (!new RegExp(`^${datePattern}$`).test(value)) throw new Error('Enter a calendar date as YYYY-MM-DD (or a signed expanded year).');
    return new types.Date(...dateParts(value));
  }
  const withDate = type === 'DateTime' || type === 'LocalDateTime';
  const zoned = type === 'DateTime' || type === 'Time';
  const match = new RegExp(`^${withDate ? `(${datePattern})T` : ''}(${timePattern})${zoned ? `(${offsetPattern})` : ''}${type === 'DateTime' ? '(?:\\[([^\\[\\]]+)\\])?' : ''}$`).exec(value);
  if (!match) throw new Error(`Enter ${type} in its displayed format, with up to 9 fractional second digits${zoned ? ' and an explicit Z or ±HH:mm[:ss] offset' : ' and no timezone'}.`);
  const t = timeParts(match[withDate ? 2 : 1]!);
  if (!withDate) return type === 'LocalTime' ? new types.LocalTime(...t) : new types.Time(...t, offsetSeconds(match[2]!));
  const d = dateParts(match[1]!);
  if (type === 'LocalDateTime') return new types.LocalDateTime(...d, ...t);
  const offset = offsetSeconds(match[3]!);
  // Validate clock ranges before doing zone arithmetic.
  const result = new types.DateTime(...d, ...t, offset, match[4]);
  if (match[4]) validateZone(match[4], d, t, offset);
  return result;
}
