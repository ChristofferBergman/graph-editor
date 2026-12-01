import { expect, it } from 'vitest';
import neo4j from 'neo4j-driver';
import { editableType, makeListDraft, parseList, propertyEqual } from './propertyCodec';
import { buildPatch, draftDirty, makeDraft } from '../../state/inspectorDraft';

it.each([
  ['String', ['', 'null', '[nested-looking text]', 'one, two', 'line\nbreak']],
  ['Boolean', [false, true]],
  ['Integer', [neo4j.int('-9223372036854775808'), neo4j.int('9223372036854775807')]],
  ['Float', [0, -0, 1, 1.25, 1e100]],
] as const)('recognizes and round-trips %s lists with native element types', (type, values) => {
  const list = makeListDraft([...values]);
  expect(list.elementType).toBe(type);
  const parsed = parseList(list);
  expect(propertyEqual(parsed, [...values])).toBe(true);
  expect(parsed.every((value) => type === 'Integer' ? neo4j.isInt(value) : typeof value === (type === 'Float' ? 'number' : type.toLowerCase()))).toBe(true);
});

it.each([
  ['mixed primitives', [true, 'false']], ['mixed numbers', [neo4j.int(1), 1]], ['null', [null]],
  ['nested list', [[1]]], ['map', [{}]], ['sparse', Array(2)], ['nonfinite', [Infinity]],
  ['mixed temporal types', [new neo4j.types.Date(2026, 11, 30), new neo4j.types.LocalTime(12, 30, 0, 0)]], ['mixed point systems', [new neo4j.types.Point(4326, 12, 55), new neo4j.types.Point(7203, 12, 55)]],
])('keeps %s arrays read only without normalizing their contents', (_name, value) => {
  expect(editableType(value)).toBe('Unsupported');
  expect(() => makeListDraft(value as unknown[])).toThrow('homogeneous');
});

it('keeps empty lists distinct from removal and writes only explicit list changes', () => {
  const properties = { empty: [], list: [neo4j.int(1), neo4j.int(2)], name: 'Original' };
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, { elementId: 'a', labels: [], properties });
  expect(draftDirty(draft)).toBe(false); expect(buildPatch(draft).patch).toEqual({});
  const emptyTypeOnly = { ...draft, rows: draft.rows.map((row) => row.key === 'empty' ? { ...row, list: { ...row.list!, elementType: 'Integer' as const } } : row) };
  expect(draftDirty(emptyTypeOnly)).toBe(false); expect(buildPatch(emptyTypeOnly).patch).toEqual({});
  const changed = { ...draft, rows: draft.rows.map((row) => row.key === 'list' ? { ...row, list: { ...row.list!, entries: [] } } : row) };
  expect(draftDirty(changed)).toBe(true); expect(buildPatch(changed).patch).toEqual({ list: [] });
  expect(buildPatch({ ...changed, rows: changed.rows.map((row) => ({ ...row, removed: row.key === 'list' })) }).removed).toEqual(['list']);
  expect(buildPatch({ ...draft, rows: draft.rows.map((row) => row.key === 'name' ? { ...row, text: 'Updated' } : row) }).patch).toEqual({ name: 'Updated' });
  expect(properties.list.map(String)).toEqual(['1', '2']);
});

it('validates every entry before producing a list parameter, including null/nested injected drafts', () => {
  for (const text of ['9223372036854775808', 'oops', '', null, {}, [1]]) {
    const list = makeListDraft([neo4j.int(1)]);
    // Simulate malformed callers without weakening the production draft type.
    Reflect.set(list.entries[0]!, 'text', text);
    expect(() => parseList(list)).toThrow('Entry 1:');
  }
  const list = makeListDraft([1]);
  Reflect.set(list, 'elementType', 'List');
  expect(() => parseList(list)).toThrow('element type');
});

it('keeps unsupported lists untouched on scalar saves, but allows their explicit removal', () => {
  const properties = { nested: [[1]], temporal: [new neo4j.types.Date(2026, 11, 30)], mixed: [1, 'a'], name: 'A' };
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, { elementId: 'a', labels: [], properties });
  expect(buildPatch({ ...draft, rows: draft.rows.map((row) => row.key === 'name' ? { ...row, text: 'B' } : row) }).patch).toEqual({ name: 'B' });
  expect(buildPatch({ ...draft, rows: draft.rows.map((row) => ({ ...row, removed: row.key === 'temporal' })) }).removed).toEqual(['temporal']);
});
