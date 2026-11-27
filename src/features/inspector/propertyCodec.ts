import { int, isInt } from 'neo4j-driver';
import { propertyDisplay } from './propertyDisplay';

export type PrimitiveType = 'String' | 'Boolean' | 'Integer' | 'Float';
export const primitiveTypes: PrimitiveType[] = ['String', 'Boolean', 'Integer', 'Float'];
export function editableType(value: unknown): PrimitiveType | 'Unsupported' {
  if (typeof value === 'string') return 'String';
  if (typeof value === 'boolean') return 'Boolean';
  if (isInt(value)) return 'Integer';
  if (typeof value === 'number' && Number.isFinite(value)) return 'Float';
  return 'Unsupported';
}
export function editText(value: unknown): string {
  return typeof value === 'string' ? value : Object.is(value, -0) ? '-0' : String(value);
}
export function parseProperty(type: PrimitiveType, text: string): unknown {
  if (type === 'String') return text;
  if (type === 'Boolean') {
    if (text !== 'true' && text !== 'false') throw new Error('Choose true or false.');
    return text === 'true';
  }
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
