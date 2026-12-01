import { isInt, isDate, isDateTime, isLocalDateTime, isLocalTime, isTime, isDuration, isPoint, isUUID, isVector, isUnsupportedType } from 'neo4j-driver';
import { durationText } from './temporalCodec';
import { pointDisplay } from './pointCodec';
import { bytesText } from './binaryCodec';

export interface PropertyDisplay { type: string; text: string; truncated?: boolean }
/** Presentation only. Canonical values are never replaced by these strings. */
export function propertyDisplay(value: unknown, limit = Infinity): PropertyDisplay {
  // Vector.toString() enumerates every coordinate. Never use it in presentation.
  if (isVector(value)) return { type: 'Vector', text: `Vector<${value.getType()}> · ${value.asTypedArray().length} elements` };
  if (isUUID(value)) return { type: 'UUID', text: value.toString() };
  if (isUnsupportedType(value)) return { type: 'Unsupported', text: `${value.name} · requires Bolt ${value.minimumProtocolVersion}. Upgrade the Neo4j driver to inspect this value.` };
  if (isInt(value)) return { type: 'Integer', text: value.toString() };
  if (typeof value === 'string') return { type: 'String', text: JSON.stringify(value.slice(0, limit)) + (value.length > limit ? '…' : ''), ...(value.length > limit ? { truncated: true } : {}) };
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
    const types = new Set<string>();
    for (const entry of value) { types.add(propertyDisplay(entry, 0).type); if (types.size > 1) break; }
    const parts: string[] = [];
    let remaining = limit;
    let truncated = false;
    for (const entry of value) {
      if (remaining <= 0) { truncated = true; break; }
      const display = propertyDisplay(entry, remaining);
      parts.push(display.text);
      remaining -= display.text.length + 2;
      if (display.truncated) { truncated = true; break; }
    }
    return { type: `List${types.size === 1 ? `<${[...types][0]}>` : ''}`, text: `[${parts.join(', ')}${truncated ? `… (${value.length} entries)` : ''}]`, ...(truncated ? { truncated: true } : {}) };
  }
  if (ArrayBuffer.isView(value)) {
    const count = Math.floor(limit / 3);
    return { type: 'Bytes', text: `${value.byteLength} ${value.byteLength === 1 ? 'byte' : 'bytes'}${value.byteLength ? ` · ${bytesText(value, count)}${value.byteLength > count ? '…' : ''}` : ' (empty)'}`, ...(value.byteLength > count ? { truncated: true } : {}) };
  }
  return { type: 'Unsupported', text: 'Native value preserved; no display formatter is available.' };
}
