import neo4j, { UnsupportedType } from 'neo4j-driver';
import { expect, it, vi } from 'vitest';
import { bytesText, parseBytes, parseUuid } from './binaryCodec';
import { editableType, makeListDraft, makeScalarDraft, parseList, propertyEqual } from './propertyCodec';
import { propertyDisplay } from './propertyDisplay';
import { buildPatch, makeDraft } from '../../state/inspectorDraft';
import { nodeAppearance, defaultAppearance } from '../appearance/appearance';

it('round trips every byte bit pattern, subviews, whitespace and empty bytes without mutating input', () => {
  const all = Int8Array.from({ length: 256 }, (_, i) => i);
  expect(parseBytes(bytesText(all))).toEqual(all);
  expect(bytesText(all.subarray(127, 130))).toBe('7f 80 81');
  expect(parseBytes('00 7F\n80\tff')).toEqual(new Int8Array([0, 127, -128, -1]));
  expect(parseBytes('007f80ff')).toEqual(new Int8Array([0, 127, -128, -1]));
  expect(parseBytes('  ')).toEqual(new Int8Array());
  expect(editableType(all)).toBe('Bytes');
  expect(editableType([all])).toBe('Unsupported');
  expect(() => parseList({ elementType: 'Bytes', entries: [], nextEntry: 0 })).toThrow('cannot be nested');
});
it.each(['0', 'fff', '0x80', 'gg', '1 2', '-1', '00,ff'])('rejects malformed hexadecimal bytes: %s', (text) => {
  expect(() => parseBytes(text)).toThrow('complete hexadecimal byte pairs');
});
it('validates canonical UUID syntax without restricting versions and keeps UUID strings explicit', () => {
  for (const text of ['00000000-0000-0000-0000-000000000000', 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF', '00112233-4455-6677-8899-aabbccddeeff']) {
    const native = parseUuid(` ${text} `);
    expect(neo4j.isUUID(native)).toBe(true);
    expect(native.toString()).toBe(text.toLowerCase());
    expect(editableType(native)).toBe('UUID');
    expect(propertyEqual(native, parseUuid(text))).toBe(true);
    expect(propertyDisplay(native)).toEqual({ type: 'UUID', text: text.toLowerCase() });
    expect(editableType(text)).toBe('String');
    expect(propertyEqual(native, text)).toBe(false);
    const values = [native, parseUuid('ffffffff-ffff-ffff-ffff-ffffffffffff')];
    expect(parseList(makeListDraft(values)).every((entry, i) => propertyEqual(entry, values[i]))).toBe(true);
  }
  expect(() => parseList({ elementType: 'UUID', entries: [{ id: '0', text: 'invalid' }], nextEntry: 1 })).toThrow('Entry 1: Enter a UUID');
});
it.each(['', '00112233445566778899aabbccddeeff', '{00112233-4455-6677-8899-aabbccddeeff}', 'zz112233-4455-6677-8899-aabbccddeeff'])('rejects malformed UUID: %s', (text) => {
  expect(() => parseUuid(text)).toThrow('8-4-4-4-12');
});
it.each([
  ['INT8', new Int8Array([1, 2]), new Int8Array([1, 3])],
  ['INT16', new Int16Array([1, 2]), new Int16Array([1, 3])],
  ['INT32', new Int32Array([1, 2]), new Int32Array([1, 3])],
  ['INT64', new BigInt64Array([1n, 9223372036854775807n]), new BigInt64Array([1n, 3n])],
  ['FLOAT32', new Float32Array([1.25, 2.5]), new Float32Array([1.25, 3.5])],
  ['FLOAT64', new Float64Array([1.25, 2.5]), new Float64Array([1.25, 3.5])],
] as const)('summarizes %s vectors and compares native contents rather than summaries', (type, first, second) => {
  const a = neo4j.vector(first), b = neo4j.vector(second);
  vi.spyOn(a, 'toString').mockImplementation(() => { throw new Error('Never stringify vector contents'); });
  expect(propertyDisplay(a)).toEqual({ type: 'Vector', text: `Vector<${type}> · 2 elements` });
  expect(propertyDisplay(a)).toEqual(propertyDisplay(b));
  expect(propertyEqual(a, b)).toBe(false);
  expect(propertyEqual(a, neo4j.vector(first.slice()))).toBe(true);
  expect(makeScalarDraft(a)).toEqual({ text: '' });
  const node = { elementId: 'n', labels: ['Example'], properties: { embedding: a } };
  const draft = makeDraft({ kind: 'node', elementId: 'n' }, node);
  expect(buildPatch({ ...draft, labels: ['Example', 'Other'] }).patch).toEqual({});
  const settings = { ...defaultAppearance, labels: [{ label: 'Example', color: '#000000', caption: { kind: 'property' as const, property: 'embedding' } }] };
  expect(nodeAppearance(node, settings).caption).toBe(`Vector<${type}> · 2 elements`);
});
it('reads vector metadata only, even for thousands of coordinates', () => {
  const coordinates = new Float32Array(4096);
  const native = neo4j.vector(coordinates);
  vi.spyOn(native, 'asTypedArray').mockReturnValue(new Proxy(coordinates, {
    get(target, key) { if (key !== 'length') throw new Error('Coordinate access is forbidden in display'); return target.length; },
  }));
  expect(propertyDisplay(native, 0).text).toBe('Vector<FLOAT32> · 4096 elements');
});
it('bounds initial strings, bytes and lists, but retains access to complete content', () => {
  const text = 'x'.repeat(10000), bytes = new Int8Array(10000), list = Array.from({ length: 1000 }, (_, i) => `entry${i}`);
  for (const value of [text, bytes, list]) {
    const preview = propertyDisplay(value, 400);
    expect(preview.truncated).toBe(true);
    expect(preview.text.length).toBeLessThan(450);
    expect(propertyDisplay(value).truncated).toBeUndefined();
    expect(propertyDisplay(value).text.length).toBeGreaterThan(1000);
  }
});
it('shows opaque driver metadata without pretending it is the undecoded value', () => {
  const value = new UnsupportedType('FutureType', 7, 0, 'not a decoded value');
  expect(propertyDisplay(value)).toEqual({ type: 'Unsupported', text: 'FutureType · requires Bolt 7.0. Upgrade the Neo4j driver to inspect this value.' });
  expect(propertyEqual(value, new UnsupportedType('FutureType', 7, 0, undefined))).toBe(false);
  expect(makeScalarDraft(value)).toEqual({ text: '' });
});
