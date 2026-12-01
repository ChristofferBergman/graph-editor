import { isInt, isDate, isDateTime, isLocalDateTime, isLocalTime, isTime, isDuration, isPoint } from 'neo4j-driver';
import { durationText } from './temporalCodec';
import { pointDisplay } from './pointCodec';

export interface PropertyDisplay { type: string; text: string }
/** Presentation only. Canonical values are never replaced by these strings. */
export function propertyDisplay(value: unknown): PropertyDisplay {
  if (isInt(value)) return { type: 'Integer', text: value.toString() };
  if (typeof value === 'string') return { type: 'String', text: JSON.stringify(value) };
  if (typeof value === 'number') return { type: 'Float', text: Object.is(value, -0) ? '-0' : String(value) };
  if (typeof value === 'boolean') return { type: 'Boolean', text: String(value) };
  if (typeof value === 'bigint') return { type: 'Integer', text: value.toString() };
  if (isDate(value)) return { type: 'Date', text: value.toString() };
  if (isDateTime(value)) return { type: 'DateTime', text: value.toString() };
  if (isLocalDateTime(value)) return { type: 'LocalDateTime', text: value.toString() };
  if (isTime(value)) return { type: 'Time', text: value.toString() };
  if (isLocalTime(value)) return { type: 'LocalTime', text: value.toString() };
  if (isDuration(value)) return { type: 'Duration', text: durationText(value) };
  if (isPoint(value)) return { type: 'Point', text: pointDisplay(value) };
  if (Array.isArray(value)) {
    const entries = value.map(propertyDisplay);
    const types = [...new Set(entries.map((entry) => entry.type))];
    return { type: `List${types.length === 1 ? `<${types[0]}>` : ''}`, text: `[${entries.map((entry) => entry.text).join(', ')}]` };
  }
  if (ArrayBuffer.isView(value)) return { type: 'Bytes', text: [...new Uint8Array(value.buffer, value.byteOffset, value.byteLength)].map((byte) => byte.toString(16).padStart(2, '0')).join(' ') };
  return { type: 'Unsupported', text: 'Native value preserved; no display formatter is available.' };
}
