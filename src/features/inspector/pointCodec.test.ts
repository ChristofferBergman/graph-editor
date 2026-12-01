import { expect, it } from 'vitest';
import neo4j from 'neo4j-driver';
import { pointTypes, pointSystems, pointType, makePointDraft, parsePoint, pointErrors } from './pointCodec';
import { editableType, makeListDraft, makeScalarDraft, parseList, propertyEqual, changeScalarType } from './propertyCodec';
import { makeDraft, buildPatch, draftDirty } from '../../state/inspectorDraft';

it.each(pointTypes)('round-trips native %s scalars and homogeneous lists with exact SRID/dimensions/coordinates', (type) => {
  const system = pointSystems[type];
  const value = new neo4j.types.Point(neo4j.int(system.srid), -0, 0.12345678901234568, system.dimensions === 3 ? -1234.5678901234567 : undefined);
  expect(pointType(value)).toBe(type); expect(editableType(value)).toBe(type);
  const parsed = parsePoint(type, makePointDraft(value));
  expect(neo4j.isPoint(parsed)).toBe(true); expect(neo4j.isInt(parsed.srid)).toBe(true);
  expect(String(parsed.srid)).toBe(String(system.srid));
  expect(Object.is(parsed.x, value.x)).toBe(true); expect(Object.is(parsed.y, value.y)).toBe(true); expect(Object.is(parsed.z, value.z)).toBe(true);
  const list = makeListDraft([value, value]);
  expect(list.elementType).toBe(type); expect(propertyEqual(parseList(list), [value, value])).toBe(true);
});

it('validates geographic boundaries with distinct longitude/latitude errors and finite Cartesian coordinates', () => {
  for (const [x, y] of [['-180', '-90'], ['180', '90'], ['-0', '0']]) expect(() => parsePoint('PointWGS84', { x: x!, y: y!, z: '' })).not.toThrow();
  expect(pointErrors('PointWGS84', { x: '180.1', y: '90.1', z: '' })).toEqual({ x: 'Longitude must be between -180 and 180 degrees.', y: 'Latitude must be between -90 and 90 degrees.' });
  for (const text of ['', 'NaN', 'Infinity', '-Infinity', '1e9999', '0x10', '1,2', '12m']) expect(pointErrors('PointCartesian3D', { x: text, y: '0', z: '1' }).x).toBeTruthy();
  for (const text of ['1.7976931348623157e308', '-1.7976931348623157e308', '5e-324']) {
    expect(parsePoint('PointCartesian2D', { x: text, y: '-0', z: '' }).x).toBe(Number(text));
  }
});

it('does not silently add/drop dimensions during validation, and explicitly changes them through type selection', () => {
  expect(() => parsePoint('PointCartesian2D', { x: '1', y: '2', z: '3' })).toThrow('2D');
  expect(() => parsePoint('PointWGS843D', { x: '1', y: '2', z: '' })).toThrow('Height');
  const original = makeScalarDraft(new neo4j.types.Point(4979, 12, 55, 100));
  const converted = changeScalarType(original, 'PointCartesian2D');
  expect(parsePoint('PointCartesian2D', converted.point!)).toEqual(new neo4j.types.Point(neo4j.int(7203), 12, 55));
  expect(original.point?.z).toBe('100');
  expect(changeScalarType(converted, 'PointCartesian3D').point?.z).toBe('');
});

it('keeps unknown/malformed point systems and arrays with mixed SRID/dimensions read only', () => {
  for (const value of [new neo4j.types.Point(9999, 1, 2), new neo4j.types.Point(4979, 1, 2), new neo4j.types.Point(4326, 1, 2, 3)]) expect(editableType(value)).toBe('Unsupported');
  for (const values of [[new neo4j.types.Point(4326, 1, 2), new neo4j.types.Point(7203, 1, 2)], [new neo4j.types.Point(7203, 1, 2), new neo4j.types.Point(9157, 1, 2, 3)]]) {
    expect(editableType(values)).toBe('Unsupported'); expect(() => makeListDraft(values)).toThrow('homogeneous');
  }
});

it('compares native point fields directly, including negative zero, SRID and z', () => {
  expect(propertyEqual(new neo4j.types.Point(4326, 1, 2), new neo4j.types.Point(neo4j.int(4326), 1, 2))).toBe(true);
  expect(propertyEqual(new neo4j.types.Point(4326, -0, 2), new neo4j.types.Point(4326, 0, 2))).toBe(false);
  expect(propertyEqual(new neo4j.types.Point(4326, 1, 2), new neo4j.types.Point(7203, 1, 2))).toBe(false);
  expect(propertyEqual(new neo4j.types.Point(4979, 1, 2, 3), new neo4j.types.Point(4979, 1, 2, 4))).toBe(false);
});

it('builds only explicit point deltas and preserves unsupported values and empty lists', () => {
  const point = new neo4j.types.Point(4326, 12.5, 55.5);
  const properties = { point, points: [point], unknown: new neo4j.types.Point(9999, 1, 2), name: 'A' };
  const draft = makeDraft({ kind: 'node', elementId: 'a' }, { elementId: 'a', labels: [], properties });
  expect(draftDirty(draft)).toBe(false); expect(buildPatch(draft).patch).toEqual({});
  const changed = { ...draft, rows: draft.rows.map((row) => row.key === 'point' ? { ...row, point: { ...row.point!, x: '13.5' } } : row) };
  expect(draftDirty(changed)).toBe(true); const patch = buildPatch(changed).patch;
  expect(Object.keys(patch)).toEqual(['point']); expect(propertyEqual(patch.point, new neo4j.types.Point(4326, 13.5, 55.5))).toBe(true);
  expect(properties.point).toBe(point);
  expect(buildPatch({ ...draft, rows: draft.rows.map((row) => row.key === 'points' ? { ...row, list: { ...row.list!, entries: [] } } : row) }).patch).toEqual({ points: [] });
  expect(buildPatch({ ...draft, rows: draft.rows.map((row) => row.key === 'name' ? { ...row, text: 'B' } : row) }).patch).toEqual({ name: 'B' });
});
