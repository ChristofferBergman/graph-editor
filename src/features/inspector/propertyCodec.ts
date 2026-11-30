import { int, isInt, isDuration } from 'neo4j-driver';
import { propertyDisplay } from './propertyDisplay';
import { temporalType, temporalTypes, parseTemporal, durationText } from './temporalCodec';
import type { TemporalType } from './temporalCodec';

export type PrimitiveType = 'String' | 'Boolean' | 'Integer' | 'Float';
export const primitiveTypes: PrimitiveType[] = ['String', 'Boolean', 'Integer', 'Float'];
export type ScalarType = PrimitiveType | TemporalType;
export const scalarTypes: ScalarType[] = [...primitiveTypes, ...temporalTypes];
export type EditableType = ScalarType | 'List';
export interface ListDraft { elementType: ScalarType; entries: { id: string; text: string }[]; nextEntry: number }
export function listElementType(value: unknown): ScalarType | null {
  if (!Array.isArray(value)) return null;
  if (!value.length) return 'String';
  const type = scalarType(value[0]);
  if (type === 'Unsupported') return null;
  // Iterate indices rather than Array.every: a hole must not become null on the wire.
  for (let i = 0; i < value.length; i++) if (scalarType(value[i]) !== type) return null;
  return type;
}
function scalarType(value: unknown): ScalarType | 'Unsupported' {
  if (typeof value === 'string') return 'String';
  if (typeof value === 'boolean') return 'Boolean';
  if (isInt(value)) return 'Integer';
  if (typeof value === 'number' && Number.isFinite(value)) return 'Float';
  return temporalType(value) ?? 'Unsupported';
}
export function editableType(value: unknown): EditableType | 'Unsupported' {
  return Array.isArray(value) && listElementType(value) ? 'List' : scalarType(value);
}
export function makeListDraft(values: unknown[]): ListDraft {
  const elementType = listElementType(values);
  if (!elementType) throw new Error('Choose a homogeneous supported list without null or nested values.');
  return { elementType, entries: values.map((value, i) => ({ id: String(i), text: editText(value) })), nextEntry: values.length };
}
export function parseList(list: ListDraft): unknown[] {
  if (!scalarTypes.includes(list.elementType)) throw new Error('Choose a supported list element type.');
  return Array.from(list.entries, (entry, i) => {
    try { return parseProperty(list.elementType, entry?.text); }
    catch (error) { throw new Error(`Entry ${i + 1}: ${error instanceof Error ? error.message : 'Check this value.'}`, { cause: error }); }
  });
}
export function editText(value: unknown): string {
  if (isDuration(value)) return durationText(value);
  return typeof value === 'string' ? value : Object.is(value, -0) ? '-0' : String(value);
}
export function parseProperty(type: ScalarType, text: string): unknown {
  if (typeof text !== 'string') throw new Error('Enter one value; null, nested lists and maps are not property list entries.');
  if (type === 'String') return text;
  if (type === 'Boolean') {
    if (text !== 'true' && text !== 'false') throw new Error('Choose true or false.');
    return text === 'true';
  }
  if (type !== 'Integer' && type !== 'Float') return parseTemporal(type, text);
  const trimmed = text.trim();
  if (type === 'Integer') {
    if (!/^[+-]?\d+$/.test(trimmed)) throw new Error('Enter a whole signed 64-bit integer.');
    const value = BigInt(trimmed);
    if (value < -(1n << 63n) || value > (1n << 63n) - 1n) throw new Error('Signed 64-bit integer must be between -9223372036854775808 and 9223372036854775807.');
    return int(value.toString());
  }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed) || !Number.isFinite(Number(trimmed))) throw new Error('Enter a finite floating-point number.');
  return Number(trimmed);
}

/** Equality for observed-conflict checks, without converting native values to JSON. */
export function propertyEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (isInt(a) || isInt(b)) return isInt(a) && isInt(b) && a.equals(b);
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => propertyEqual(item, b[index]));
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
    if (!ArrayBuffer.isView(a) || !ArrayBuffer.isView(b) || a.constructor !== b.constructor || a.byteLength !== b.byteLength) return false;
    const first = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const second = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    return first.every((byte, index) => byte === second[index]);
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const displayA = propertyDisplay(a); const displayB = propertyDisplay(b);
    if (displayA.type !== 'Unsupported' || displayB.type !== 'Unsupported') return displayA.type === displayB.type && displayA.text === displayB.text;
    if (a.constructor !== b.constructor) return false;
    const keys = Object.keys(a);
    return keys.length > 0 && keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && propertyEqual(Reflect.get(a, key), Reflect.get(b, key)));
  }
  return false;
}
