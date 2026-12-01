import { isUUID, uuid } from 'neo4j-driver';

export function parseUuid(text: string) {
  const value = text.trim();
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value)) throw new Error('Enter a UUID as 8-4-4-4-12 hexadecimal digits.');
  return uuid(value);
}
export function parseBytes(text: string): Int8Array {
  if (!/^\s*(?:[\da-f]{2}\s*)*$/i.test(text)) throw new Error('Enter complete hexadecimal byte pairs, for example 00 7f 80 ff.');
  const pairs = text.replace(/\s/g, '').match(/../g) ?? [];
  return Int8Array.from(pairs, (pair) => Number.parseInt(pair, 16));
}
export function bytesText(value: ArrayBufferView, maxBytes = Infinity): string {
  const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength), parts: string[] = [];
  for (let i = 0; i < Math.min(bytes.length, maxBytes); i++) parts.push(bytes[i]!.toString(16).padStart(2, '0'));
  return parts.join(' ');
}
export function containsUuid(value: unknown): boolean { return isUUID(value) || Array.isArray(value) && value.some(isUUID); }
