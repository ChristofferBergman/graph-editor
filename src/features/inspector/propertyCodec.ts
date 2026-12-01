import { int, isInt, isDuration, isPoint, isUUID, isVector, isUnsupportedType } from 'neo4j-driver';
import { propertyDisplay } from './propertyDisplay';
import { temporalType, temporalTypes, parseTemporal, durationText } from './temporalCodec';
import type { TemporalType } from './temporalCodec';
import { pointTypes, pointType, isPointType, makePointDraft, parsePoint, pointSystems } from './pointCodec';
import type { PointType, PointDraft } from './pointCodec';
import { parseFiniteNumber } from './numberCodec';
import { bytesText, parseBytes, parseUuid } from './binaryCodec';

export type PrimitiveType = 'String' | 'Boolean' | 'Integer' | 'Float';
export const primitiveTypes: PrimitiveType[] = ['String', 'Boolean', 'Integer', 'Float'];
export type ScalarType = PrimitiveType | TemporalType | PointType | 'UUID' | 'Bytes';
export const scalarTypes: ScalarType[] = [...primitiveTypes, ...temporalTypes, ...pointTypes, 'UUID', 'Bytes'];
export const listElementTypes: ScalarType[] = scalarTypes.filter((type) => type !== 'Bytes');
export type EditableType = ScalarType | 'List';
export function containsUnsupportedValue(value: unknown): boolean {
  return isUnsupportedType(value) || Array.isArray(value) && value.some(isUnsupportedType);
}
export interface ScalarDraft { text: string; point?: PointDraft }
export interface ListDraft { elementType: ScalarType; entries: (ScalarDraft & { id: string })[]; nextEntry: number }
export function listElementType(value: unknown): ScalarType | null {
  if (!Array.isArray(value)) return null;
  if (!value.length) return 'String';
  const type = scalarType(value[0]);
  if (type === 'Unsupported' || type === 'Bytes') return null;
  // Iterate indices rather than Array.every: a hole must not become null on the wire.
  for (let i = 0; i < value.length; i++) if (scalarType(value[i]) !== type) return null;
  return type;
}
function scalarType(value: unknown): ScalarType | 'Unsupported' {
  if (typeof value === 'string') return 'String';
  if (typeof value === 'boolean') return 'Boolean';
  if (isInt(value)) return 'Integer';
  if (typeof value === 'number' && Number.isFinite(value)) return 'Float';
  if (isUUID(value)) return 'UUID';
  if (value instanceof Int8Array) return 'Bytes';
  return temporalType(value) ?? pointType(value) ?? 'Unsupported';
}
export function editableType(value: unknown): EditableType | 'Unsupported' {
  return Array.isArray(value) && listElementType(value) ? 'List' : scalarType(value);
}
export function makeListDraft(values: unknown[]): ListDraft {
  const elementType = listElementType(values);
  if (!elementType) throw new Error('Choose a homogeneous supported list without null or nested values.');
  return { elementType, entries: values.map((value, i) => ({ id: String(i), ...makeScalarDraft(value) })), nextEntry: values.length };
}
export function parseList(list: ListDraft): unknown[] {
  if (!listElementTypes.includes(list.elementType)) throw new Error('Choose a supported list element type. Byte arrays and vectors cannot be nested property list entries.');
  return Array.from(list.entries, (entry, i) => {
    try { return parseProperty(list.elementType, entry?.text, entry?.point); }
    catch (error) { throw new Error(`Entry ${i + 1}: ${error instanceof Error ? error.message : 'Check this value.'}`, { cause: error }); }
  });
}
export function editText(value: unknown): string {
  if (isDuration(value)) return durationText(value);
  if (value instanceof Int8Array) return bytesText(value);
  return typeof value === 'string' ? value : Object.is(value, -0) ? '-0' : String(value);
}
export function makeScalarDraft(value: unknown): ScalarDraft {
  const type = editableType(value);
  return { text: type === 'List' || type === 'Unsupported' ? '' : editText(value), ...(isPointType(type) ? { point: makePointDraft(value) } : {}) };
}
export function changeScalarType(draft: ScalarDraft, type: ScalarType): ScalarDraft {
  if (isPointType(type)) return { text: draft.text, point: { ...(draft.point ?? makePointDraft()), ...(pointSystems[type].dimensions === 2 ? { z: '' } : {}) } };
  return { text: type === 'Boolean' && draft.text !== 'true' && draft.text !== 'false' ? 'false' : draft.text };
}
export function parseProperty(type: ScalarType, text: string, point?: PointDraft): unknown {
  if (isPointType(type)) return parsePoint(type, point ?? makePointDraft());
  if (typeof text !== 'string') throw new Error('Enter one value; null, nested lists and maps are not property list entries.');
  if (type === 'String') return text;
  if (type === 'UUID') return parseUuid(text);
  if (type === 'Bytes') return parseBytes(text);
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
  return parseFiniteNumber(trimmed);
}

/** Equality for observed-conflict checks, without converting native values to JSON. */
export function propertyEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (isInt(a) || isInt(b)) return isInt(a) && isInt(b) && a.equals(b);
  if (isUUID(a) || isUUID(b)) return isUUID(a) && isUUID(b) && a.toString() === b.toString();
  if (isVector(a) || isVector(b)) return isVector(a) && isVector(b) && a.getType() === b.getType() && propertyEqual(a.asTypedArray(), b.asTypedArray());
  // Metadata cannot establish equality of opaque, undecoded server values.
  if (isUnsupportedType(a) || isUnsupportedType(b)) return false;
  if (isPoint(a) || isPoint(b)) return isPoint(a) && isPoint(b) && String(a.srid) === String(b.srid) && Object.is(a.x, b.x) && Object.is(a.y, b.y) && Object.is(a.z ?? undefined, b.z ?? undefined);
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
