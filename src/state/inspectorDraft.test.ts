import { expect, it } from 'vitest';
import neo4j from 'neo4j-driver';
import { editableType, parseProperty, propertyEqual } from '../features/inspector/propertyCodec';
import { makeDraft, buildPatch, draftDirty } from './inspectorDraft';

it('round trips full signed int64 without number coercion and rejects overflow or fractional integers', () => {
  for (const text of ['-9223372036854775808', '9223372036854775807', '0']) {
    const value = parseProperty('Integer', text);
    expect(neo4j.isInt(value)).toBe(true); expect(String(value)).toBe(text);
  }
  for (const text of ['9223372036854775808', '-9223372036854775809', '', '1.1', '1e3', 'NaN']) expect(() => parseProperty('Integer', text)).toThrow();
});
it('distinguishes empty string, false, zero and absent properties; validates floats', () => {
  expect(parseProperty('String', '')).toBe(''); expect(parseProperty('Boolean', 'false')).toBe(false);
  expect(parseProperty('Float', '0')).toBe(0); expect(parseProperty('Float', '-0')).toBe(-0);
  expect(parseProperty('Float', '1.2e3')).toBe(1200);
  for (const text of ['', 'Infinity', 'NaN', '1e999', '0xff']) expect(() => parseProperty('Float', text)).toThrow();
  expect(() => parseProperty('Boolean', '')).toThrow();
});
it('creates deltas only for changed fields and preserves unsupported native values', () => {
  const date = new neo4j.types.Date(2026, 11, 27);
  const original = { elementId: 'a', labels: ['Person'], properties: { date, flag: false, exact: neo4j.int('9223372036854775807'), name: 'Alice', list: [neo4j.int(3)] } };
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, original);
  expect(draftDirty(draft)).toBe(false);
  const changed = { ...draft, labels: ['New`label'], rows: draft.rows.map((r) => r.key === 'name' ? { ...r, text: '' } : r.key === 'flag' ? { ...r, removed: true } : r) };
  expect(draftDirty(changed)).toBe(true);
  expect(buildPatch(changed)).toEqual({ patch: { name: '' }, removed: ['flag'], labelsAdded: ['New`label'], labelsRemoved: ['Person'], type: null });
  expect(original.properties.date).toBe(date);
  expect(editableType(date)).toBe('Unsupported'); expect(editableType(original.properties.list)).toBe('Unsupported');
  const removal = { ...draft, rows: draft.rows.map((r) => ({ ...r, removed: r.key === 'date' })) };
  expect(buildPatch(removal).removed).toEqual(['date']);
});
it('rejects duplicate, empty and renamed keys; treats __proto__ as an ordinary property', () => {
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, { elementId: 'a', labels: [], properties: { name: 'Alice' } });
  const added = { id: '1', originalKey: null, key: 'name', type: 'String' as const, text: 'Bob', removed: false };
  expect(() => buildPatch({ ...draft, rows: [...draft.rows, added] })).toThrow('Duplicate');
  expect(() => buildPatch({ ...draft, rows: [{ ...added, key: '' }] })).toThrow('empty');
  expect(() => buildPatch({ ...draft, rows: [{ ...draft.rows[0]!, key: 'renamed' }] })).toThrow('Remove and add');
  const patch = buildPatch({ ...draft, rows: [{ ...added, key: '__proto__' }] }).patch;
  expect(Object.hasOwn(patch, '__proto__')).toBe(true); expect(patch.__proto__).toBe('Bob');
});
it('supports removal followed by explicit readdition of the same key and native equality', () => {
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, { elementId: 'a', labels: [], properties: { value: neo4j.int(3) } });
  const next = { ...draft, rows: [{ ...draft.rows[0]!, removed: true }, { ...draft.rows[0]!, id: '1', originalKey: null, text: '4' }] };
  expect(buildPatch(next).removed).toEqual([]); expect(String(buildPatch(next).patch.value)).toBe('4');
  expect(propertyEqual(neo4j.int('9223372036854775807'), neo4j.int('9223372036854775807'))).toBe(true);
  expect(propertyEqual(new Int8Array([1, -2]), new Int8Array([1, -2]))).toBe(true);
  expect(propertyEqual([neo4j.int(2)], [neo4j.int(3)])).toBe(false);
});
